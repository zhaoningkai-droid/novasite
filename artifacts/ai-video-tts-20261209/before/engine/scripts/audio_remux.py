#!/usr/bin/env python3
"""
FFmpeg 极速音频重混通道（audio_remux.py）
职责：
1. 直接复用已有成片 MP4 的视频轨道（-c:v copy），零重新编码，保持分辨率、帧率、画质、码率完全不变；
2. 精确复刻 UniversalVertical916.tsx 的封面帧与转场重叠时间轴，合成 48kHz 立体声配音 + BGM（含音量、淡入淡出、人声压低）；
3. 严格校验原片兼容性与重混后的音视频时长/时间戳/采样率同步情况；任何不兼容均安全返回失败信号，由调度器自动回退到 Remotion 管线。
"""

from __future__ import annotations

import json
import os
import subprocess
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from engine_config import PUBLIC_DIR

COMPATIBLE_VIDEO_CODECS = {"h264", "hevc", "av1", "vp9", "mpeg4"}


def _parse_fps(rate_str: str) -> float:
    if not rate_str:
        return 0.0
    if "/" in rate_str:
        num, den = rate_str.split("/", 1)
        try:
            d = float(den)
            return float(num) / d if d > 0 else 0.0
        except ValueError:
            return 0.0
    try:
        return float(rate_str)
    except ValueError:
        return 0.0


def probe_media_streams(media_path: Path) -> Dict[str, Any]:
    """使用 ffprobe 获取视频流、音频流及容器元数据"""
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "stream=index,codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,pix_fmt,bit_rate,nb_frames,sample_rate,channels,duration,start_time"
        ":format=duration,size,bit_rate",
        "-of",
        "json",
        str(media_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=15, check=True)
    info = json.loads(res.stdout or "{}")
    streams = info.get("streams") or []
    v_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    a_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)
    fmt = info.get("format") or {}
    return {
        "video": v_stream,
        "audio": a_stream,
        "format": fmt,
    }


def resolve_effective_transition_frames(manifest: Dict[str, Any]) -> int:
    style_spec = manifest.get("styleSpec") or {}
    if style_spec.get("transitionType") == "cut":
        return 0
    if style_spec.get("transitionFrames") is not None:
        return max(0, int(round(float(style_spec["transitionFrames"]))))
    return int((manifest.get("outputSpec") or {}).get("transitionFrames") or 12)


def resolve_shot_transition_kind(
    shot: Dict[str, Any], is_last: bool, style_spec: Optional[Dict[str, Any]] = None
) -> str:
    if is_last:
        return "cut"
    pref = (style_spec or {}).get("transitionType")
    if pref == "cut":
        return "cut"
    if pref and pref != "mixed":
        return str(pref)
    return str(shot.get("transitionAfter") or "fade")


def compute_timeline_schedule(manifest: Dict[str, Any]) -> Dict[str, Any]:
    """精确复刻 UniversalVertical916.tsx 的帧级时间轴，返回总帧数与每镜配音起始毫秒"""
    out_spec = manifest.get("outputSpec") or {}
    fps = int(out_spec.get("fps") or 30)
    cover_frames = int((out_spec.get("cover") or {}).get("embeddedFrames") or 11)
    trans_frames = resolve_effective_transition_frames(manifest)
    style_spec = manifest.get("styleSpec") or {}
    shots = manifest.get("shots") or []

    cursor = cover_frames
    shots_sum = 0
    overlap_sum = 0
    shot_timings: List[Dict[str, Any]] = []

    for idx, shot in enumerate(shots):
        is_last = idx == len(shots) - 1
        build = shot.get("build") or {}
        dur_frames = int(build.get("durationFrames") or 150)
        t_kind = resolve_shot_transition_kind(shot, is_last, style_spec)
        overlap = trans_frames if (not is_last and t_kind != "cut" and trans_frames > 0) else 0

        start_sec = cursor / fps
        vo_dur = float(build.get("voDurationSec") or (dur_frames / fps))
        shot_timings.append(
            {
                "shotId": shot.get("shotId", f"shot_{idx + 1:02d}"),
                "startFrame": cursor,
                "startSec": start_sec,
                "startMs": int(round(start_sec * 1000.0)),
                "durationFrames": dur_frames,
                "voRelPath": build.get("voRelPath") or "",
                "voEndSec": start_sec + vo_dur,
            }
        )
        shots_sum += dur_frames
        overlap_sum += overlap
        cursor += dur_frames - overlap

    total_frames = cover_frames + (max(30, shots_sum - overlap_sum) if shots else 90)
    return {
        "fps": fps,
        "coverFrames": cover_frames,
        "coverSec": cover_frames / fps,
        "totalFrames": total_frames,
        "totalSec": total_frames / fps,
        "shots": shot_timings,
    }


