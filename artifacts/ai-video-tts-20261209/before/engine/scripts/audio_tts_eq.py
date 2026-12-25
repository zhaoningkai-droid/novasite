#!/usr/bin/env python3
"""
云剑免费配音 + 48kHz 广播级温暖 EQ + 真实语音时间边界字幕对齐（audio_tts_eq.py）
"""

from __future__ import annotations

import asyncio
import re
import subprocess
from pathlib import Path
from typing import Any, Dict, List, Tuple

import edge_tts

# 通用高优行业视觉焦点词典（叠加分镜动态提取的 highlightKeywords，严禁把中文词组拦腰截断）
DOMAIN_KEYWORDS = [
    "江南园林味", "江南园林", "镂空花窗", "青砖花窗", "移步异景", "借景透景", "框景漏景",
    "影壁墙", "照壁墙", "黄金比例", "占墙六成", "主画占六成", "留白四成", "视觉重心",
    "光影层次", "竹影婆娑", "大白墙", "单调白墙", "青砖黛瓦", "立体深雕", "镂空透雕",
    "深浮雕", "高浮雕", "透雕层次", "青灰本色", "几何纹", "传统纹样", "角花线条",
    "收边线条", "画框感", "仿古青瓦", "压顶收边", "三样凑齐", "尺寸配错",
    "别墅或民宿", "实体厂现货", "源头实体厂", "源头厂家", "源头现货", "一站式配齐", "一站式采购",
    "搭配口诀", "先选纹样", "再配边框", "墙顶压瓦", "常备现货", "定制尺寸",
]


def ffprobe_duration(audio_path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe", "-v", "error", "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", str(audio_path),
        ]
    ).decode("utf-8").strip()
    return float(out)


async def _synthesize_with_boundaries(
    text: str, raw_mp3: Path, voice: str, rate: str
) -> List[Dict[str, Any]]:
    """调用 edge-tts 获取音频流及真实词/句级时间边界"""
    last_err = None
    for boundary_mode in ("WordBoundary", "SentenceBoundary"):
        for attempt in range(4):
            try:
                comm = edge_tts.Communicate(text, voice, rate=rate, boundary=boundary_mode)
                events: List[Dict[str, Any]] = []
                with open(raw_mp3, "wb") as f:
                    async for chunk in comm.stream():
                        ctype = chunk.get("type")
                        if ctype == "audio":
                            f.write(chunk["data"])
                        elif ctype in ("WordBoundary", "SentenceBoundary"):
                            events.append({
                                "start_ms": chunk["offset"] / 10000.0,
                                "dur_ms": chunk["duration"] / 10000.0,
                                "text": chunk["text"],
                            })
                if raw_mp3.exists() and raw_mp3.stat().st_size > 200:
                    if events or boundary_mode == "SentenceBoundary":
                        return events
                    break
            except Exception as e:
                last_err = e
                await asyncio.sleep(1.5 * (attempt + 1))
    if not raw_mp3.exists() or raw_mp3.stat().st_size == 0:
        raise RuntimeError(f"TTS 合成失败: {last_err}")
    return []


def split_into_caption_clauses(text: str, max_chars: int = 13) -> List[str]:
    """将口播台词切分为适合 9:16 信息流单行阅读的短拍（每屏控制在 7~13 字，严禁劈词折行）"""
    parts = re.split(r"([，。！？；：、,!\?;]+)", text.strip())
    clauses: List[str] = []
    buf = ""
    for p in parts:
        if not p:
            continue
        if re.fullmatch(r"[，。！？；：、,!\?;]+", p):
            if buf.strip():
                clauses.append(buf.strip())
                buf = ""
        else:
            buf += p

    if buf.strip():
        clauses.append(buf.strip())

    # 合并过短碎片（<6字），拆分过长分句（>max_chars）
    merged: List[str] = []
    for c in clauses:
        c_clean = re.sub(r"[“”‘’\"']", "", c).strip()
        if not c_clean:
            continue
        if merged and len(merged[-1]) + len(c_clean) <= 12:
            merged[-1] = f"{merged[-1]} {c_clean}"
        elif len(c_clean) > max_chars:
            mid = len(c_clean) // 2
            merged.append(c_clean[:mid])
            merged.append(c_clean[mid:])
        else:
            merged.append(c_clean)
    return merged or [text.strip()]


