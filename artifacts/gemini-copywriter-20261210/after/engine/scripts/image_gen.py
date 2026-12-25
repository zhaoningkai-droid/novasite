#!/usr/bin/env python3
"""
AI 补充图片英文提示词转译与独立生图工具（image_gen.py v2）
核心修复：
- 移除旧版固定“镂空花窗”偏见，精准忠实于任意分镜的真实场景描述（影壁墙、门楼、庭院、展厅、工业场景等）；
- 支持融合参考图视觉描述提示，严格屏蔽汉字乱码、牌匾伪文字与水印。
"""

from __future__ import annotations

import argparse
import json
import os
import time
import urllib.request
from pathlib import Path
from typing import Any, Dict, List

from dotenv import load_dotenv
from gradio_client import Client
from PIL import Image

ENGINE_ROOT = Path(os.getenv("VIDEO_ENGINE_ROOT") or Path(__file__).resolve().parent.parent)
WORKSPACES_DIR = ENGINE_ROOT / "workspaces"
load_dotenv(ENGINE_ROOT / ".env")


def _fallback_en_scene_prompt(cn_prompt: str) -> str:
    """当翻译接口偶发不可用时，基于关键词组装纯英文写实摄影描述，严禁把中文原串直接喂给 FLUX.1"""
    subjects = []
    if any(k in cn_prompt for k in ["影壁", "照壁"]):
        subjects.append("a traditional Chinese carved dark grey clay-brick relief screen wall (Yingbi) centered in a serene courtyard")
    if any(k in cn_prompt for k in ["门楼", "大门", "门头"]):
        subjects.append("a traditional Chinese courtyard entrance gatehouse with carved dark grey clay-brick ornaments and grey roof tiles")
    if any(k in cn_prompt for k in ["花窗", "漏窗", "镂空"]):
        subjects.append("matte dark grey clay-brick hollow geometric lattice windows embedded in a whitewashed plaster wall with green bamboo behind")
    if not subjects:
        subjects.append("a traditional new-Chinese courtyard whitewashed wall with exquisite dark grey clay-brick architectural relief carvings, grey tile eaves, and bluestone pavement")
    return (
        "Photorealistic 9:16 vertical architectural photography of "
        + ", ".join(subjects)
        + ", soft natural daylight, subtle foliage shadows, 35mm DSLR lens, ultra detailed real stone and brick texture, "
        "strictly no text, no Chinese characters, no signage, no watermark, no people."
    )


def translate_to_flux_prompt(cn_prompt: str, purpose: str = "", reference_note: str = "", tenant_id: str | int | None = None) -> str:
    """用本公司 Gemini 4 Hydrogen 将中文场景描述精准编译为纯英文高写实、零汉字伪影的摄影提示词"""
    import re as _re

    # The director already writes English prompts; preserve them without another model call.
    if len(cn_prompt.strip()) >= 35 and not _re.search(r"[\u4e00-\u9fa5]", cn_prompt):
        return cn_prompt.strip()
    from providers.gemini_director import MODEL, tenant_key
    api_key = tenant_key(tenant_id) if tenant_id is not None else ''
    if not api_key:
        return _fallback_en_scene_prompt(cn_prompt)

    is_plain_before = "对比前" in purpose or "改造前" in purpose or "单调" in cn_prompt or "空无一物" in cn_prompt
    if is_plain_before:
        sys_msg = (
            "Translate the Chinese scene description into a concise, photorealistic 9:16 vertical photography ENGLISH-ONLY prompt for FLUX.1. "
            "This is a BEFORE-renovation plain scene: keep the wall/space unadorned, empty, and monotonous exactly as described. "
            "Output ONLY English words (no Chinese characters). Strictly NO text, NO plaques, NO signage, NO watermarks, NO people."
        )
    else:
        sys_msg = (
            "Translate the Chinese scene description faithfully into a concise, photorealistic 9:16 vertical photography ENGLISH-ONLY prompt for FLUX.1. "
            "Preserve the EXACT subject described in Chinese (e.g., screen wall/mural -> traditional Chinese carved dark grey clay-brick screen wall; "
            "gatehouse -> traditional Chinese brick-carved courtyard gatehouse; lattice window -> grey clay-brick hollow geometric lattice window). "
            "Output ONLY English words (zero Chinese characters). Emphasize natural daylight, authentic brick/plaster textures, 35mm architectural photography. "
            "CRITICAL: Strictly ZERO text, ZERO Chinese characters, ZERO calligraphy plaques, ZERO watermarks, ZERO people."
        )

    user_txt = f"画面用途：{purpose}\n中文场景描述：{cn_prompt}"
    if reference_note:
        user_txt += f"\n参考色调与构图补充：{reference_note}"

    payload = {
        "systemInstruction": {"parts": [{"text": sys_msg}]},
        "contents": [{"role": "user", "parts": [{"text": user_txt}]}],
        "generationConfig": {"maxOutputTokens": 2048, "thinkingConfig": {"thinkingLevel": "LOW"}},
    }
    req = urllib.request.Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        candidate = (data.get("candidates") or [{}])[0]
        if candidate.get("finishReason") != "STOP":
            return _fallback_en_scene_prompt(cn_prompt)
        en_out = "".join(p.get("text", "") for p in candidate.get("content", {}).get("parts", []) if not p.get("thought")).strip()
        # 校验必须为有效纯英文（不含中文字符且长度足够），否则走领域纯英文兜底防止 FLUX 乱生成
        if len(en_out) >= 35 and not _re.search(r"[\u4e00-\u9fa5]", en_out):
            return en_out
    except Exception:
        pass
    return _fallback_en_scene_prompt(cn_prompt)


def generate_pending_images(job_id: str, force: bool = False, tenant_id: str | int | None = None) -> None:
    from engine_config import get_job_workspace_dir
    job_dir = get_job_workspace_dir(job_id, tenant_id)
    pending_path = job_dir / "pending_ai_images.json"
    supp_dir = job_dir / "supplements"
    supp_dir.mkdir(parents=True, exist_ok=True)
    if not pending_path.exists():
        return
    items: List[Dict[str, Any]] = json.loads(pending_path.read_text(encoding="utf-8"))
    todo = [it for it in items if force or not (supp_dir / it["fileName"]).exists()]
    if not todo:
        return

    hf_token = (os.getenv("HF_TOKEN") or "").strip() or None
    client = Client("black-forest-labs/FLUX.1-schnell", token=hf_token, verbose=False)
    base_seed = 20261208
    for idx, item in enumerate(todo):
        out_file = supp_dir / item["fileName"]
        en_prompt = translate_to_flux_prompt(item["prompt"], item.get("purpose", ""), tenant_id=tenant_id)
        item["flux_en_prompt"] = en_prompt
        seed = base_seed if item["shotId"] == "shot_01" else base_seed + idx * 17
        for attempt in range(3):
            try:
                res_img, _ = client.predict(
                    prompt=en_prompt,
                    seed=seed,
                    randomize_seed=False,
                    width=864,
                    height=1536,
                    num_inference_steps=4,
                    api_name="/infer",
                )
                tmp_path = res_img["path"] if isinstance(res_img, dict) else str(res_img)
                with Image.open(tmp_path) as im:
                    im.convert("RGB").save(out_file, format="PNG")
                break
            except Exception:
                if attempt == 2:
                    raise
                time.sleep(2.5 * (attempt + 1))

    pending_path.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--job", required=True)
    p.add_argument("--force", action="store_true")
    p.add_argument("--tenant-id", required=True)
    args = p.parse_args()
    generate_pending_images(args.job, force=args.force)


if __name__ == "__main__":
    main()
