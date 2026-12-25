#!/usr/bin/env python3
"""
只读关键帧与技术元数据提取工具（严禁修改原始素材目录）
输入：只读视频路径
输出：独立引擎工作区内的元数据 JSON、首/中/尾 3 张 BT.709 关键帧与拼接预览条
"""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
import time
from pathlib import Path
from typing import Any, Dict, List
from PIL import Image, ImageDraw

# 检测当前 FFmpeg 是否内置 zscale + tonemap 滤镜，用于 HDR 关键帧快速转标准 BT.709
def _detect_hdr_filter() -> str:
    try:
        out = subprocess.check_output(
            ["ffmpeg", "-hide_banner", "-filters"],
            stderr=subprocess.DEVNULL,
        ).decode("utf-8", "ignore")
        if " zscale " in out and " tonemap " in out:
            return (
                "zscale=t=linear:npl=100,format=gbrpf32le,"
                "zscale=p=bt709,tonemap=tonemap=hable:desat=0,"
                "zscale=t=bt709:m=bt709:r=tv,format=yuvj420p"
            )
    except Exception:
        pass
    return "colorspace=all=bt709:iall=bt2020:fast=1,format=yuvj420p"


HDR_TONEMAP_VF = _detect_hdr_filter()


def probe_video_readonly(video_path: Path) -> Dict[str, Any]:
    """只读读取原片流信息、时长、分辨率、旋转角度与 HDR 状态"""
    if not video_path.exists():
        raise FileNotFoundError(f"素材不存在: {video_path}")

    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        (
            "stream=codec_type,codec_name,width,height,pix_fmt,"
            "color_space,color_transfer,color_primaries,r_frame_rate:"
            "stream_tags=rotate:stream_side_data=rotation:"
            "format=duration,size"
        ),
        "-of",
        "json",
        str(video_path),
    ]
    raw = json.loads(subprocess.check_output(cmd).decode("utf-8"))
    v_stream = next(
        (s for s in raw.get("streams", []) if s.get("codec_type") == "video"), {}
    )
    has_audio = any(s.get("codec_type") == "audio" for s in raw.get("streams", []))
    fmt = raw.get("format", {})

    width = int(v_stream.get("width", 0))
    height = int(v_stream.get("height", 0))
    rotation = int(v_stream.get("tags", {}).get("rotate", 0))
    for sd in v_stream.get("side_data_list", []):
        if "rotation" in sd:
            rotation = int(sd["rotation"])

    eff_w, eff_h = (height, width) if abs(rotation) in (90, 270) else (width, height)
    duration = round(float(fmt.get("duration", 0.0)), 3)
    size_mb = round(int(fmt.get("size", 0)) / (1024 * 1024), 2)
    color_trc = v_stream.get("color_transfer", "unknown")
    pix_fmt = v_stream.get("pix_fmt", "unknown")
    is_hdr = color_trc in ("arib-std-b67", "smpte2084") or "10le" in pix_fmt

    return {
        "path": str(video_path),
        "filename": video_path.name,
        "category_dir": video_path.parent.name,
        "codec": v_stream.get("codec_name", "unknown"),
        "width": eff_w,
        "height": eff_h,
        "orientation": "portrait" if eff_h > eff_w else "landscape",
        "duration_sec": duration,
        "size_mb": size_mb,
        "fps_raw": v_stream.get("r_frame_rate", ""),
        "pix_fmt": pix_fmt,
        "color_transfer": color_trc,
        "is_hdr": is_hdr,
        "has_audio": has_audio,
        "usable_by_duration": duration >= 2.0,
    }


def extract_keyframes_readonly(
    video_path: Path,
    out_dir: Path,
    is_hdr: bool,
    duration_sec: float,
    max_side: int = 960,
) -> Dict[str, Any]:
    """抽取 15% / 50% / 85% 三个时间点关键帧，并拼合三联预览图供模型与人工复核"""
    t0 = time.perf_counter()
    out_dir.mkdir(parents=True, exist_ok=True)
    slug_hash = hashlib.md5(str(video_path).encode("utf-8")).hexdigest()[:8]
    stem = f"{video_path.parent.name}_{video_path.stem}_{slug_hash}"

    ratios = [0.15, 0.50, 0.85] if duration_sec >= 1.5 else [0.50]
    frame_paths: List[str] = []

    scale_expr = f"scale='min({max_side},iw)':'min({max_side},ih)':force_original_aspect_ratio=decrease"
    vf = f"{HDR_TONEMAP_VF},{scale_expr}" if is_hdr else f"{scale_expr},format=yuvj420p"

    for idx, r in enumerate(ratios):
        ts = max(0.05, min(duration_sec - 0.05, duration_sec * r))
        out_jpg = out_dir / f"{stem}_f{idx}_{ts:.2f}s.jpg"
        cmd = [
            "ffmpeg",
            "-y",
            "-ss",
            f"{ts:.3f}",
            "-i",
            str(video_path),
            "-frames:v",
            "1",
            "-vf",
            vf,
            "-q:v",
            "3",
            str(out_jpg),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        frame_paths.append(str(out_jpg))

    # 生成三联图（Contact Sheet），让视觉模型一次看清镜头首中尾与运镜变化
    pil_imgs = [Image.open(p).convert("RGB") for p in frame_paths]
    pad = 12
    total_w = sum(im.width for im in pil_imgs) + pad * (len(pil_imgs) + 1)
    max_h = max(im.height for im in pil_imgs) + pad * 2 + 28
    sheet = Image.new("RGB", (total_w, max_h), (24, 24, 28))
    draw = ImageDraw.Draw(sheet)

    x = pad
    for idx, (im, r) in enumerate(zip(pil_imgs, ratios)):
        ts = max(0.05, min(duration_sec - 0.05, duration_sec * r))
        sheet.paste(im, (x, pad + 24))
        draw.text((x + 6, 6), f"#{idx+1} @{ts:.1f}s / {duration_sec:.1f}s", fill=(235, 210, 130))
        x += im.width + pad

    sheet_path = out_dir / f"{stem}_contact_sheet.jpg"
    sheet.save(sheet_path, quality=90)
    elapsed = round(time.perf_counter() - t0, 3)

    return {
        "frame_paths": frame_paths,
        "contact_sheet_path": str(sheet_path),
        "extract_time_sec": elapsed,
    }