def pick_highlight_phrase(clause: str, custom_keywords: List[str] | None = None) -> str:
    """优先匹配当前分镜由编导提取的专属语义词，其次匹配行业词典；严禁拦腰切碎中文词组"""
    merged_kws: List[str] = []
    if custom_keywords:
        for k in sorted(custom_keywords, key=len, reverse=True):
            k_clean = k.strip()
            if len(k_clean) >= 2 and k_clean not in merged_kws:
                merged_kws.append(k_clean)
    for kw in DOMAIN_KEYWORDS:
        if kw not in merged_kws:
            merged_kws.append(kw)
    for kw in merged_kws:
        if kw in clause:
            return kw
    return ""


def align_clauses_to_boundaries(
    clauses: List[str],
    events: List[Dict[str, Any]],
    total_dur_ms: float,
    shift_ms: float,
    custom_keywords: List[str] | None = None,
) -> List[Dict[str, Any]]:
    """将展示分句对齐到真实语音词边界毫秒时间戳"""
    if not events:
        # 极端情况无边界事件时按字符权重比例分配
        total_chars = max(1, sum(len(c) for c in clauses))
        cur_ms = max(0.0, shift_ms)
        usable_ms = max(200.0, total_dur_ms - cur_ms)
        out = []
        for c in clauses:
            span = usable_ms * (len(c) / total_chars)
            out.append({
                "text": c,
                "highlight": pick_highlight_phrase(c, custom_keywords),
                "startMs": int(round(cur_ms)),
                "endMs": int(round(cur_ms + span)),
            })
            cur_ms += span
        return out

    # 按字符游标将 WordBoundary 映射到各分句
    norm_events = []
    for ev in events:
        st = max(0.0, ev["start_ms"] + shift_ms)
        ed = min(total_dur_ms, st + max(40.0, ev["dur_ms"]))
        w_clean = re.sub(r"\s+", "", ev["text"])
        if w_clean:
            norm_events.append((st, ed, w_clean))

    if not norm_events:
        return align_clauses_to_boundaries(clauses, [], total_dur_ms, shift_ms, custom_keywords)

    ev_idx = 0
    ev_total = len(norm_events)
    aligned: List[Dict[str, Any]] = []

    for c_i, clause in enumerate(clauses):
        pure_clause = re.sub(r"[，。！？；：、,\s]", "", clause)
        target_len = max(1, len(pure_clause))
        acc_len = 0
        start_ms = norm_events[min(ev_idx, ev_total - 1)][0]
        end_ms = start_ms + 300.0

        while ev_idx < ev_total:
            st, ed, w_txt = norm_events[ev_idx]
            if acc_len == 0:
                start_ms = st
            acc_len += len(w_txt)
            end_ms = ed
            ev_idx += 1
            if acc_len >= target_len or (c_i < len(clauses) - 1 and ev_total - ev_idx < len(clauses) - 1 - c_i):
                break

        if c_i == len(clauses) - 1:
            end_ms = max(end_ms, total_dur_ms)

        aligned.append({
            "text": clause,
            "highlight": pick_highlight_phrase(clause, custom_keywords),
            "startMs": int(round(start_ms)),
            "endMs": int(round(max(start_ms + 220.0, end_ms))),
        })

    # 使相邻字幕无缝衔接，避免屏幕闪烁空白
    for i in range(len(aligned) - 1):
        aligned[i]["endMs"] = aligned[i + 1]["startMs"]
    aligned[0]["startMs"] = 0
    return aligned


def _build_eq_af_chain(eq_preset: str, lead_pad_ms: float) -> str:
    delay_part = f"adelay={int(lead_pad_ms)}|{int(lead_pad_ms)}" if lead_pad_ms > 0 else "anull"
    if eq_preset == "documentary_warm_v1":
        # 广电暖声 EQ 标准：165Hz +2.2dB / 3600Hz +1.6dB + 动态压缩 + -14 LUFS 标准化
        return (
            f"{delay_part},"
            "highpass=f=75,"
            "equalizer=f=165:width_type=q:width=1.2:g=2.2,"
            "equalizer=f=3600:width_type=q:width=1.4:g=1.6,"
            "acompressor=threshold=-18dB:ratio=2.4:attack=12:release=160,"
            "loudnorm=I=-14:TP=-1.5:LRA=9"
        )
    if eq_preset == "clear_bright":
        return (
            f"{delay_part},"
            "highpass=f=95,"
            "equalizer=f=2800:width_type=q:width=1.3:g=2.4,"
            "equalizer=f=5600:width_type=q:width=1.5:g=1.6,"
            "acompressor=threshold=-17dB:ratio=2.2:attack=12:release=150,"
            "loudnorm=I=-14:TP=-1.5:LRA=8"
        )
    return f"{delay_part},loudnorm=I=-14:TP=-1.5:LRA=10"


