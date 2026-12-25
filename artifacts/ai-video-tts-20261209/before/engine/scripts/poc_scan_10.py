#!/usr/bin/env python3
"""
第一阶段 Step 1 & Step 2 PoC：本地 Qwen2.5-VL-3B-Instruct-4bit 视觉识别实测脚本
严格约束：
1. 原始素材目录 /Users/yunduo/Video production/砖雕视频 100% 只读，运行前后校验 mtime 与文件数。
2. 全程本地 Apple Silicon Metal (MLX) 推理，零付费 API 调用。
3. 真实记录模型加载耗时、抽帧耗时、单条推理耗时、吞吐速度与峰值内存。
"""

from __future__ import annotations

import argparse
import json
import os
import re
import resource
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List

import mlx.core as mx
from mlx_vlm import generate, load
from mlx_vlm.prompt_utils import apply_chat_template
from mlx_vlm.utils import load_config

from extract_keyframes import extract_keyframes_readonly, probe_video_readonly

SOURCE_ROOT = Path(os.getenv("BRICK_SOURCE_READONLY") or "")
ENGINE_ROOT = Path(os.getenv("VIDEO_ENGINE_ROOT") or Path(__file__).resolve().parent.parent)
OUT_DIR = ENGINE_ROOT / "catalog" / "poc10"
KEYFRAME_DIR = OUT_DIR / "keyframes"
LOG_PATH = ENGINE_ROOT / "logs" / "poc10_run.log"

MODEL_ID = "mlx-community/Qwen2.5-VL-3B-Instruct-4bit"

# 10 条跨品类、跨画幅（含竖屏与横屏）、跨场景（特写/镂空/屋瓦/展厅/打包车间）的代表性样本
POC_10_REL_PATHS: List[str] = [
    "山水壁画/IMG_7161.MOV",
    "龙凤瑞兽/IMG_7157.MOV",
    "文字牌匾/IMG_7151.MOV",
    "花鸟壁画/IMG_7174.MOV",
    "花鸟壁画/IMG_7476.MOV",   # 横屏 + 彩绘样本
    "漏窗花窗/IMG_7219.MOV",
    "装饰构件/IMG_7230.MOV",
    "青瓦屋面/IMG_7507.MOV",
    "综合展厅/IMG_7336.MOV",
    "工厂生产/IMG_7346.MOV",   # 车间打包样本，检验能否区分杂乱背景/打包场景
]

SYSTEM_INSTRUCTION = """你是一位专业的古建筑砖雕短视频视觉场记员。
你将看到同一段实拍视频按时间顺序抽取的首、中、尾 3 张关键帧，以及该视频所在子目录分类名。
请完全基于画面真实可见内容输出严格合法的 JSON 对象（不要输出 Markdown 代码块以外的多余解释），严禁编造具体毫米厚度、尺寸数值或未出现的工艺参数。

JSON 字段规范如下：
{
  "subject_type": "影壁主画 | 瑞兽浮雕 | 文字牌匾 | 花鸟壁画 | 镂空花窗 | 边框角花构件 | 青瓦屋檐 | 展厅多件陈列 | 木架打包车间 | 其他",
  "motif_description": "用25字以内客观描述画面中的砖雕纹样题材与构图（看不清的具体小字不要猜）",
  "relief_visual_feel": "多层立体高浮雕感 | 清晰浅中浮雕 | 镂空透雕 | 瓦件弧面造型 | 非雕花展示",
  "color_finish": "青灰本色 | 彩绘描金上色 | 青灰配木架包装 | 其他",
  "shot_scale": "局部微距特写 | 单品近景展示 | 多件中全景陈列",
  "camera_motion": "对比首中尾三帧判断：推进 | 拉远 | 左右横移 | 上下摇移 | 基本固定",
  "background_cleanliness": "干净纯粹 | 展厅背景可接受 | 车间仓库较杂乱",
  "recommended_edit_role": "适合在『庭院砖雕纹样层次与搭配』视频中做什么镜头（如：纹样层次特写举证 / 主画气势展示 / 边框花窗搭配镜头 / 彩绘风格对比 / 发货保障尾镜 / 不宜做主视觉）",
  "usability_score": 1到10的整数评分,
  "editor_note": "给剪辑师的一句简短提示（如光线、角度亮点或构图注意点）"
}"""


