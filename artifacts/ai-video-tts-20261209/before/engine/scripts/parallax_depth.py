#!/usr/bin/env python3
"""
本地 Depth-Anything-V2 深度推理与真 2.5D/3D 景深视差动态合成引擎（parallax_depth.py）
包含：
1. 青砖古建色温融合校准（消除 AI 生图的暖黄塑料感，衔接 iPhone 4K 实拍）；
2. 本地缓存 Depth-Anything-V2-Small-hf 深度估计；
3. 边缘防撕裂深度导向柔化 + 非线性三维透视位移 + 江南庭院晨光微扫光；
4. 直接流式编码输出 1080x1920@30fps H.264 MP4。
"""

from __future__ import annotations

import math
import subprocess
from pathlib import Path
from typing import Optional

import cv2
import numpy as np
import torch
from PIL import Image
from transformers import AutoImageProcessor, AutoModelForDepthEstimation

DEPTH_MODEL_ID = "depth-anything/Depth-Anything-V2-Small-hf"
_CACHED_MODEL = None
_CACHED_PROCESSOR = None
_CACHED_DEVICE = None


def _get_depth_model():
    global _CACHED_MODEL, _CACHED_PROCESSOR, _CACHED_DEVICE
    if _CACHED_MODEL is None:
        _CACHED_DEVICE = "mps" if torch.backends.mps.is_available() else "cpu"
        try:
            _CACHED_PROCESSOR = AutoImageProcessor.from_pretrained(DEPTH_MODEL_ID, local_files_only=True)
            _CACHED_MODEL = AutoModelForDepthEstimation.from_pretrained(DEPTH_MODEL_ID, local_files_only=True).to(_CACHED_DEVICE).eval()
        except Exception:
            _CACHED_PROCESSOR = AutoImageProcessor.from_pretrained(DEPTH_MODEL_ID)
            _CACHED_MODEL = AutoModelForDepthEstimation.from_pretrained(DEPTH_MODEL_ID).to(_CACHED_DEVICE).eval()
    return _CACHED_MODEL, _CACHED_PROCESSOR, _CACHED_DEVICE


