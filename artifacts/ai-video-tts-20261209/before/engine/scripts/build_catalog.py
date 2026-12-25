#!/usr/bin/env python3
"""
全量只读智能素材库构建器（build_catalog.py）
整合：
1. ffprobe 流信息与 <2.0s 超短废片自动拦截；
2. 4K HDR -> 标准 BT.709 多采样点关键帧提取（长片 4 帧、中短片 3 帧）；
3. OpenCV 客观指标分析：过曝/欠曝检测、清晰度评估、HSV 彩绘上色识别、LK 光流真实运镜方向计算；
4. 本地 Qwen2.5-VL-3B-Instruct-4bit 语义描述 + 逐帧穿帮排查 -> 自动推算最佳可剪时间窗 clean_window_sec；
5. 支持断点续扫（partial.jsonl）与运行前后源目录 100% 只读校验。
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Tuple

import cv2
import mlx.core as mx
import numpy as np
from mlx_vlm import generate, load
from mlx_vlm.prompt_utils import apply_chat_template
from mlx_vlm.utils import load_config

from extract_keyframes import HDR_TONEMAP_VF, probe_video_readonly

ENGINE_ROOT = Path(os.getenv("VIDEO_ENGINE_ROOT") or Path(__file__).resolve().parent.parent)
DEFAULT_SOURCE = Path(os.getenv("BRICK_SOURCE_READONLY") or "")
CATALOG_DIR = ENGINE_ROOT / "catalog"
KEYFRAME_DIR = CATALOG_DIR / "keyframes_full"
PARTIAL_JSONL = CATALOG_DIR / "brick_catalog_partial.jsonl"
FINAL_CATALOG = CATALOG_DIR / "brick_carving_catalog.json"
LOG_FILE = ENGINE_ROOT / "logs" / "build_catalog.log"

MODEL_ID = "mlx-community/Qwen2.5-VL-3B-Instruct-4bit"
VIDEO_EXTS = {".mov", ".mp4", ".m4v"}

CATEGORY_TO_PRODUCT_TYPE = {
    "漏窗花窗": "镂空花窗/漏窗",
    "山水壁画": "影壁山水主画",
    "花鸟壁画": "花鸟壁画/条屏",
    "人物故事壁画": "人物故事浮雕壁画",
    "龙凤瑞兽": "瑞兽祥云/传统挂件主画",
    "文字牌匾": "文字牌匾/百福字雕",
    "装饰构件": "边框线条/角花挂件构件",
    "青瓦屋面": "仿古青瓦/屋檐滴水构件",
    "琉璃瓦屋面": "琉璃瓦屋面构件",
    "青砖地砖": "仿古青砖/地砖墙砖",
    "综合展厅": "展厅多品类现货陈列",
    "工厂生产": "木架打包/车间实拍",
    "其他素材": "古建砖雕综合展示",
}

VLM_PROMPT_TEMPLATE = """你是古建筑砖雕短视频场记专家。
下面按时间顺序给出同一段视频抽取的 {num_frames} 张关键帧（编号 1 到 {num_frames}）。
已知该素材归档在『{category_dir}』目录（参考品类：{product_hint}），画幅 {orientation}，总时长 {duration_sec} 秒。