def process_uploaded_voiceover(
    src_audio: Path,
    text: str,
    out_wav: Path,
    eq_preset: str = "documentary_warm_v1",
    highlight_keywords: List[str] | None = None,
) -> Tuple[float, List[Dict[str, Any]]]:
    """处理用户自定义上传的人声录音：48kHz 均衡响度标准化 + 按台词字数对齐时间轴字幕"""
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    af_chain = _build_eq_af_chain(eq_preset, lead_pad_ms=0.0)
    subprocess.run(
        [
            "ffmpeg", "-y", "-i", str(src_audio),
            "-af", af_chain,
            "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", str(out_wav),
        ],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    final_dur = round(ffprobe_duration(out_wav), 3)
    clauses = split_into_caption_clauses(text)
    captions = align_clauses_to_boundaries(clauses, [], final_dur * 1000.0, 0.0, highlight_keywords)
    return final_dur, captions


def generate_shot_voiceover(
    text: str,
    out_wav: Path,
    voice: str = "zh-CN-YunjianNeural",
    rate: str = "+4%",
    eq_preset: str = "documentary_warm_v1",
    highlight_keywords: List[str] | None = None,
) -> Tuple[float, List[Dict[str, Any]]]:
    """生成 48kHz 均衡 WAV 配音（切除句首句尾静音气口 + 广电暖声 EQ）并返回 (时长秒数, 真实毫秒对齐字幕数组)"""
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    raw_mp3 = out_wav.with_suffix(".raw.mp3")
    trim_lead_wav = out_wav.with_suffix(".trim_lead.wav")
    trim_wav = out_wav.with_suffix(".trim.wav")

    events = asyncio.run(_synthesize_with_boundaries(text, raw_mp3, voice, rate))
    raw_dur = ffprobe_duration(raw_mp3)

    # 先切除句首静音气口并精准测量前部裁剪毫秒（保证字幕时间轴严密对齐）
    subprocess.run(
        [
            "ffmpeg", "-y", "-i", str(raw_mp3),
            "-af", "silenceremove=start_periods=1:start_silence=0.02:start_threshold=-45dB",
            "-ar", "48000", "-ac", "2", str(trim_lead_wav),
        ],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    lead_trimmed_dur = ffprobe_duration(trim_lead_wav)
    stripped_lead_ms = max(0.0, (raw_dur - lead_trimmed_dur) * 1000.0)

    # 再切除句尾静音气口（areverse -> silenceremove -> areverse）
    subprocess.run(
        [
            "ffmpeg", "-y", "-i", str(trim_lead_wav),
            "-af", "areverse,silenceremove=start_periods=1:start_silence=0.03:start_threshold=-45dB,areverse",
            "-ar", "48000", "-ac", "2", str(trim_wav),
        ],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    lead_pad_ms = 45.0
    af_chain = _build_eq_af_chain(eq_preset, lead_pad_ms)

    subprocess.run(
        [
            "ffmpeg", "-y", "-i", str(trim_wav),
            "-af", af_chain,
            "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", str(out_wav),
        ],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )

    raw_mp3.unlink(missing_ok=True)
    trim_lead_wav.unlink(missing_ok=True)
    trim_wav.unlink(missing_ok=True)

    final_dur = round(ffprobe_duration(out_wav), 3)
    shift_ms = lead_pad_ms - stripped_lead_ms
    clauses = split_into_caption_clauses(text)
    captions = align_clauses_to_boundaries(clauses, events, final_dur * 1000.0, shift_ms, highlight_keywords)

    return final_dur, captions


def format_srt_timestamp(ms: int) -> str:
    ms = max(0, ms)
    h = ms // 3600000
    ms %= 3600000
    m = ms // 60000
    ms %= 60000
    s = ms // 1000
    rem = ms % 1000
    return f"{h:02d}:{m:02d}:{s:02d},{rem:03d}"