def fit_and_harmonize_image(
    src_img_path: Path,
    target_w: int = 1080,
    target_h: int = 1920,
    color_match: str = "jiangnan_cyan_brick",
    out_calibrated_jpg: Optional[Path] = None,
) -> np.ndarray:
    """将任意比例图片无损裁切适配至 1080x1920，并执行江南青砖色温融合"""
    bgr = cv2.imread(str(src_img_path))
    if bgr is None:
        raise RuntimeError(f"无法读取补充图片: {src_img_path}")

    h, w = bgr.shape[:2]
    scale = max(target_w / w, target_h / h)
    nw, nh = int(round(w * scale)), int(round(h * scale))
    resized = cv2.resize(bgr, (nw, nh), interpolation=cv2.INTER_LANCZOS4)
    x0 = max(0, (nw - target_w) // 2)
    y0 = max(0, (nh - target_h) // 2)
    cropped = resized[y0 : y0 + target_h, x0 : x0 + target_w].copy()

    if color_match == "jiangnan_cyan_brick":
        # 适度压低 AI 图片过饱和暖调，微提暗部青灰冷润质感，使其贴近真实青砖实拍
        hsv = cv2.cvtColor(cropped, cv2.COLOR_BGR2HSV).astype(np.float32)
        hsv[:, :, 1] *= 0.90  # 降 10% 浮夸饱和度
        hsv[:, :, 1] = np.clip(hsv[:, :, 1], 0, 255)
        cropped = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2BGR)

        # 轻微 S 曲线与冷暖平衡（蓝通道阴影微抬 +2，红通道高光微收）
        b, g, r = cv2.split(cropped.astype(np.float32))
        b = np.clip(b * 1.015 + 1.5, 0, 255)
        r = np.clip(r * 0.985, 0, 255)
        cropped = cv2.merge([b, g, r]).astype(np.uint8)

    if out_calibrated_jpg is not None:
        out_calibrated_jpg.parent.mkdir(parents=True, exist_ok=True)
        cv2.imwrite(str(out_calibrated_jpg), cropped, [cv2.IMWRITE_JPEG_QUALITY, 95])

    return cropped


def estimate_smooth_depth(bgr_1080x1920: np.ndarray) -> np.ndarray:
    """输出 [0, 1] 归一化平滑深度矩阵（1.0=最近前景，0.0=最远背景），边缘做防撕裂柔化"""
    model, processor, device = _get_depth_model()
    rgb = cv2.cvtColor(bgr_1080x1920, cv2.COLOR_BGR2RGB)
    pil_im = Image.fromarray(rgb)

    inputs = processor(images=pil_im, return_tensors="pt")
    inputs = {k: v.to(device) for k, v in inputs.items()}

    with torch.no_grad():
        outputs = model(**inputs)
        pred = outputs.predicted_depth

    h, w = bgr_1080x1920.shape[:2]
    interp = torch.nn.functional.interpolate(
        pred.unsqueeze(1), size=(h, w), mode="bicubic", align_corners=False
    ).squeeze().cpu().numpy()

    d_min, d_max = float(np.percentile(interp, 2)), float(np.percentile(interp, 98))
    norm = np.clip((interp - d_min) / max(1e-5, d_max - d_min), 0.0, 1.0).astype(np.float32)

    # 形态学膨胀前景轮廓 + 大核高斯柔化深度跳变带，彻底消除物体边缘像素拉丝撕裂
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    dilated = cv2.dilate(norm, kernel, iterations=1)
    smooth = cv2.GaussianBlur(dilated, (31, 31), 0)
    return smooth


def render_3d_parallax_clip(
    src_img_path: Path,
    out_mp4: Path,
    duration_sec: float,
    fps: int = 30,
    camera_move: str = "push_in",
    intensity: float = 0.42,
    color_match: str = "jiangnan_cyan_brick",
    sunlight_sweep: bool = True,
) -> None:
    """将单张静态图渲染为真 3D 景深视差动态 MP4"""
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    W, H = 1080, 1920
    total_frames = max(15, int(math.ceil(duration_sec * fps)))

    base_bgr = fit_and_harmonize_image(src_img_path, W, H, color_match=color_match)
    depth = estimate_smooth_depth(base_bgr)

    # 四周扩展 7% 镜像安全边距，保证视差推拉横移绝不露黑边
    pad_x, pad_y = int(W * 0.07), int(H * 0.07)
    padded_img = cv2.copyMakeBorder(base_bgr, pad_y, pad_y, pad_x, pad_x, cv2.BORDER_REFLECT_101)
    padded_depth = cv2.copyMakeBorder(depth, pad_y, pad_y, pad_x, pad_x, cv2.BORDER_REPLICATE)
    pH, pW = padded_img.shape[:2]

    grid_x, grid_y = np.meshgrid(
        np.linspace(pad_x, pad_x + W - 1, W, dtype=np.float32),
        np.linspace(pad_y, pad_y + H - 1, H, dtype=np.float32),
    )
    cx, cy = pad_x + W * 0.5, pad_y + H * 0.5
    depth_crop = padded_depth[pad_y : pad_y + H, pad_x : pad_x + W]

    # 预计算柔和斜阳扫光掩模坐标
    norm_x = np.linspace(0.0, 1.0, W, dtype=np.float32)[None, :]
    norm_y = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    diag_coord = norm_x * 0.72 + norm_y * 0.28

    cmd = [
        "ffmpeg", "-y",
        "-f", "rawvideo",
        "-vcodec", "rawvideo",
        "-pix_fmt", "bgr24",
        "-s", f"{W}x{H}",
        "-r", str(fps),
        "-i", "-",
        "-an",
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "17",
        "-pix_fmt", "yuv420p",
        "-colorspace", "bt709",
        "-color_primaries", "bt709",
        "-color_trc", "bt709",
        str(out_mp4),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    max_shift_px = 38.0 * float(np.clip(intensity, 0.15, 0.65)) / 0.42

    try:
        for f_idx in range(total_frames):
            prog = f_idx / max(1, total_frames - 1)
            # 平滑正弦缓入缓出曲线
            ease = 0.5 - 0.5 * math.cos(math.pi * prog)

            if camera_move == "push_in":
                base_zoom = 1.0 + 0.065 * ease
                depth_zoom = 1.0 + (0.055 * intensity / 0.42) * ease * depth_crop
                total_zoom = base_zoom * depth_zoom
                map_x = cx + (grid_x - cx) / total_zoom
                map_y = cy + (grid_y - cy) / total_zoom - (max_shift_px * 0.25 * (ease - 0.5) * depth_crop)
            elif camera_move == "pull_out":
                rev = 1.0 - ease
                base_zoom = 1.0 + 0.065 * rev
                depth_zoom = 1.0 + (0.055 * intensity / 0.42) * rev * depth_crop
                total_zoom = base_zoom * depth_zoom
                map_x = cx + (grid_x - cx) / total_zoom
                map_y = cy + (grid_y - cy) / total_zoom
            elif camera_move in ("pan_right", "pan_left"):
                sign = 1.0 if camera_move == "pan_right" else -1.0
                shift = sign * (ease - 0.5) * max_shift_px * (0.35 + 1.35 * depth_crop)
                zoom = 1.04 + 0.02 * ease
                map_x = cx + (grid_x - cx) / zoom + shift
                map_y = cy + (grid_y - cy) / zoom
            else:  # tilt_up
                shift_y = -(ease - 0.5) * max_shift_px * (0.4 + 1.25 * depth_crop)
                zoom = 1.045 + 0.025 * ease
                map_x = cx + (grid_x - cx) / zoom
                map_y = cy + (grid_y - cy) / zoom + shift_y

            map_x = np.clip(map_x, 0, pW - 1)
            map_y = np.clip(map_y, 0, pH - 1)
            warped = cv2.remap(padded_img, map_x, map_y, interpolation=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)

            if sunlight_sweep:
                beam_center = 0.22 + 0.56 * ease
                beam = np.exp(-((diag_coord - beam_center) ** 2) / 0.055)
                gain = (1.0 + 0.065 * beam)[:, :, None]
                warped = np.clip(warped.astype(np.float32) * gain, 0, 255).astype(np.uint8)

            proc.stdin.write(warped.tobytes())
    finally:
        if proc.stdin:
            proc.stdin.close()
        proc.wait()
        if proc.returncode != 0:
            raise RuntimeError(f"FFmpeg 3D 视差编码失败 (code={proc.returncode})")