请严格根据画面真实可见内容输出合法 JSON（不要编造毫米厚度或尺寸数值，看不清的小字不要猜）：
{{
  "motif_summary": "30字以内具体描述画面中的纹样图案、造型特点（如：圆形福字镂空花窗配八角漏窗、溪山行旅山水楼阁、梅竹松鹤四条屏等）",
  "carving_craft_type": "镂空透雕 | 深立体浮雕 | 中浅纹样浮雕 | 线条边框模具 | 屋瓦砖材造型 | 打包车间场景",
  "shot_scale": "局部微距特写 | 单品主体近景 | 多件陈列中全景",
  "clutter_frames": [列出出现以下任一穿帮瑕疵的帧编号整数(1..{num_frames})：人手/手指/鞋子入镜、夹具/白布遮挡主体、满地碎石杂物占画面大部、强逆光泛白看不清纹理；若全部干净填 []],
  "visual_highlights": "15字以内概括该镜头最出彩的视觉卖点（如：镂空透光几何层次感强）",
  "recommended_role": "从以下单选其一：hollow_window_hero | wall_art_closeup | component_border_match | roof_tile_match | showroom_stock_proof | packing_shipping_proof | low_quality_skip",
  "vlm_quality_score": 1到10的整数（有杂物/车间背景不超过7，穿帮多不超过5，构图干净纹理锐利给8-9）
}}"""


def log_msg(fp, msg: str) -> None:
    ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = f"[{ts}] {msg}"
    print(line, flush=True)
    fp.write(line + "\n")
    fp.flush()


def snapshot_dir(root: Path) -> Dict[str, Tuple[int, float]]:
    snap: Dict[str, Tuple[int, float]] = {}
    for dp, _, fns in os.walk(root):
        for fn in fns:
            if fn.startswith("."):
                continue
            p = os.path.join(dp, fn)
            st = os.stat(p)
            snap[p] = (st.st_size, st.st_mtime)
    return snap


def extract_multi_keyframes(
    video_path: Path, out_dir: Path, is_hdr: bool, duration_sec: float, max_side: int = 720
) -> Tuple[List[str], List[float]]:
    out_dir.mkdir(parents=True, exist_ok=True)
    h = hashlib.md5(str(video_path).encode("utf-8")).hexdigest()[:8]
    stem = f"{video_path.parent.name}_{video_path.stem}_{h}"

    if duration_sec >= 9.0:
        ratios = [0.12, 0.38, 0.64, 0.88]
    else:
        ratios = [0.15, 0.50, 0.85]

    scale_expr = f"scale='min({max_side},iw)':'min({max_side},ih)':force_original_aspect_ratio=decrease"
    vf = f"{HDR_TONEMAP_VF},{scale_expr}" if is_hdr else f"{scale_expr},format=yuvj420p"

    paths: List[str] = []
    timestamps: List[float] = []
    for i, r in enumerate(ratios):
        ts = round(max(0.08, min(duration_sec - 0.08, duration_sec * r)), 2)
        jpg = out_dir / f"{stem}_k{i+1}_{ts:.2f}s.jpg"
        if not jpg.exists():
            cmd = [
                "ffmpeg", "-y", "-ss", f"{ts:.3f}", "-i", str(video_path),
                "-frames:v", "1", "-vf", vf, "-q:v", "3", str(jpg),
            ]
            subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        paths.append(str(jpg))
        timestamps.append(ts)
    return paths, timestamps


def analyze_opencv_metrics(frame_paths: List[str]) -> Dict[str, Any]:
    """纯本地 OpenCV 客观测量：逐帧曝光、清晰度、HSV彩绘饱和度、相邻帧光流运镜"""
    per_frame: List[Dict[str, Any]] = []
    grays: List[np.ndarray] = []
    colored_ratios: List[float] = []

    for idx, fp in enumerate(frame_paths, start=1):
        bgr = cv2.imread(fp)
        if bgr is None:
            continue
        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
        grays.append(gray)

        over_exp = float(np.mean(gray > 236))
        under_exp = float(np.mean(gray < 20))
        sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())

        # 检测明显非青砖灰的彩色区域（排除暗部噪点与高光白，取 S>58 且 45<V<235）
        h_ch, s_ch, v_ch = cv2.split(hsv)
        # 还要排除地面枯草偏浅黄边缘：聚焦中心 70% 主体区域
        hh, ww = s_ch.shape
        cy0, cy1 = int(hh * 0.15), int(hh * 0.85)
        cx0, cx1 = int(ww * 0.15), int(ww * 0.85)
        center_colored = (s_ch[cy0:cy1, cx0:cx1] > 68) & (v_ch[cy0:cy1, cx0:cx1] > 50) & (v_ch[cy0:cy1, cx0:cx1] < 235)
        c_ratio = float(np.mean(center_colored))
        colored_ratios.append(c_ratio)

        per_frame.append({
            "frame_no": idx,
            "overexposed_ratio": round(over_exp, 3),
            "underexposed_ratio": round(under_exp, 3),
            "sharpness": round(sharpness, 1),
            "is_exposure_bad": over_exp > 0.22 or under_exp > 0.55,
            "is_blurry": sharpness < 45.0,
        })

    # 计算稀疏光流判断相机运动
    camera_motion = "基本固定"
    if len(grays) >= 2:
        dxs, dys, scales = [], [], []
        for g0, g1 in zip(grays[:-1], grays[1:]):
            pts0 = cv2.goodFeaturesToTrack(g0, maxCorners=120, qualityLevel=0.02, minDistance=12)
            if pts0 is not None and len(pts0) >= 12:
                pts1, st, _ = cv2.calcOpticalFlowPyrLK(g0, g1, pts0, None)
                if pts1 is not None and st is not None:
                    good0 = pts0[st.flatten() == 1].reshape(-1, 2)
                    good1 = pts1[st.flatten() == 1].reshape(-1, 2)
                    if len(good0) >= 8:
                        flow = good1 - good0
                        h, w = g0.shape
                        dxs.append(float(np.median(flow[:, 0])) / w)
                        dys.append(float(np.median(flow[:, 1])) / h)
                        c = np.array([w / 2.0, h / 2.0])
                        d0 = np.linalg.norm(good0 - c, axis=1) + 1e-5
                        d1 = np.linalg.norm(good1 - c, axis=1) + 1e-5
                        scales.append(float(np.median(d1 / d0)))

        if dxs:
            mean_dx = float(np.mean(dxs))
            mean_dy = float(np.mean(dys))
            mean_sc = float(np.mean(scales))
            # 像素向中心外扩散(scale>1.06)代表推进；向中心收缩(<0.94)代表拉远
            # 像素整体向左移(dx<-0.04)代表镜头向右横摇；反之向左横摇
            if abs(mean_dx) > abs(mean_dy) and abs(mean_dx) > 0.045:
                camera_motion = "向右横摇" if mean_dx < 0 else "向左横摇"
            elif abs(mean_dy) >= abs(mean_dx) and abs(mean_dy) > 0.045:
                camera_motion = "向下摇移" if mean_dy < 0 else "向上仰摇"
            elif mean_sc > 1.065:
                camera_motion = "缓慢推进"
            elif mean_sc < 0.935:
                camera_motion = "由近拉远"

    max_color_ratio = max(colored_ratios) if colored_ratios else 0.0
    is_painted_candidate = max_color_ratio > 0.085

    return {
        "per_frame": per_frame,
        "camera_motion": camera_motion,
        "center_color_ratio": round(max_color_ratio, 3),
        "has_painted_color_cue": is_painted_candidate,
    }


def compute_clean_window(
    duration_sec: float,
    timestamps: List[float],
    cv_per_frame: List[Dict[str, Any]],
    vlm_clutter_frames: List[int],
) -> Tuple[List[float], List[int]]:
    """根据每帧的 OpenCV 曝光/清晰度 + VLM 穿帮帧列表，推算最长连续干净时间窗 [start, end]"""
    bad_set = set(int(x) for x in vlm_clutter_frames if isinstance(x, (int, float)))
    for pf in cv_per_frame:
        if pf.get("is_exposure_bad") or pf.get("is_blurry"):
            bad_set.add(pf["frame_no"])

    n = len(timestamps)
    # 将视频按采样点中点划分为 n 个区间
    segments: List[Tuple[float, float, bool]] = []
    for i in range(n):
        seg_start = 0.2 if i == 0 else round((timestamps[i - 1] + timestamps[i]) / 2.0, 2)
        seg_end = round(max(0.3, duration_sec - 0.15), 2) if i == n - 1 else round((timestamps[i] + timestamps[i + 1]) / 2.0, 2)
        is_clean = (i + 1) not in bad_set
        segments.append((seg_start, seg_end, is_clean))

    # 寻找最长连续 clean 区间
    best_s, best_e = 0.0, 0.0
    cur_s, cur_e = None, None
    for s, e, clean in segments:
        if clean:
            if cur_s is None:
                cur_s, cur_e = s, e
            else:
                cur_e = e
            if (cur_e - cur_s) > (best_e - best_s):
                best_s, best_e = cur_s, cur_e
        else:
            cur_s, cur_e = None, None

    if best_e - best_s < 1.2:
        # 若所有采样帧都有小瑕疵，退回曝光最好的一帧附近区间，供人工裁切兜底
        best_idx = 0
        if cv_per_frame:
            best_idx = min(
                range(len(cv_per_frame)),
                key=lambda k: cv_per_frame[k]["overexposed_ratio"] * 2.0 - cv_per_frame[k]["sharpness"] * 0.001,
            )
        s, e, _ = segments[best_idx]
        best_s, best_e = s, e

    return [round(best_s, 2), round(best_e, 2)], sorted(bad_set)


def parse_json_safely(raw: str) -> Dict[str, Any]:
    m = re.search(r"\{[\s\S]*\}", raw.strip())
    if m:
        return json.loads(m.group(0))
    return json.loads(raw.strip())


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=str, default=str(DEFAULT_SOURCE))
    parser.add_argument("--reset", action="store_true", help="忽略断点重头扫描")
    args = parser.parse_args()

    src_root = Path(args.source)
    CATALOG_DIR.mkdir(parents=True, exist_ok=True)
    KEYFRAME_DIR.mkdir(parents=True, exist_ok=True)
    LOG_FILE.parent.mkdir(parents=True, exist_ok=True)

    if args.reset and PARTIAL_JSONL.exists():
        PARTIAL_JSONL.unlink()

    completed_map: Dict[str, Dict[str, Any]] = {}
    if PARTIAL_JSONL.exists():
        with open(PARTIAL_JSONL, "r", encoding="utf-8") as f:
            for line in f:
                if line.strip():
                    obj = json.loads(line)
                    completed_map[obj["rel_path"]] = obj

    log_fp = open(LOG_FILE, "a", encoding="utf-8")
    snap_before = snapshot_dir(src_root)

    all_videos: List[Path] = []
    for dp, _, fns in os.walk(src_root):
        for fn in sorted(fns):
            if not fn.startswith(".") and Path(fn).suffix.lower() in VIDEO_EXTS:
                all_videos.append(Path(dp) / fn)
    all_videos.sort(key=lambda p: str(p.relative_to(src_root)))

    log_msg(log_fp, f"=== 全量智能素材库构建启动：共发现 {len(all_videos)} 条视频，已完成断点 {len(completed_map)} 条 ===")

    model = None
    processor = None
    config = None

    t_start = time.perf_counter()
    out_fp = open(PARTIAL_JSONL, "a", encoding="utf-8")

    for idx, vpath in enumerate(all_videos, start=1):
        rel_path = str(vpath.relative_to(src_root))
        if rel_path in completed_map:
            continue

        meta = probe_video_readonly(vpath)
        cat_dir = meta["category_dir"]
        product_type = CATEGORY_TO_PRODUCT_TYPE.get(cat_dir, "古建砖雕构件")
        asset_id = f"brick_{idx:03d}_{vpath.stem.lower()}"

        # < 2.0s 超短废片直接拦截归档，不跑 VLM
        if not meta["usable_by_duration"]:
            record = {
                "asset_id": asset_id,
                "rel_path": rel_path,
                "read_only_path": str(vpath),
                "category_dir": cat_dir,
                "product_type": product_type,
                "metadata": meta,
                "usable": False,
                "reject_reason": f"时长过短 ({meta['duration_sec']}s < 2.0s)",
                "clean_window_sec": [0.0, 0.0],
                "clean_duration_sec": 0.0,
                "quality_score": 1,
                "tags": {
                    "motif_summary": "超短误触废片（自动剔除）",
                    "carving_craft_type": "无效片段",
                    "color_finish": "未知",
                    "shot_scale": "未知",
                    "camera_motion": "未知",
                    "recommended_role": "low_quality_skip",
                },
            }
            out_fp.write(json.dumps(record, ensure_ascii=False) + "\n")
            out_fp.flush()
            completed_map[rel_path] = record
            log_msg(log_fp, f"[{idx}/{len(all_videos)}] 跳过超短废片: {rel_path} ({meta['duration_sec']}s)")
            continue

        if model is None:
            t_m0 = time.perf_counter()
            log_msg(log_fp, f"正在热加载视觉模型 {MODEL_ID} ...")
            model, processor = load(MODEL_ID)
            config = load_config(MODEL_ID)
            log_msg(log_fp, f"模型加载完成 ({round(time.perf_counter() - t_m0, 2)}s)")

        t0 = time.perf_counter()
        frame_paths, timestamps = extract_multi_keyframes(
            vpath, KEYFRAME_DIR, meta["is_hdr"], meta["duration_sec"], max_side=720
        )
        cv_info = analyze_opencv_metrics(frame_paths)

        prompt_text = VLM_PROMPT_TEMPLATE.format(
            num_frames=len(frame_paths),
            category_dir=cat_dir,
            product_hint=product_type,
            orientation=meta["orientation"],
            duration_sec=meta["duration_sec"],
        )
        formatted = apply_chat_template(processor, config, prompt_text, num_images=len(frame_paths))
        gen_res = generate(
            model, processor, formatted, frame_paths, max_tokens=360, temperature=0.1, verbose=False
        )
        raw_txt = gen_res.text if hasattr(gen_res, "text") else str(gen_res)

        try:
            vlm_obj = parse_json_safely(raw_txt)
        except Exception:
            vlm_obj = {
                "motif_summary": f"{product_type}实拍展示",
                "carving_craft_type": "深立体浮雕",
                "shot_scale": "单品主体近景",
                "clutter_frames": [],
                "visual_highlights": product_type,
                "recommended_role": "wall_art_closeup",
                "vlm_quality_score": 7,
            }

        clutter_frames = vlm_obj.get("clutter_frames") or []
        if not isinstance(clutter_frames, list):
            clutter_frames = []

        clean_win, bad_frames = compute_clean_window(
            meta["duration_sec"], timestamps, cv_info["per_frame"], clutter_frames
        )
        clean_dur = round(max(0.0, clean_win[1] - clean_win[0]), 2)

        # 融合 OpenCV 色彩线索修正彩绘标签（排除工厂车间塑料桶干扰）
        if cat_dir != "工厂生产" and cv_info["has_painted_color_cue"]:
            color_finish = "局部彩绘/上色款"
        elif cat_dir == "琉璃瓦屋面":
            color_finish = "琉璃釉色"
        else:
            color_finish = "青灰本色"

        base_score = int(vlm_obj.get("vlm_quality_score") or 7)
        penalty = len(bad_frames)
        if cat_dir == "工厂生产":
            base_score = min(base_score, 6)
        final_score = max(2, min(10, base_score - (1 if penalty >= 2 else 0)))
        usable = clean_dur >= 1.8 and final_score >= 5 and vlm_obj.get("recommended_role") != "low_quality_skip"

        record = {
            "asset_id": asset_id,
            "rel_path": rel_path,
            "read_only_path": str(vpath),
            "category_dir": cat_dir,
            "product_type": product_type,
            "metadata": meta,
            "usable": usable,
            "clean_window_sec": clean_win,
            "clean_duration_sec": clean_dur,
            "bad_sample_frames": bad_frames,
            "quality_score": final_score,
            "keyframes": frame_paths,
            "sample_timestamps": timestamps,
            "opencv": {
                "camera_motion": cv_info["camera_motion"],
                "center_color_ratio": cv_info["center_color_ratio"],
            },
            "tags": {
                "motif_summary": vlm_obj.get("motif_summary", ""),
                "carving_craft_type": vlm_obj.get("carving_craft_type", ""),
                "color_finish": color_finish,
                "shot_scale": vlm_obj.get("shot_scale", "单品主体近景"),
                "camera_motion": cv_info["camera_motion"],
                "visual_highlights": vlm_obj.get("visual_highlights", ""),
                "recommended_role": vlm_obj.get("recommended_role", "wall_art_closeup"),
            },
        }

        out_fp.write(json.dumps(record, ensure_ascii=False) + "\n")
        out_fp.flush()
        completed_map[rel_path] = record

        cost_s = round(time.perf_counter() - t0, 2)
        log_msg(
            log_fp,
            f"[{idx}/{len(all_videos)}] {rel_path} ({cost_s}s) -> "
            f"clean={clean_win} ({clean_dur}s) | motion={cv_info['camera_motion']} | "
            f"color={color_finish} | score={final_score} | {record['tags']['motif_summary'][:24]}",
        )

    out_fp.close()
    snap_after = snapshot_dir(src_root)
    readonly_ok = snap_before == snap_after

    ordered_items = [
        completed_map[str(p.relative_to(src_root))]
        for p in all_videos
        if str(p.relative_to(src_root)) in completed_map
    ]
    usable_count = sum(1 for x in ordered_items if x["usable"])

    final_doc = {
        "schema_version": "1.0",
        "generated_at": datetime.now().isoformat(),
        "source_root": str(src_root),
        "readonly_verified": readonly_ok,
        "total_assets": len(ordered_items),
        "usable_assets": usable_count,
        "rejected_assets": len(ordered_items) - usable_count,
        "assets": ordered_items,
    }
    with open(FINAL_CATALOG, "w", encoding="utf-8") as f:
        json.dump(final_doc, f, ensure_ascii=False, indent=2)

    elapsed_all = round(time.perf_counter() - t_start, 1)
    log_msg(
        log_fp,
        f"=== 全量建库完成！总计 {len(ordered_items)} 条（可用 {usable_count} 条），"
        f"耗时 {elapsed_all}s，只读零改动校验={readonly_ok}，已输出 {FINAL_CATALOG} ===",
    )
    log_fp.close()
    if not readonly_ok:
        sys.exit(2)


if __name__ == "__main__":
    main()