def check_fast_remux_compatibility(
    existing_mp4: Path, manifest: Dict[str, Any]
) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
    """校验现有成片与分镜时间轴是否满足 FFmpeg stream copy 极速重混条件"""
    if not existing_mp4.exists() or existing_mp4.stat().st_size < 10_000:
        return False, "现有成片文件不存在或体积异常", None

    try:
        probe = probe_media_streams(existing_mp4)
    except Exception as exc:
        return False, f"ffprobe 解析现有成片失败: {exc}", None

    v_stream = probe.get("video")
    if not v_stream:
        return False, "现有成片缺少有效视频流", None

    codec = str(v_stream.get("codec_name") or "").lower()
    if codec not in COMPATIBLE_VIDEO_CODECS:
        return False, f"视频编码 {codec} 不在极速流拷贝兼容列表内", None

    out_spec = manifest.get("outputSpec") or {}
    expected_w = int(out_spec.get("width") or 1080)
    expected_h = int(out_spec.get("height") or 1920)
    expected_fps = float(out_spec.get("fps") or 30)

    actual_w = int(v_stream.get("width") or 0)
    actual_h = int(v_stream.get("height") or 0)
    if actual_w != expected_w or actual_h != expected_h:
        return False, f"分辨率不一致 (成片 {actual_w}x{actual_h} vs 目标 {expected_w}x{expected_h})", None

    actual_fps = _parse_fps(str(v_stream.get("avg_frame_rate") or v_stream.get("r_frame_rate") or ""))
    if actual_fps > 0 and abs(actual_fps - expected_fps) > 0.5:
        return False, f"帧率不一致 (成片 {actual_fps:.2f}fps vs 目标 {expected_fps:.2f}fps)", None

    timeline = compute_timeline_schedule(manifest)
    v_dur = float(v_stream.get("duration") or (probe.get("format") or {}).get("duration") or 0.0)
    if v_dur <= 0:
        return False, "无法获取现有成片视频轨时长", None

    if abs(v_dur - timeline["totalSec"]) > 0.25:
        return (
            False,
            f"原片时长 ({v_dur:.2f}s) 与当前分镜时间轴 ({timeline['totalSec']:.2f}s) 偏差超过 0.25s",
            None,
        )

    if not timeline["shots"]:
        return False, "当前分镜为空，无法进行音频重混", None

    for s in timeline["shots"]:
        vo_rel = s["voRelPath"]
        if not vo_rel or not (PUBLIC_DIR / vo_rel).exists():
            return False, f"缺少配音文件 {vo_rel or s['shotId']}，需回退完整管线", None

    return True, "ok", {"probe": probe, "timeline": timeline, "videoDuration": v_dur}


