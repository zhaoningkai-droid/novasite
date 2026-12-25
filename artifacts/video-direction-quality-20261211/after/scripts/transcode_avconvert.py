#!/usr/bin/env python3
"""
跨平台 HDR->SDR 原色转码与 9:16 实拍裁剪适配器（transcode_avconvert.py）
- macOS Worker：优先调用系统原生 /usr/bin/avconvert 无损转换 iPhone 10-bit HLG HDR；
- Linux Worker：自动回退至 FFmpeg zscale+tonemap 色彩空间转换；
- 按企业（tenant_id）物理隔离 SDR 母版缓存目录，严禁跨企业共享缓存文件。
"""

from __future__ import annotations

import hashlib
import subprocess
from pathlib import Path
from typing import Optional

from engine_config import get_tenant_sdr_cache_dir
from extract_keyframes import HDR_TONEMAP_VF

AVCONVERT_BIN = Path("/usr/bin/avconvert")


def ensure_sdr_master(src_mov: Path, is_hdr: bool, tenant_id: Optional[str | int] = None) -> Path:
    if not src_mov.exists():
        raise FileNotFoundError(f"原始实拍视频不存在: {src_mov}")

    if not is_hdr:
        return src_mov

    sdr_cache_dir = get_tenant_sdr_cache_dir(tenant_id)
    sdr_cache_dir.mkdir(parents=True, exist_ok=True)
    key = hashlib.md5(f"{src_mov}:{src_mov.stat().st_size}".encode("utf-8")).hexdigest()[:12]
    cached_sdr = sdr_cache_dir / f"{src_mov.parent.name}_{src_mov.stem}_{key}_sdr.mp4"

    if not cached_sdr.exists() or cached_sdr.stat().st_size < 1024:
        if AVCONVERT_BIN.exists():
            subprocess.run(
                [
                    str(AVCONVERT_BIN),
                    "--source", str(src_mov),
                    "--output", str(cached_sdr),
                    "--preset", "PresetHighestQuality",
                    "--replace",
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        else:
            # Linux Worker 兼容回退路径
            subprocess.run(
                [
                    "ffmpeg", "-y", "-i", str(src_mov),
                    "-vf", f"{HDR_TONEMAP_VF},format=yuv420p",
                    "-c:v", "libx264", "-preset", "fast", "-crf", "17",
                    "-c:a", "aac",
                    str(cached_sdr),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
    return cached_sdr


def transcode_real_clip(
    read_only_path: Path,
    out_mp4: Path,
    start_sec: float,
    target_out_dur_sec: float,
    playback_rate: float = 1.0,
    is_hdr: bool = True,
    orientation: str = "portrait",
    landscape_mode: str = "pan_scan",
    tenant_id: Optional[str | int] = None,
    source_duration_sec: Optional[float] = None,
) -> None:
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    sdr_src = ensure_sdr_master(read_only_path, is_hdr=is_hdr, tenant_id=tenant_id)

    rate = max(0.50, min(1.25, playback_rate))
    src_read_dur = target_out_dur_sec * rate + 0.15
    if source_duration_sec is not None:
        src_read_dur = min(src_read_dur, source_duration_sec)
    pts_expr = f"setpts={1.0 / rate:.4f}*PTS," if abs(rate - 1.0) > 0.02 else ""

    if orientation == "landscape" and landscape_mode == "pan_scan":
        vf = (
            f"{pts_expr}"
            "scale=-2:1920,"
            f"crop=1080:1920:'(iw-1080)*min(1,t/{max(1.0, target_out_dur_sec):.2f})':0,"
            "fps=30,format=yuv420p"
        )
    elif orientation == "landscape" and landscape_mode == "blurred_frame":
        vf = (
            f"{pts_expr}"
            "split[bg][fg];"
            "[bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=28:4,eq=brightness=-0.12[bg2];"
            "[fg]scale=1080:-2[fg2];"
            "[bg2][fg2]overlay=0:(H-h)/2,fps=30,format=yuv420p"
        )
    else:
        vf = (
            f"{pts_expr}"
            "scale=1080:1920:force_original_aspect_ratio=increase,"
            "crop=1080:1920,fps=30,format=yuv420p"
        )

    vf += f",tpad=stop_mode=clone:stop_duration={target_out_dur_sec:.3f}"
    cmd = [
        "ffmpeg", "-y",
        "-ss", f"{max(0.0, start_sec):.3f}",
        "-t", f"{src_read_dur:.3f}",
        "-i", str(sdr_src),
        "-vf", vf,
        "-t", f"{target_out_dur_sec:.3f}",
        "-an",
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "17",
        "-colorspace", "bt709",
        "-color_primaries", "bt709",
        "-color_trc", "bt709",
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