class TeeLogger:
    def __init__(self, log_file: Path):
        log_file.parent.mkdir(parents=True, exist_ok=True)
        self.fp = open(log_file, "a", encoding="utf-8")

    def log(self, msg: str) -> None:
        ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        line = f"[{ts}] {msg}"
        print(line, flush=True)
        self.fp.write(line + "\n")
        self.fp.flush()

    def close(self) -> None:
        self.fp.close()


def snapshot_readonly_dir(root: Path) -> Dict[str, float]:
    snap: Dict[str, float] = {}
    for dp, _, fns in os.walk(root):
        for fn in fns:
            if fn.startswith("."):
                continue
            p = os.path.join(dp, fn)
            st = os.stat(p)
            snap[p] = st.st_mtime
    return snap


def extract_json_obj(raw_text: str) -> Dict[str, Any]:
    cleaned = raw_text.strip()
    m = re.search(r"\{[\s\S]*\}", cleaned)
    if m:
        return json.loads(m.group(0))
    return json.loads(cleaned)


def get_rss_mb() -> float:
    # macOS ru_maxrss 单位为字节
    rss_bytes = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return round(rss_bytes / (1024 * 1024), 1)


def get_metal_peak_mb() -> float:
    try:
        return round(mx.get_peak_memory() / (1024 * 1024), 1)
    except AttributeError:
        try:
            return round(mx.metal.get_peak_memory() / (1024 * 1024), 1)
        except Exception:
            return 0.0


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=10, help="测试条数（1 为冒烟验证，10 为完整 PoC）")
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    KEYFRAME_DIR.mkdir(parents=True, exist_ok=True)
    logger = TeeLogger(LOG_PATH)

    logger.log(f"=== 启动本地视觉模型识别实测 (limit={args.limit}, model={MODEL_ID}) ===")
    snap_before = snapshot_readonly_dir(SOURCE_ROOT)
    logger.log(f"只读保护基线已记录：源目录共 {len(snap_before)} 个媒体文件")

    # 额外验证超短废片过滤规则（不送入大模型浪费算力）
    scrap_sample = SOURCE_ROOT / "装饰构件/IMG_7136.MOV"
    if scrap_sample.exists():
        scrap_meta = probe_video_readonly(scrap_sample)
        logger.log(
            f"规则预检验证：{scrap_meta['category_dir']}/{scrap_meta['filename']} "
            f"时长={scrap_meta['duration_sec']}s -> usable_by_duration={scrap_meta['usable_by_duration']} (自动拦截过滤)"
        )

    t_load0 = time.perf_counter()
    logger.log(f"正在加载本地模型 {MODEL_ID} ...")
    model, processor = load(MODEL_ID)
    config = load_config(MODEL_ID)
    load_sec = round(time.perf_counter() - t_load0, 2)
    logger.log(
        f"模型加载完成：耗时 {load_sec}s | 进程峰值 RSS={get_rss_mb()} MB | Metal 显存峰值={get_metal_peak_mb()} MB"
    )

    selected = POC_10_REL_PATHS[: args.limit]
    results: List[Dict[str, Any]] = []
    t_batch0 = time.perf_counter()

    for idx, rel in enumerate(selected, start=1):
        vpath = SOURCE_ROOT / rel
        logger.log(f"[{idx}/{len(selected)}] 开始处理: {rel}")

        meta = probe_video_readonly(vpath)
        kf_info = extract_keyframes_readonly(
            video_path=vpath,
            out_dir=KEYFRAME_DIR,
            is_hdr=meta["is_hdr"],
            duration_sec=meta["duration_sec"],
            max_side=720,
        )
        logger.log(
            f"  ├─ 元数据与关键帧完成: {meta['width']}x{meta['height']} ({meta['orientation']}), "
            f"{meta['duration_sec']}s, HDR={meta['is_hdr']}, 抽帧耗时={kf_info['extract_time_sec']}s"
        )

        user_prompt = (
            f"{SYSTEM_INSTRUCTION}\n\n"
            f"附加目录线索：该视频存放在『{meta['category_dir']}』分类文件夹下，"
            f"画幅为 {meta['orientation']} ({meta['width']}x{meta['height']})，总时长 {meta['duration_sec']} 秒。"
            f"请结合这 3 张按时间顺序抽取的关键帧给出准确 JSON 分析。"
        )
        formatted_prompt = apply_chat_template(
            processor, config, user_prompt, num_images=len(kf_info["frame_paths"])
        )

        t_inf0 = time.perf_counter()
        gen_res = generate(
            model,
            processor,
            formatted_prompt,
            kf_info["frame_paths"],
            max_tokens=420,
            temperature=0.1,
            verbose=False,
        )
        inf_sec = round(time.perf_counter() - t_inf0, 2)
        raw_text = gen_res.text if hasattr(gen_res, "text") else str(gen_res)
        gen_tps = round(getattr(gen_res, "generation_tps", 0.0), 1)

        try:
            parsed_tags = extract_json_obj(raw_text)
            parse_ok = True
        except Exception as e:
            parsed_tags = {"raw_output": raw_text, "parse_error": str(e)}
            parse_ok = False

        logger.log(
            f"  └─ VLM 推理完成: 耗时={inf_sec}s, 生成速率={gen_tps} tok/s, JSON解析={parse_ok}, "
            f"识别主体={parsed_tags.get('subject_type', 'N/A')} | 纹样={parsed_tags.get('motif_description', 'N/A')} | "
            f"评分={parsed_tags.get('usability_score', 'N/A')}"
        )

        results.append(
            {
                "index": idx,
                "rel_path": rel,
                "metadata": meta,
                "keyframes": kf_info,
                "inference_sec": inf_sec,
                "generation_tps": gen_tps,
                "parse_ok": parse_ok,
                "ai_tags": parsed_tags,
            }
        )

    total_batch_sec = round(time.perf_counter() - t_batch0, 2)
    snap_after = snapshot_readonly_dir(SOURCE_ROOT)
    readonly_verified = snap_before == snap_after
    logger.log(
        f"=== 批处理结束: 共 {len(results)} 条, 批处理总耗时={total_batch_sec}s "
        f"(均摊 {round(total_batch_sec / max(1, len(results)), 2)}s/条), "
        f"峰值 RSS={get_rss_mb()} MB, Metal 峰值={get_metal_peak_mb()} MB, "
        f"源目录只读零改动校验={readonly_verified} ==="
    )

    summary_payload = {
        "tested_at": datetime.now().isoformat(),
        "model_id": MODEL_ID,
        "hardware": "Apple M1 Pro (16GB Unified Memory)",
        "model_load_sec": load_sec,
        "batch_count": len(results),
        "batch_total_sec": total_batch_sec,
        "avg_sec_per_video": round(total_batch_sec / max(1, len(results)), 2),
        "peak_rss_mb": get_rss_mb(),
        "peak_metal_mb": get_metal_peak_mb(),
        "readonly_integrity_verified": readonly_verified,
        "items": results,
    }

    out_json = OUT_DIR / f"poc_{args.limit}_results.json"
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(summary_payload, f, ensure_ascii=False, indent=2)
    logger.log(f"结果已保存至: {out_json}")
    logger.close()

    if not readonly_verified:
        sys.exit(2)


if __name__ == "__main__":
    main()
