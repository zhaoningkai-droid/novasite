#!/usr/bin/env python3
"""
单任务增量媒体预处理器（prepare_job.py）
核心特性：
1. 计算每个分镜独立的 audioHash 与 visualHash，只改某 1 个分镜时其余分镜 100% 命中缓存秒级复用；
2. 先合成 48kHz 云剑温暖 EQ 配音与真实毫秒字幕，据实测音频长度精确计算画面帧数；
3. 自动路由：真实视频走 avconvert、AI 场景图走 Depth-Anything-V2 3D 视差、前后对比图走色温对齐；
4. 同步生成 Remotion public/jobs/<job_id>/ 静态挂载资源、SRT 字幕文件与社媒发布文案包。
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import shutil
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List

from audio_tts_eq import format_srt_timestamp, generate_shot_voiceover
from parallax_depth import fit_and_harmonize_image, render_3d_parallax_clip
from transcode_avconvert import transcode_real_clip

ENGINE_ROOT = Path(os.getenv("VIDEO_ENGINE_ROOT") or Path(__file__).resolve().parent.parent)
WORKSPACES_DIR = ENGINE_ROOT / "workspaces"
PUBLIC_DIR = ENGINE_ROOT / "public"


def _normalize_for_hash(val: Any) -> Any:
    """对齐 Python 与 Node.js/PostgreSQL JSONB 的整数浮点表示（如 1.0 -> 1），防止跨语言往返产生伪哈希失配"""
    if isinstance(val, dict):
        return {k: _normalize_for_hash(v) for k, v in val.items()}
    if isinstance(val, list):
        return [_normalize_for_hash(x) for x in val]
    if isinstance(val, float) and val.is_integer():
        return int(val)
    return val


def sha256_short(payload: Any) -> str:
    raw = json.dumps(_normalize_for_hash(payload), sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def ensure_public_bgm() -> None:
    src_bgm = ENGINE_ROOT / "assets" / "bgm"
    dst_bgm = PUBLIC_DIR / "bgm"
    dst_bgm.mkdir(parents=True, exist_ok=True)
    for p in src_bgm.glob("*.mp3"):
        target = dst_bgm / p.name
        if not target.exists():
            shutil.copy2(p, target)


def export_global_srt_and_copy(manifest: Dict[str, Any], job_dir: Path) -> None:
    fps = int(manifest["outputSpec"]["fps"])
    trans_frames = int(manifest["outputSpec"]["transitionFrames"])
    cover_frames = int(manifest["outputSpec"]["cover"]["embeddedFrames"])

    # 片头内嵌封面之后的起始毫秒偏移
    timeline_frames = cover_frames
    srt_lines: List[str] = []
    idx = 1

    for s_i, shot in enumerate(manifest["shots"]):
        build = shot["build"]
        shot_start_ms = int(round((timeline_frames / fps) * 1000.0))
        for cap in build["captions"]:
            st = shot_start_ms + int(cap["startMs"])
            ed = shot_start_ms + int(cap["endMs"])
            srt_lines.append(f"{idx}")
            srt_lines.append(f"{format_srt_timestamp(st)} --> {format_srt_timestamp(ed)}")
            srt_lines.append(cap["text"])
            srt_lines.append("")
            idx += 1

        timeline_frames += int(build["durationFrames"])
        if s_i < len(manifest["shots"]) - 1:
            timeline_frames -= trans_frames

    out_dir = job_dir / "output"
    out_dir.mkdir(parents=True, exist_ok=True)
    srt_path = out_dir / "captions.srt"
    srt_path.write_text("\n".join(srt_lines), encoding="utf-8")

    topic = manifest["topic"]
    tags_str = " ".join(f"#{t}" for t in topic.get("hashtags", []))
    copy_md = (
        f"# 视频发布信息包\n\n"
        f"- **干货陈述式短标题（视频号/抖音搜索推荐）**：`{topic['shortTitle']}`\n"
        f"- **痛点备选标题**：`{topic.get('hookTitle', '')}`\n\n"
        f"## 发布正文\n"
        f"{topic.get('publishSummary', '')}\n"
        f"{tags_str}\n"
    )
    copy_path = out_dir / "publish_copy.md"
    copy_path.write_text(copy_md, encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--job", required=True, help="任务 ID")
    parser.add_argument("--force-shot", help="强制重做指定 shotId（如 shot_02）")
    args = parser.parse_args()

    job_dir = WORKSPACES_DIR / args.job
    manifest_path = job_dir / "manifest.json"
    if not manifest_path.exists():
        raise FileNotFoundError(f"未找到任务清单: {manifest_path}")

    with open(manifest_path, "r", encoding="utf-8") as f:
        manifest = json.load(f)

    ensure_public_bgm()
    pub_job_dir = PUBLIC_DIR / "jobs" / args.job
    pub_job_dir.mkdir(parents=True, exist_ok=True)
    supp_dir = job_dir / "supplements"

    fps = int(manifest["outputSpec"]["fps"])
    trans_frames = int(manifest["outputSpec"]["transitionFrames"])
    trans_sec = trans_frames / fps
    audio_spec = manifest["audioSpec"]
    shots = manifest["shots"]

    print(f"=== 开始预处理任务 {args.job} (共 {len(shots)} 个分镜) ===", flush=True)

    for idx, shot in enumerate(shots):
        sid = shot["shotId"]
        is_last = idx == len(shots) - 1
        force = args.force_shot == sid
        prev_build: Dict[str, Any] = shot.get("build") or {}

        # 1. 检查音频增量缓存
        a_hash = sha256_short({
            "v": "hl_v2",
            "text": shot["narrationText"],
            "voice": audio_spec["ttsVoice"],
            "rate": audio_spec["ttsRate"],
            "eq": audio_spec["eqPreset"],
        })
        vo_rel = f"jobs/{args.job}/{sid}_vo.wav"
        vo_abs = PUBLIC_DIR / vo_rel

        if not force and prev_build.get("audioHash") == a_hash and vo_abs.exists():
            vo_dur = float(prev_build["voDurationSec"])
            captions = prev_build["captions"]
            print(f"  [{sid}] 音频命中缓存 ({vo_dur:.2f}s)", flush=True)
        else:
            print(f"  [{sid}] 正在合成云剑温暖 EQ 配音与字幕边界...", flush=True)
            vo_dur, captions = generate_shot_voiceover(
                text=shot["narrationText"],
                out_wav=vo_abs,
                voice=audio_spec["ttsVoice"],
                rate=audio_spec["ttsRate"],
                eq_preset=audio_spec["eqPreset"],
            )

        tail_pad = 0.65 if is_last else 0.42
        shot_sec = vo_dur + tail_pad + (0.0 if is_last else trans_sec)
        dur_frames = int(math.ceil(shot_sec * fps))
        exact_clip_sec = round(dur_frames / fps + 0.15, 3)

        # 2. 检查画面增量缓存并生成对应动态/转码媒体
        sk = shot["sourceKind"]
        v_hash = sha256_short({
            "sourceKind": sk,
            "durFrames": dur_frames,
            "realAsset": shot.get("realAsset"),
            "aiImage": shot.get("aiImage"),
            "localMotion": shot.get("localMotion"),
        })

        media_rel = f"jobs/{args.job}/{sid}_visual.mp4"
        media_abs = PUBLIC_DIR / media_rel
        before_rel = None
        after_rel = None

        if sk == "before_after_pair":
            ai_img = shot["aiImage"]
            b_src = supp_dir / ai_img["beforeFileName"]
            a_src = supp_dir / ai_img["afterFileName"]
            if not b_src.exists() or not a_src.exists():
                raise FileNotFoundError(
                    f"[{sid}] 缺少前后对比补充图: {b_src} 或 {a_src}，请先完成 AI 补图。"
                )
            before_rel = f"jobs/{args.job}/{sid}_before.jpg"
            after_rel = f"jobs/{args.job}/{sid}_after.jpg"
            b_abs = PUBLIC_DIR / before_rel
            a_abs = PUBLIC_DIR / after_rel
            if force or prev_build.get("visualHash") != v_hash or not b_abs.exists() or not a_abs.exists():
                print(f"  [{sid}] 正在校准前后对比图片色温与 9:16 构图...", flush=True)
                fit_and_harmonize_image(b_src, 1080, 1920, color_match="none", out_calibrated_jpg=b_abs)
                fit_and_harmonize_image(
                    a_src, 1080, 1920, color_match=ai_img.get("colorMatch", "jiangnan_cyan_brick"), out_calibrated_jpg=a_abs
                )
            media_rel = after_rel
        elif sk == "real_video":
            ra = shot["realAsset"]
            avail_dur = float(ra.get("trimDurationSec") or exact_clip_sec)
            req_rate = float(ra.get("playbackRate", 1.0))
            # 利用 60fps 原片优势自动兜底平滑慢放，严防口播尾音处视频定格冻帧
            eff_rate = round(min(req_rate, max(0.55, avail_dur / max(0.5, exact_clip_sec))), 3)
            if not force and prev_build.get("visualHash") == v_hash and media_abs.exists():
                print(f"  [{sid}] 实拍切片命中缓存 ({ra['assetId']})", flush=True)
            else:
                print(
                    f"  [{sid}] 正在 avconvert 原色转码裁剪实拍: {Path(ra['readOnlyPath']).name} "
                    f"(start={ra['trimStartSec']}s, rate={eff_rate})...",
                    flush=True,
                )
                transcode_real_clip(
                    read_only_path=Path(ra["readOnlyPath"]),
                    out_mp4=media_abs,
                    start_sec=float(ra["trimStartSec"]),
                    target_out_dur_sec=exact_clip_sec,
                    playback_rate=eff_rate,
                    is_hdr=bool(ra.get("isHdr", True)),
                    orientation=ra.get("orientation", "portrait"),
                    landscape_mode=ra.get("landscapeMode") or "pan_scan",
                )
        elif sk == "ai_image":
            ai_img = shot["aiImage"]
            lm = shot.get("localMotion") or {}
            src_img = supp_dir / ai_img["fileName"]
            if not src_img.exists():
                raise FileNotFoundError(f"[{sid}] 缺少 AI 补充图片: {src_img}")
            if not force and prev_build.get("visualHash") == v_hash and media_abs.exists():
                print(f"  [{sid}] 3D 视差动态切片命中缓存 ({ai_img['fileName']})", flush=True)
            else:
                print(
                    f"  [{sid}] 正在生成 Depth-Anything-V2 3D 景深视差镜头 ({lm.get('cameraMove', 'push_in')})...",
                    flush=True,
                )
                render_3d_parallax_clip(
                    src_img_path=src_img,
                    out_mp4=media_abs,
                    duration_sec=exact_clip_sec,
                    fps=fps,
                    camera_move=lm.get("cameraMove", "push_in"),
                    intensity=float(lm.get("intensity", 0.42)),
                    color_match=ai_img.get("colorMatch", "jiangnan_cyan_brick"),
                    sunlight_sweep=bool(lm.get("sunlightSweep", True)),
                )

        shot["build"] = {
            "audioHash": a_hash,
            "visualHash": v_hash,
            "voRelPath": vo_rel,
            "voDurationSec": vo_dur,
            "mediaRelPath": media_rel,
            "beforeMediaRelPath": before_rel,
            "afterMediaRelPath": after_rel,
            "durationFrames": dur_frames,
            "captions": captions,
        }

    # 为通用封面选取一张干净高清底图（优先取 AI 江南庭院落地成景图，若无则从实拍切片抽一帧）
    cover_bg_rel = f"jobs/{args.job}/cover_bg.jpg"
    cover_bg_abs = PUBLIC_DIR / cover_bg_rel
    preferred_img = None
    for s in shots:
        if s["sourceKind"] == "before_after_pair" and s["build"].get("afterMediaRelPath"):
            preferred_img = PUBLIC_DIR / s["build"]["afterMediaRelPath"]
            break
        if s["sourceKind"] == "ai_image":
            cand = supp_dir / s["aiImage"]["fileName"]
            if cand.exists():
                preferred_img = cand
                break

    if preferred_img and preferred_img.exists():
        fit_and_harmonize_image(preferred_img, 1080, 1920, color_match="jiangnan_cyan_brick", out_calibrated_jpg=cover_bg_abs)
    else:
        # 从第一个实拍视频切片抽帧作为封面底图
        first_vid = next((PUBLIC_DIR / s["build"]["mediaRelPath"] for s in shots if s["sourceKind"] == "real_video"), None)
        if first_vid and first_vid.exists():
            import subprocess
            subprocess.run(
                ["ffmpeg", "-y", "-ss", "1.0", "-i", str(first_vid), "-frames:v", "1", "-q:v", "2", str(cover_bg_abs)],
                check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
    manifest["outputSpec"]["cover"]["bgMediaRelPath"] = cover_bg_rel
    manifest["updatedAt"] = datetime.now().isoformat()

    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    # 同步一份最新 manifest 到 public/jobs/<job_id>/manifest.json 供 Remotion Studio 预览与 CLI 渲染
    shutil.copy2(manifest_path, pub_job_dir / "manifest.json")
    export_global_srt_and_copy(manifest, job_dir)
    print(f"=== 任务 {args.job} 预处理全部就绪！===", flush=True)


if __name__ == "__main__":
    main()