def fast_remux_audio_mp4(
    existing_mp4: Path,
    manifest: Dict[str, Any],
    out_mp4: Optional[Path] = None,
) -> Dict[str, Any]:
    """
    执行 FFmpeg stream copy 极速音频重混：
    - 保留原视频轨（-c:v copy），不重新编码；
    - 重新混合 48kHz 立体声配音与 BGM（支持换歌、人声/音乐音量、淡入淡出、人声自动压低）；
    - 校验输出成片的视频编码/分辨率/帧率/音频采样率/音画时长同步后原子落盘。
    """
    t0 = time.perf_counter()
    ok, reason, ctx = check_fast_remux_compatibility(existing_mp4, manifest)
    if not ok or ctx is None:
        raise RuntimeError(f"不满足极速音频重混条件: {reason}")

    target_mp4 = out_mp4 or existing_mp4
    tmp_mp4 = target_mp4.with_name(f"{target_mp4.stem}.remux_tmp.mp4")

    timeline = ctx["timeline"]
    v_dur = float(ctx["videoDuration"])
    orig_v = ctx["probe"]["video"]
    audio_spec = manifest.get("audioSpec") or {}

    voice_vol = float(audio_spec.get("voiceVolume") if audio_spec.get("voiceVolume") is not None else 1.0)
    bgm_rel = str(audio_spec.get("bgmRelPath") or "").strip()
    bgm_abs = (PUBLIC_DIR / bgm_rel) if bgm_rel else None
    bgm_enabled = (audio_spec.get("bgmEnabled", True) is not False) and bool(bgm_abs and bgm_abs.exists())

    base_vol = float(audio_spec.get("bgmBaseVolume") if audio_spec.get("bgmBaseVolume") is not None else 0.22)
    auto_duck = audio_spec.get("bgmAutoDucking", True) is not False
    ducked_vol = float(audio_spec.get("bgmDuckedVolume") if audio_spec.get("bgmDuckedVolume") is not None else 0.085)
    fade_in_sec = max(0.05, float(audio_spec.get("bgmFadeInSec") if audio_spec.get("bgmFadeInSec") is not None else 0.5))
    fade_out_sec = max(0.10, float(audio_spec.get("bgmFadeOutSec") if audio_spec.get("bgmFadeOutSec") is not None else 1.0))

    cmd: List[str] = ["ffmpeg", "-y", "-v", "error", "-i", str(existing_mp4)]
    filter_parts: List[str] = []
    vo_labels: List[str] = []

    for idx, s in enumerate(timeline["shots"], start=1):
        vo_abs = PUBLIC_DIR / s["voRelPath"]
        cmd.extend(["-i", str(vo_abs)])
        delay_ms = max(0, int(s["startMs"]))
        lbl = f"vo_{idx}"
        filter_parts.append(
            f"[{idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
            f"volume={voice_vol:.4f},adelay={delay_ms}|{delay_ms}[{lbl}]"
        )
        vo_labels.append(f"[{lbl}]")

    if len(vo_labels) == 1:
        filter_parts.append(
            f"{vo_labels[0]}apad=whole_dur={v_dur:.4f},atrim=0:{v_dur:.4f},asetpts=PTS-STARTPTS[voice_bus]"
        )
    else:
        filter_parts.append(
            f"{''.join(vo_labels)}amix=inputs={len(vo_labels)}:duration=longest:normalize=0,"
            f"apad=whole_dur={v_dur:.4f},atrim=0:{v_dur:.4f},asetpts=PTS-STARTPTS[voice_bus]"
        )

    if bgm_enabled and bgm_abs is not None:
        bgm_idx = len(timeline["shots"]) + 1
        cmd.extend(["-stream_loop", "-1", "-i", str(bgm_abs)])
        fade_out_start = max(0.0, v_dur - fade_out_sec)

        filter_parts.append(
            f"[{bgm_idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
            f"atrim=0:{v_dur:.4f},asetpts=PTS-STARTPTS,"
            f"volume={base_vol:.4f},"
            f"afade=t=in:st=0:d={fade_in_sec:.3f},"
            f"afade=t=out:st={fade_out_start:.3f}:d={fade_out_sec:.3f}[bgm_raw]"
        )

        # 开启人声侧链闪避（sidechaincompress）+ 统一标准化至 -14 LUFS
        if auto_duck:
            filter_parts.append("[voice_bus]asplit=2[vo_main][vo_sc]")
            filter_parts.append(
                "[bgm_raw][vo_sc]sidechaincompress=threshold=0.025:ratio=6:attack=25:release=260:makeup=1[bgm_ducked]"
            )
            filter_parts.append(
                "[vo_main][bgm_ducked]amix=inputs=2:duration=first:normalize=0,"
                "loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]"
            )
        else:
            filter_parts.append(
                "[voice_bus][bgm_raw]amix=inputs=2:duration=first:normalize=0,"
                "loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]"
            )
    else:
        filter_parts.append("[voice_bus]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]")

    filter_complex = ";".join(filter_parts)
    cmd.extend(
        [
            "-filter_complex",
            filter_complex,
            "-map",
            "0:v:0",
            "-map",
            "[aout]",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-ar",
            "48000",
            "-ac",
            "2",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            "-shortest",
            str(tmp_mp4),
        ]
    )

    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=60, check=False)
        if res.returncode != 0:
            raise RuntimeError(f"ffmpeg 执行失败 (code={res.returncode}): {res.stderr.strip()[:400]}")

        out_probe = probe_media_streams(tmp_mp4)
        new_v = out_probe.get("video")
        new_a = out_probe.get("audio")
        if not new_v or not new_a:
            raise RuntimeError("重混产物缺少视频流或音频流")

        if str(new_v.get("codec_name")) != str(orig_v.get("codec_name")):
            raise RuntimeError(f"视频编码发生意外变更: {orig_v.get('codec_name')} -> {new_v.get('codec_name')}")
        if int(new_v.get("width") or 0) != int(orig_v.get("width") or 0) or int(new_v.get("height") or 0) != int(
            orig_v.get("height") or 0
        ):
            raise RuntimeError("重混后视频分辨率与原片不一致")
        if str(new_a.get("sample_rate")) != "48000":
            raise RuntimeError(f"音频采样率非 48kHz: {new_a.get('sample_rate')}")

        new_v_dur = float(new_v.get("duration") or (out_probe.get("format") or {}).get("duration") or 0.0)
        new_a_dur = float(new_a.get("duration") or new_v_dur)
        if abs(new_v_dur - v_dur) > 0.15 or abs(new_a_dur - new_v_dur) > 0.20:
            raise RuntimeError(
                f"音视频时长同步校验不通过 (原视频 {v_dur:.2f}s, 新视频 {new_v_dur:.2f}s, 新音频 {new_a_dur:.2f}s)"
            )

        os.replace(tmp_mp4, target_mp4)
    except Exception:
        if tmp_mp4.exists():
            tmp_mp4.unlink(missing_ok=True)
        raise

    elapsed = round(time.perf_counter() - t0, 3)
    return {
        "mode": "ffmpeg_fast_remux",
        "elapsedSec": elapsed,
        "videoPath": str(target_mp4),
        "videoCodec": str(new_v.get("codec_name")),
        "resolution": f"{new_v.get('width')}x{new_v.get('height')}",
        "audioSampleRate": str(new_a.get("sample_rate")),
        "videoDurationSec": round(new_v_dur, 3),
        "audioDurationSec": round(new_a_dur, 3),
        "bgmEnabled": bgm_enabled,
        "bgmRelPath": bgm_rel if bgm_enabled else "",
    }
