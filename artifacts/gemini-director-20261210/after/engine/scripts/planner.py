#!/usr/bin/env python3
"""
可配置智能编导与素材选片匹配器（planner.py v2）
核心升级：
1. 支持 6 大创作方向 × 5 种文案风格 × 5 种开头钩子 × 动态时长（25s/40s/60s）× 优秀文案参考 × 自定义要求；
2. 彻底移除单一“白墙花窗”固定模板痕迹，按实际主题与企业产品/知识库动态提权匹配真实素材；
3. 严禁机械堆砌营销套话，要求开头抓痛点/认知差、中段给具体可执行标准、结尾按方向自然收束；
4. 实拍优先原则落地：实拍库能支撑的镜头一律用 real_video，仅对确实缺失的整体落地场景按需安排 至少 1 个 AI 场景镜头；若开启纯实拍风格则 0 张 AI 补图；
5. 自动输出每镜语义高亮关键词（highlightKeywords），确保任意行业与选题均有精准字幕高亮。
"""

from __future__ import annotations

import argparse
import json
import os
import re
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import urllib.request

from dotenv import load_dotenv

ENGINE_ROOT = Path(os.getenv("VIDEO_ENGINE_ROOT") or Path(__file__).resolve().parent.parent)
CATALOG_PATH = ENGINE_ROOT / "catalog" / "brick_carving_catalog.json"
WORKSPACES_DIR = ENGINE_ROOT / "workspaces"

load_dotenv(ENGINE_ROOT / ".env")

DIRECTION_GUIDES: Dict[str, str] = {
    "industry_science": (
        "【行业科普方向】：像资深匠人拆解内行门道。用通俗参照讲清材料结构、比例关系或工艺层次，"
        "重点交付硬核选型知识；结尾用简明判断标准收束，不喊促销口号。"
    ),
    "pitfall_guide": (
        "【采购避坑方向】：围绕“买错返工/花冤枉钱”切入，逐一拆穿 2~3 个外行最容易踩的选配大坑（如贪图低价买浅浮雕上墙没立体感、忽视留白和收边比例、没算安装损耗），"
        "每讲一个坑立刻给一句避坑实招；结尾提醒下单前先核对图纸与实物细节，不要套用科普口诀模板。"
    ),
    "product_intro": (
        "【产品介绍方向】：聚焦单品或系列构件的刀工层次、立体镂空度、青灰肌理与适配空间，"
        "讲清装在门头、照壁还是院墙最出彩；结尾自然点明常备现货规格与定制配套。"
    ),
    "factory_strength": (
        "【工厂实力方向】：站在源头生产厂家视角，平实展现多年实体建厂沉淀、展厅全品类现货库存与成套配齐交付能力，"
        "解决工程方与异地业主担心的货不对板、工期拖延痛点；结尾诚挚邀请看样或对接清单。"
    ),
    "case_showcase": (
        "【案例展示方向】：以建筑空间落地效果为主线，展现装前装后的空间气质提升（借景、框景、门庭气场），"
        "若实拍库仅有室内单品特写而缺少户外庭院整体实景，请安排 1 个 `ai_image` 展示户外建筑整体落地效果，再切入真实构件细节。"
    ),
    "lead_generation": (
        "【营销获客方向】：前 3 秒用强痛点或直观成本账抓人，中段快节奏亮出源头现货方案与一站式配齐省心优势，"
        "结尾给出清晰行动指引（如报墙面长宽即可帮配全套方案），突出高转化直接感。"
    ),
}

STYLE_GUIDES: Dict[str, str] = {
    "feed_stream": (
        "【信息流爆款文风】：零寒暄、零企业自嗨，第一句直接抛争议/报价格悬念/戳装修痛点；"
        "全篇采用短句大白话（单句拍点控制在 7-13 字），每 3-5 秒给出一个具体干货锚点（尺寸、部位、费用项或对比反差），"
        "结尾用低门槛互动提问（如选A还是选B）或准备清单收尾，冷启动模式默认不出现企业Logo、电话和硬广口号。"
    ),
    "expert_dry_goods": "【实战内行干货文风】：结论先行，用工地实测观察点、部位选配准绳和实物细节对比说话，句式利落，严禁编造固定百分比八股口诀。",
    "natural_spoken": "【自然口语文风】：像在展厅或工地现场跟老朋友面对面说实在话，多用接地气短句，严禁生硬书面词和播音腔。",
    "documentary": (
        "【信息流爆款文风】：零寒暄、零企业自嗨，第一句直接抛争议/报价格悬念/戳装修痛点；"
        "全篇采用短句大白话（单句拍点控制在 7-13 字），每 3-5 秒给出一个具体干货锚点（尺寸、部位、费用项或对比反差），"
        "结尾用低门槛互动提问（如选A还是选B）或准备清单收尾，冷启动模式默认不出现企业Logo、电话和硬广口号。"
    ),
    "story_narrative": "【现场经历叙述文风】：从业主或工地现场的真实纠结切入，顺着“原本误区 -> 发现关键症结 -> 漂亮落地”的脉络自然推进。",
    "conversion_driven": "【实在获客转化文风】：痛点准、节奏快、利益点直接，帮买家算清预算与配齐省心账，结尾给出清晰低门槛行动指引。",
}

HOOK_GUIDES: Dict[str, str] = {
    "auto": "【AI 按选题智能定钩子】：根据选题内容特征，自动选择反问争议、泼冷水大实话、报价悬念或现场反差作为第一句抓停钩子，严禁套用固定句式。",
    "pain_contrast": "【翻车反差钩子】：第一句直指装完踩坑与理想效果的扎心反差（严禁使用“同样花钱做…”这一老旧套话，换用鲜活口语）。",
    "counter_intuitive": "【反常识大实话钩子】：第一句直接打破外行惯性误区，说出一句内行人才敢讲的实在话。",
    "scene_immersion": "【现场代入钩子】：第一句直接把观众拉进具体空间位置或装修选材现场。",
    "direct_value": "【开门见山钩子】：零寒暄零铺垫，第一秒直接亮出最核心的判断准绳。",
    "cost_pitfall": "【算账避坑钩子】：第一句直接从报价漏项、冤枉钱或返工成本切入，瞬间抓住准买家注意力。",
}


def call_deepseek_json(system_prompt: str, user_prompt: str, temperature: float = 0.35) -> Dict[str, Any]:
    from copywriter import resolve_deepseek_flash_model

    api_key = os.getenv("DEEPSEEK_API_KEY", "").strip()
    base_url = os.getenv("DEEPSEEK_BASE_URL", "https://api.deepseek.com").rstrip("/")
    model = resolve_deepseek_flash_model(os.getenv("DEEPSEEK_MODEL", "deepseek-flash"))
    if not api_key:
        raise RuntimeError("未配置 DEEPSEEK_API_KEY，请在 .env 中设置或使用 --script-json 导入分镜。")

    payload: Dict[str, Any] = {
        "model": model,
        "reasoning_effort": "low",
        "temperature": temperature,
        "max_tokens": 8192,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }
    req = urllib.request.Request(
        f"{base_url}/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        body = json.loads(resp.read().decode("utf-8"))
    content = body["choices"][0]["message"]["content"].strip()
    m = re.search(r"\{[\s\S]*\}", content)
    return json.loads(m.group(0) if m else content)


def select_candidate_pool(catalog: Dict[str, Any], topic: str, max_candidates: int = 45) -> List[Dict[str, Any]]:
    """按主题语义相关性 + 画质评分 + 净片时长动态筛选候选实拍素材（无固定品类偏见）"""
    usable = [a for a in catalog.get("assets", []) if a.get("usable")]
    if not usable:
        return []

    topic_clean = topic.lower()
    # 动态提取所有分类名与主题词重合度
    boost_cats = set()
    keyword_map = {
        "漏窗花窗": ["花窗", "漏窗", "镂空", "透景", "白墙", "框景"],
        "山水壁画": ["影壁", "照壁", "山水", "壁画", "主画", "迎门墙", "玄关"],
        "人物故事壁画": ["人物", "故事", "典故", "文化墙", "祠堂"],
        "花鸟壁画": ["花鸟", "荷花", "梅兰竹菊", "吉祥", "庭院", "挂件"],
        "龙凤瑞兽": ["龙", "凤", "麒麟", "瑞兽", "门楼", "气场", "镇宅"],
        "文字牌匾": ["牌匾", "门头", "题字", "匾额", "家风"],
        "装饰构件": ["边框", "角花", "线条", "收边", "线脚", "构件", "尺寸", "搭配"],
        "青瓦屋面": ["青瓦", "瓦", "屋面", "压顶", "滴水", "檐"],
        "工厂生产": ["工厂", "源头", "车间", "生产", "实力", "工艺"],
        "综合展厅": ["展厅", "现货", "一站式", "款式", "选型", "采购"],
    }
    for cat_name, kws in keyword_map.items():
        if cat_name.lower() in topic_clean or any(k in topic_clean for k in kws):
            boost_cats.add(cat_name)

    def rank_key(item: Dict[str, Any]):
        cat = item.get("category_dir", "")
        motif = (item.get("tags") or {}).get("motif_summary", "")
        ptype = item.get("product_type", "")
        cat_bonus = 3.5 if cat in boost_cats else 0.0
        # 文本直接命中加分
        text_hit = sum(1.2 for tok in re.findall(r"[\u4e00-\u9fa5]{2,4}", topic) if tok in motif or tok in ptype)
        portrait_bonus = 1.0 if (item.get("metadata") or {}).get("orientation") == "portrait" else 0.0
        dur_bonus = min(2.0, float(item.get("clean_duration_sec", 0.0)) / 5.0)
        rel_p = str(item.get("rel_path") or "")
        net_bonus = 1.2 if any(k in rel_p for k in ("net_dy_", "net_bili_", "net_web_", "网络实景", "施工实拍")) else 0.0
        return cat_bonus + min(3.6, text_hit) + float(item.get("quality_score", 5)) + portrait_bonus + dur_bonus + net_bonus

    ranked = sorted(usable, key=rank_key, reverse=True)[:max_candidates]
    compact: List[Dict[str, Any]] = []
    for a in ranked:
        meta = a.get("metadata") or {}
        tags = a.get("tags") or {}
        rel_p = str(a.get("rel_path") or "")
        origin = (
            "collected_network"
            if any(k in rel_p for k in ("net_dy_", "net_bili_", "net_web_", "网络实景", "施工实拍"))
            else "own_real_shot"
        )
        compact.append({
            "asset_id": a["asset_id"],
            "origin": origin,
            "category": a.get("category_dir", ""),
            "product_type": a.get("product_type", ""),
            "orientation": meta.get("orientation", "portrait"),
            "clean_window_sec": a.get("clean_window_sec", [0.0, 4.0]),
            "clean_duration_sec": a.get("clean_duration_sec", 4.0),
            "quality_score": a.get("quality_score", 8),
            "motif_summary": tags.get("motif_summary", ""),
            "craft": tags.get("carving_craft_type", ""),
            "color": tags.get("color_finish", ""),
            "motion": tags.get("camera_motion", ""),
            "highlights": tags.get("visual_highlights", ""),
        })
    return compact


def build_planner_prompts(
    topic: str,
    audience: str,
    company_name: str,
    verified_facts: List[str],
    candidates: List[Dict[str, Any]],
    creative_brief: Optional[Dict[str, Any]] = None,
    style_spec: Optional[Dict[str, Any]] = None,
) -> Tuple[str, str]:
    """根据用户配置的创作方向、文案风格、剪辑风格与知识库依据动态组装高质量编导 Prompt"""
    brief = creative_brief or {}
    style = style_spec or {}

    direction = brief.get("creationDirection") or "industry_science"
    copy_style = brief.get("copyStyle") or "feed_stream"
    hook_type = brief.get("hookType") or "auto"
    duration_mode = brief.get("durationMode") or "auto"
    recommended_by_dir = {
        "industry_science": 40,
        "pitfall_guide": 40,
        "product_intro": 25,
        "factory_strength": 60,
        "case_showcase": 60,
        "lead_generation": 25,
    }
    raw_target = brief.get("targetDurationSec")
    if duration_mode == "auto" and not raw_target:
        target_dur = recommended_by_dir.get(direction, 40)
    else:
        target_dur = int(raw_target or recommended_by_dir.get(direction, 40))
    custom_req = (brief.get("customInstructions") or "").strip()
    ref_copy = (brief.get("referenceCopy") or "").strip()
    real_only = bool(brief.get("realFootageOnly")) or style.get("presetId") == "natural_real_shot"

    if target_dur <= 28:
        shot_count = 4
        total_char_guide = "85~100 个中文字"
        char_range = "21~26字（全片 4 镜总字数控制在 85~100 字，确保最终成片落在 22.5~27.5 秒）"
    elif target_dur >= 52:
        shot_count = 8
        total_char_guide = "210~235 个中文字"
        char_range = "27~32字（每镜 2 个完整短句，全片 8 镜总字数控制在 215~245 字，确保最终成片落在 54~66 秒）"
    else:
        shot_count = 6
        total_char_guide = "140~160 个中文字"
        char_range = "23~28字（全片 6 镜总字数控制在 140~160 字，确保最终成片落在 36~44 秒）"

    is_feed_stream = style.get("presetId") in ("feed_stream", "documentary") or copy_style in ("feed_stream", "documentary")
    if is_feed_stream:
        copy_style = "feed_stream"

    allow_svg = style.get("enableSvgCallouts", True)
    allow_compare = style.get("enableCompareCard", True) and not real_only
    allow_checklist = style.get("enableEndChecklist", True)
    show_brand = False if is_feed_stream and style.get("showBrandBadge") is None else style.get("showBrandBadge", True)

    allowed_overlays = ["none", "feature_badge"]
    if allow_compare:
        allowed_overlays.append("before_after_wipe")
    if allow_svg:
        allowed_overlays.append("svg_callouts")
    if allow_checklist:
        allowed_overlays.append("checklist_card")
    if is_feed_stream:
        allowed_overlays.extend(["vs_clash", "price_ticker", "choice_bar"])

    feed_overlay_guide = (
        "\n   - 【信息流动态视觉包装规则（严禁所有视频套同一套卡片）】：\n"
        "     * 争议/观点型选题：前段用 `vs_clash`（填写 vsLeft/vsRight 双边对撞 + stampText 核心痛点警示章，sfxHint=\"boom_stamp\"），结尾用 `choice_bar`（填写 choiceA/choiceB 低门槛二选一互动条，sfxHint=\"pop_ui\"）；\n"
        "     * 价格/算账型选题：用 `price_ticker`（填写 priceTarget/priceUnit 跳价计价框 + inquiryText 客户询价气泡，sfxHint=\"pop_ui\"）、`svg_callouts`（CAD 宽高标注线，sfxHint=\"shutter\"）、结尾用 `checklist_card`（白底报价明细核对单，sfxHint=\"pop_ui\"）；\n"
        "     * 审美/场景型选题：用克制米白+古铜金 `feature_badge`、`svg_callouts`（部位指引虚线框，sfxHint=\"shutter\"）、以及完整「上下分屏对比」`before_after_wipe`（sfxHint=\"whoosh\"，严禁左右劈开圆形主体）。\n"
        "   - 【信息流快节奏短拍约束】：单句拍点控制在 7-13 字，用逗号自然分拍；冷启动模式绝不出现企业Logo、电话和硬广口号。\n"
        if is_feed_stream
        else ""
    )

    if real_only and len(candidates) > 0:
        ai_image_rule = (
            "3. 【纯实拍模式（0 AI 生图）】：本次任务已开启纯实拍优先，所有分镜的 `sourceKind` 必须全部设为 `\"real_video\"`，"
            "从候选池中挑选最贴切的不同 `asset_id`，禁止生成任何 `ai_image` 或 `before_after_pair`！"
        )
    elif len(candidates) >= 4:
        has_net_assets = any(c.get("origin") == "collected_network" for c in candidates)
        mix_hint = (
            "   - 【三源智能混剪配比（自己实拍 + 网络搜集素材 + AI 补图）】：候选池同时包含 `origin=\"collected_network\"`（已入库的施工安装/装车发货/实景庭院）与 `origin=\"own_real_shot\"`（本厂现货与细节实拍）。讲安装施工、落地效果、装车发货、院落氛围时优先选 `collected_network`（网络素材质量好时可占比 40%~60%）；讲纹样雕刻层次、材质细节、源头展厅现货时选 `own_real_shot`。\n"
            if has_net_assets
            else ""
        )
        ai_image_rule = (
            "3. 【实拍与网络实景优先 · AI 场景克制补缺】：\n"
            + mix_hint
            + "   - 凡是展示具体产品细节、纹样工艺、施工过程、装车发货、展厅现货的分镜，必须使用候选库中的真实 `asset_id`（`sourceKind: \"real_video\"`），严禁重复使用同一个 `asset_id`。\n"
            "   - 仅当选题确实需要展示“建筑整体落地环境远景”（如整面庭院影壁墙落地全景、门楼整体外观）而素材库缺少对应镜头时，才允许安排 **至少 1 个** `ai_image` 场景补缺镜头（仅在确需强烈改造对比且允许 before_after_wipe 时才用 `before_after_pair`）。非纯实拍任务必须至少安排一个 AI 场景效果镜头；缺少匹配实拍时可增加，不得为凑实拍使用不相关画面。\n"
            "   - 严禁把其他主题的元素（例如选题讲影壁墙时，绝不要莫名其妙写镂空花窗！）塞进提示词或角标。AI 生图 `prompt` 必须紧扣本条选题的真实建筑场景，写明 9:16 竖屏写实建筑摄影、自然光影，且严禁出现文字、汉字、牌匾书法、水印。"
        )
    else:
        ai_image_rule = (
            "3. 【实拍与 AI 场景结合】：优先使用候选池中的可用实拍素材，至少安排一个 AI 场景效果镜头，不足的分镜使用 `ai_image` 生成写实 9:16 行业场景图（严禁画面出现任何文字或水印）。"
        )

    brand_rule = (
        f"封面 headlineTop/headlineMain/subTag 必须采用通用行业干货标题，严禁出现企业名『{company_name}』；"
        + (f"正片仅在第1镜角标轻度关联品牌，结尾自然收束。" if show_brand else "全片保持纯内容干货视角，不硬塞品牌名、Logo、电话和硬广口号。")
        + feed_overlay_guide
    )

    approved_copy = brief.get("approvedCopy") if isinstance(brief.get("approvedCopy"), dict) else None
    approved_full_text = ""
    approved_paragraphs: List[str] = []
    if approved_copy:
        raw_paras = approved_copy.get("paragraphs")
        if isinstance(raw_paras, list):
            approved_paragraphs = [str(p).strip() for p in raw_paras if str(p).strip()]
        approved_full_text = str(approved_copy.get("fullText") or "\n".join(approved_paragraphs)).strip()
        if approved_full_text and not approved_paragraphs:
            approved_paragraphs = [ln.strip() for ln in approved_full_text.splitlines() if ln.strip()]
        if len(approved_paragraphs) >= 3:
            shot_count = max(3, min(10, len(approved_paragraphs)))

    approved_copy_rule = ""
    if approved_full_text:
        approved_copy_rule = (
            "\n6. 【最高铁律：严格锁定已定稿口播文案，按所选剪辑风格拆镜与配画面】：\n"
            f"   - 用户/主笔已完成第一阶段文案定稿（原有 {shot_count} 段，可拆镜）。你现在的角色是【分镜与视觉包装导演】！\n"
            "   - **必须原汁原味保留定稿口播的原词、语气和句子顺序**填入各镜 `narrationText`（可以按语义将长段落拆成多个短镜头，镜头数可多于段落数，按顺序拼接口播必须与定稿逐字相同，严禁擅自把用户的大白话改写成书面八股词！）。\n"
            f"   - 根据用户选定的剪辑风格（当前 presetId=`{style.get('presetId') or 'feed_stream'}`），为每一句定稿台词匹配候选池中最契合的 `selectedAssetId`、提取原文 `highlightKeywords`，并配置最出彩的 `overlay` 动态视觉卡片。\n"
        )

    system_prompt = f"""你是资深产业内容总编导与短视频分镜视觉导演。
请围绕【视频选题】、【创作方向】、【剪辑视觉风格】、【企业核实资料】与【实拍素材候选库】，输出高质量 9:16 竖屏短视频分镜与选片执行方案（严格输出 JSON）。

核心创作准则（决定了成片质量，必须严格执行）：
1. 【拒绝机械套话与八股复读】：
   - 严禁使用“同样花钱做XX，有的大气耐看，有的却显小气局促”、“占墙面五到六成”、“先定主画再锁边框”、“记住三看”等陈旧八股句式！
   - 严禁使用“震撼来袭、颠覆认知、行业天花板、匠心巨制、尊享奢华、买不了吃亏、家人们谁懂啊”等廉价营销词！
   - 每一句台词都必须说人话、有具体实物或动作画面感，短拍利落（逗号分拍控制在 6~13 字）。
2. 【短标题铁律】：
   - `shortTitle` 必须是 10~16 字的干货陈述句，**严禁包含问号“？”或感叹号“！”**。
{ai_image_rule}
4. 【真实性红线】：
   - 严禁捏造未在【已核实企业事实】中出现的毫米级参数、耐寒度数、专利数量或工程奖项；
   - {brand_rule}
5. 【时长、分镜数与包装规范】：
   - 本片规划 **约 {shot_count} 个分镜（有定稿时可按画面需要拆镜，最多 16 镜）**，若无外部定稿文案，每镜口播 `narrationText` 控制在 {char_range} 个汉字；若有【已定稿口播文案】，严格以定稿文案为准！
   - 选片匹配时长纪律：根据该镜台词字数估算口播时长（约每秒4.6字），优先选择 `clean_duration_sec` 充足且画面内容与该句台词一致的实拍素材。
   - 每个分镜必须提取 2~3 个出现在该镜 `narrationText` 原文中的核心短词放入 `highlightKeywords`（每词 2~5 个字，严禁截断半个词，用于画面重点高亮）。
   - 允许使用的 `overlay.type` 仅限：{json.dumps(allowed_overlays)}。所有角标、对比签（beforeLabel/afterLabel）、VS对撞词（vsLeft/vsRight/stampText）、计价框（priceTarget/priceUnit/inquiryText）、二选一条（choiceA/choiceB）、SVG指示点（callouts）、片尾总结卡（checklistTitle/checklistItems）必须 100% 紧扣本镜台词！{approved_copy_rule}

创作方向要求：{DIRECTION_GUIDES.get(direction, DIRECTION_GUIDES['industry_science'])}
文案风格要求：{STYLE_GUIDES.get(copy_style, STYLE_GUIDES['feed_stream'])}
开头钩子要求：{HOOK_GUIDES.get(hook_type, HOOK_GUIDES['auto'])}

请严格按以下 JSON 结构输出：
{{
  "shortTitle": "10~16字干货陈述式短标题（无问号无感叹号）",
  "hookTitle": "吸引点击的副标题",
  "publishSummary": "60~100字自然真诚的短视频发布正文（不堆砌浮夸词）",
  "hashtags": ["精准行业词1", "精准场景词2", "目标人群词3", "选配干货词4"],
  "cover": {{
    "headlineTop": "4~8字通用栏目眉标（不含企业名）",
    "headlineMain": "6~9字封面核心大字（直击主题）",
    "subTag": "8~14字干货副标"
  }},
  "shots": [
    {{
      "shotId": "shot_01",
      "order": 1,
      "sourceKind": "real_video | ai_image | before_after_pair",
      "sectionTag": "4~6字本镜章节标",
      "narrationText": "自然有信息量的本镜口播台词",
      "highlightKeywords": ["原文核心词1", "原文核心词2"],
      "selectedAssetId": "若为 real_video 必填候选库 asset_id，否则填 null",
      "preferredDurationSec": 6.0,
      "aiImageSpec": {{
        "role": "architectural_context | courtyard_scene | before_plain_wall",
        "prompt": "紧扣本镜主题的 9:16 写实场景描述（严禁出现任何文字、牌匾汉字或水印）",
        "afterPrompt": "仅当 before_after_pair 时填写改造后同视角场景描述",
        "cameraMove": "push_in | pull_out | pan_right | tilt_up"
      }},
      "overlay": {{
        "type": "none | feature_badge | svg_callouts | checklist_card | before_after_wipe | vs_clash | price_ticker | choice_bar",
        "badgeTitle": "简明要点主标（可选）",
        "badgeSubtitle": "简明补充说明（可选）",
        "beforeLabel": "对比前标签（紧扣本片主题）",
        "afterLabel": "对比后标签（紧扣本片主题）",
        "vsLeft": "仅 vs_clash 填写：左侧观点/误区短词",
        "vsRight": "仅 vs_clash 填写：右侧正解/方案短词",
        "stampText": "仅 vs_clash 可选：痛点警示章短词（如 易返工/显局促）",
        "priceTarget": "仅 price_ticker 填写：参考数字/区间（仅在核实资料范围内或通用拆项，勿编造虚假参数）",
        "priceUnit": "仅 price_ticker 填写：计价单位或费用项说明",
        "inquiryText": "仅 price_ticker 可选：客户询价气泡提问",
        "choiceA": "仅 choice_bar 填写：结尾互动选项A（如 选A：传统深浮雕）",
        "choiceB": "仅 choice_bar 填写：结尾互动选项B（如 选B：简约几何纹）",
        "sfxHint": "boom_stamp | pop_ui | shutter | whoosh | none",
        "callouts": [
          {{"label": "要点短词", "sub": "简短解释", "xPercent": 50, "yPercent": 40, "appearRatio": 0.2}}
        ],
        "checklistTitle": "片尾总结标题",
        "checklistItems": ["可执行要点1", "可执行要点2", "可执行要点3"]
      }},
      "transitionAfter": "fade | slide_left | wipe_left | cut"
    }}
  ]
}}"""

    user_parts = [
        f"【视频选题】：{topic}",
        f"【目标视频时长】：{target_dur} 秒（共 {shot_count} 镜，全片建议口播总字数参考范围：{total_char_guide}；此为参考范围，严禁为了凑字数重复内容，也严禁为了缩短时长生硬截断完整句子）",
        f"【目标受众】：{audience}",
        f"【所属企业】：{company_name}",
        f"【已核实企业事实与产品/知识库依据】：\n{json.dumps(verified_facts, ensure_ascii=False, indent=2)}",
    ]
    if custom_req:
        user_parts.append(f"【用户自定义创作要求（最高优先级遵守）】：\n{custom_req}")
    if ref_copy:
        user_parts.append(
            f"【优秀文案参考（请学习其说话节奏、切入角度与句式呼吸感，严禁照抄原文事实）】：\n{ref_copy}"
        )
    if approved_full_text:
        numbered_lines = (
            "\n".join(f"第{i + 1}镜定稿台词：{ln}" for i, ln in enumerate(approved_paragraphs))
            if approved_paragraphs
            else approved_full_text
        )
        ap_meta = []
        if approved_copy and approved_copy.get("shortTitle"):
            ap_meta.append(f"定稿短标题：{approved_copy['shortTitle']}")
        if approved_copy and approved_copy.get("angleLabel"):
            ap_meta.append(f"切入视角：{approved_copy['angleLabel']}")
        if approved_copy and isinstance(approved_copy.get("cover"), dict):
            ap_meta.append(f"建议封面：{json.dumps(approved_copy['cover'], ensure_ascii=False)}")
        if approved_copy and approved_copy.get("publishSummary"):
            ap_meta.append(f"建议发布摘要：{approved_copy['publishSummary']}")
        meta_str = ("\n" + "\n".join(ap_meta)) if ap_meta else ""
        user_parts.append(
            f"【已确认定稿口播文案（必须严格保留此口播词拆入约 {shot_count} 个分镜，可按画面需要增加短镜头，再按当前剪辑风格 `{style.get('presetId') or 'feed_stream'}` 匹配最佳实拍素材与视觉卡片！）】：{meta_str}\n{numbered_lines}"
        )
    user_parts.append(
        f"【本企业可用真实实拍素材候选池（共 {len(candidates)} 条）】：\n{json.dumps(candidates[:36], ensure_ascii=False, separators=(',', ':'))}"
    )
    user_parts.append(f"请输出约 {shot_count} 个分镜的高质量 JSON 方案；已定稿长段落可拆成多个短镜头，最多 16 镜，必须保持口播全文与顺序不变。")

    return system_prompt, "\n\n".join(user_parts)


def build_manifest_from_plan(
    job_id: str,
    raw_topic: str,
    audience: str,
    company_name: str,
    verified_facts: List[str],
    catalog_map: Dict[str, Dict[str, Any]],
    plan_obj: Dict[str, Any],
    company_slug: str = "company",
    creative_brief: Optional[Dict[str, Any]] = None,
    style_spec: Optional[Dict[str, Any]] = None,
    audio_spec: Optional[Dict[str, Any]] = None,
) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    shots_out: List[Dict[str, Any]] = []
    pending_images: List[Dict[str, Any]] = []
    used_assets = set()

    style = style_spec or {}
    brief = creative_brief or {}
    real_only = bool(brief.get("realFootageOnly")) or style.get("presetId") == "natural_real_shot"
    pref_dur_default = float(style.get("preferredShotDurationSec") or 6.0)
    trans_type_pref = style.get("transitionType") or "mixed"
    motion_engine = style.get("imageMotionEffect") or "depth_3d_parallax"
    parallax_intensity = float(style.get("parallaxIntensity") or 0.42)

    raw_shots = plan_obj.get("shots", [])
    usable_pool = [x for x in catalog_map.values() if x.get("usable")]
    usable_pool.sort(key=lambda x: x.get("quality_score", 0), reverse=True)

    for idx, s in enumerate(raw_shots, start=1):
        shot_id = f"shot_{idx:02d}"
        sk = s.get("sourceKind", "real_video")
        if real_only and usable_pool:
            sk = "real_video"
        elif sk not in ("real_video", "ai_image", "before_after_pair"):
            sk = "real_video" if usable_pool else "ai_image"

        est_dur = float(s.get("preferredDurationSec") or pref_dur_default)

        if idx == len(raw_shots):
            t_after = "cut"
        elif trans_type_pref == "mixed":
            t_after = s.get("transitionAfter") or "fade"
        else:
            t_after = trans_type_pref

        hl_kws = [str(k).strip() for k in (s.get("highlightKeywords") or []) if str(k).strip()]

        shot_entry: Dict[str, Any] = {
            "shotId": shot_id,
            "order": idx,
            "sourceKind": sk,
            "narrationText": s["narrationText"].strip(),
            "highlightKeywords": hl_kws,
            "sectionTag": s.get("sectionTag", ""),
            "transitionAfter": t_after,
        }

        if sk == "real_video" and usable_pool:
            aid = s.get("selectedAssetId")
            if not aid or aid not in catalog_map or aid in used_assets:
                fallback = [x for x in usable_pool if x["asset_id"] not in used_assets]
                chosen = fallback[0] if fallback else usable_pool[0]
                aid = chosen["asset_id"]
            else:
                chosen = catalog_map[aid]

            used_assets.add(aid)
            c_start, c_end = chosen["clean_window_sec"]
            avail = max(1.5, float(c_end) - float(c_start))
            needed = est_dur + 0.6
            rate = 1.0 if avail >= needed else round(max(0.62, avail / needed), 2)

            shot_entry["realAsset"] = {
                "assetId": aid,
                "readOnlyPath": chosen["read_only_path"],
                "trimStartSec": float(c_start),
                "trimDurationSec": round(min(avail, needed), 2),
                "playbackRate": rate,
                "isHdr": bool((chosen.get("metadata") or {}).get("is_hdr", True)),
                "orientation": (chosen.get("metadata") or {}).get("orientation", "portrait"),
                "landscapeMode": "pan_scan" if (chosen.get("metadata") or {}).get("orientation") == "landscape" else None,
            }
        elif sk == "before_after_pair":
            ai_spec = s.get("aiImageSpec") or {}
            before_fn = f"{shot_id}_before.png"
            after_fn = f"{shot_id}_after.png"
            b_prompt = ai_spec.get("prompt") or f"9:16竖屏写实摄影，改造前单调普通墙面场景（主题：{raw_topic}），无文字无水印"
            a_prompt = ai_spec.get("afterPrompt") or f"9:16竖屏写实摄影，改造后精致建筑实景效果（主题：{raw_topic}），无文字无水印"
            shot_entry["aiImage"] = {
                "provider": "auto_router",
                "role": "before_plain_wall",
                "prompt": b_prompt,
                "afterPrompt": a_prompt,
                "fileName": after_fn,
                "beforeFileName": before_fn,
                "afterFileName": after_fn,
                "colorMatch": "jiangnan_cyan_brick",
            }
            shot_entry["localMotion"] = {
                "engine": "remotion_ken_burns",
                "cameraMove": "push_in",
                "intensity": round(min(0.45, parallax_intensity), 2),
                "sunlightSweep": True,
            }
            pending_images.append({
                "shotId": shot_id,
                "fileName": before_fn,
                "purpose": f"对比前场景 ({shot_entry['sectionTag']})",
                "prompt": b_prompt,
            })
            pending_images.append({
                "shotId": shot_id,
                "fileName": after_fn,
                "purpose": f"对比后场景 ({shot_entry['sectionTag']})",
                "prompt": a_prompt,
            })
        else:
            ai_spec = s.get("aiImageSpec") or {}
            fn = f"{shot_id}_scene.png"
            s_prompt = ai_spec.get("prompt") or f"9:16竖屏写实建筑摄影，自然光影，{raw_topic}整体实景画面，严禁文字水印"
            shot_entry["sourceKind"] = "ai_image"
            shot_entry["aiImage"] = {
                "provider": "auto_router",
                "role": ai_spec.get("role", "architectural_context"),
                "prompt": s_prompt,
                "negativePrompt": "文字, 汉字, 牌匾书法, 水印, 印章, 现代广告牌, 变形",
                "fileName": fn,
                "colorMatch": "jiangnan_cyan_brick",
            }
            shot_entry["localMotion"] = {
                "engine": motion_engine,
                "cameraMove": ai_spec.get("cameraMove", "push_in"),
                "intensity": parallax_intensity,
                "sunlightSweep": True,
            }
            pending_images.append({
                "shotId": shot_id,
                "fileName": fn,
                "purpose": f"场景补充图 ({shot_entry['sectionTag']})",
                "prompt": s_prompt,
            })

        ov = dict(s.get("overlay") or {"type": "none"})
        # 按剪辑风格开关过滤不允许的叠加层
        if ov.get("type") == "svg_callouts" and not style.get("enableSvgCallouts", True):
            ov["type"] = "none"
        if ov.get("type") == "before_after_wipe" and (
            not style.get("enableCompareCard", True) or shot_entry["sourceKind"] != "before_after_pair"
        ):
            ov["type"] = "feature_badge" if ov.get("badgeTitle") else "none"
        if ov.get("type") == "checklist_card" and not style.get("enableEndChecklist", True):
            ov["type"] = "none"
        shot_entry["overlay"] = ov
        shots_out.append(shot_entry)

    short_title = re.sub(r"[？?！!]+", "", plan_obj.get("shortTitle", "")).strip() or re.sub(
        r"[？?！!《》]+", "", raw_topic
    ).strip()[:16]
    cover_obj = plan_obj.get("cover") or {}

    is_feed_preset = style.get("presetId") in ("feed_stream", "documentary")
    default_audio: Dict[str, Any] = {
        "voiceGender": "male",
        "ttsVoice": "zh-CN-YunjianNeural",
        "ttsRate": "+4%",
        "sampleRate": 48000,
        "eqPreset": "documentary_warm_v1",
        "voiceVolume": 1.0,
        "customVoiceRelPath": "",
        "bgmEnabled": True,
        "bgmTrackId": "bgm_sports" if is_feed_preset else "bgm_claude_immersive",
        "bgmMode": "narration_immersive",
        "bgmRelPath": "bgm/bgm_sports.mp3" if is_feed_preset else "bgm/bgm_claude_immersive.mp3",
        "bgmBaseVolume": 0.22,
        "bgmAutoDucking": True,
        "bgmDuckedVolume": 0.085,
        "bgmFadeInSec": 0.4,
        "bgmFadeOutSec": 0.8,
    }
    if audio_spec:
        default_audio.update({k: v for k, v in audio_spec.items() if v is not None})

    trans_frames = int(style.get("transitionFrames") if style.get("transitionFrames") is not None else 12)
    if trans_type_pref == "cut":
        trans_frames = 0

    now_iso = datetime.now().isoformat()
    manifest: Dict[str, Any] = {
        "schemaVersion": "1.0",
        "jobId": job_id,
        "revision": 1,
        "createdAt": now_iso,
        "updatedAt": now_iso,
        "productionMode": "hybrid_edit",
        "company": {
            "slug": company_slug,
            "name": company_name,
            "brandIntroOnly": bool(style.get("showBrandBadge", True)),
            "verifiedFacts": verified_facts,
        },
        "topic": {
            "rawPrompt": raw_topic,
            "targetAudience": audience,
            "shortTitle": short_title,
            "hookTitle": plan_obj.get("hookTitle", raw_topic),
            "publishSummary": plan_obj.get("publishSummary", ""),
            "hashtags": plan_obj.get("hashtags", []),
        },
        "creativeBrief": brief,
        "styleSpec": style,
        "outputSpec": {
            "width": 1080,
            "height": 1920,
            "fps": 30,
            "transitionFrames": trans_frames,
            "cover": {
                "embeddedFrames": 11,
                "exportStandalone3x4": True,
                "headlineTop": cover_obj.get("headlineTop", "行业选配 · 实用指南"),
                "headlineMain": cover_obj.get("headlineMain", short_title[:8]),
                "subTag": cover_obj.get("subTag", short_title),
            },
        },
        "audioSpec": default_audio,
        "shots": shots_out,
    }
    return manifest, pending_images


# 兼容旧引用常量名
PLANNER_SYSTEM_PROMPT = "Dynamic planner v2 — use build_planner_prompts()"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--job", required=True)
    parser.add_argument("--topic", required=True)
    parser.add_argument("--audience", default="目标行业采购商与终端业主")
    parser.add_argument("--company", default="德信古建")
    parser.add_argument("--script-json")
    args = parser.parse_args()

    with open(CATALOG_PATH, "r", encoding="utf-8") as f:
        catalog = json.load(f)
    catalog_map = {a["asset_id"]: a for a in catalog.get("assets", [])}
    candidates = select_candidate_pool(catalog, args.topic, max_candidates=45)
    verified_facts = ["源头实体工厂，常备现货支持一站式采购"]

    job_dir = WORKSPACES_DIR / args.job
    (job_dir / "supplements").mkdir(parents=True, exist_ok=True)
    (job_dir / "cache").mkdir(parents=True, exist_ok=True)
    (job_dir / "output").mkdir(parents=True, exist_ok=True)

    if args.script_json:
        plan_obj = json.loads(Path(args.script_json).read_text(encoding="utf-8"))
    else:
        from copywriter import generate_copy_variants

        draft_res = generate_copy_variants(
            topic=args.topic,
            audience=args.audience,
            company_name=args.company,
            verified_facts=verified_facts,
            candidates=candidates,
            variant_count=1,
        )
        cli_brief = {"approvedCopy": draft_res["variants"][0]}
        sys_p, usr_p = build_planner_prompts(
            args.topic, args.audience, args.company, verified_facts, candidates, creative_brief=cli_brief
        )
        plan_obj = call_deepseek_json(sys_p, usr_p)

    manifest, pending_imgs = build_manifest_from_plan(
        job_id=args.job,
        raw_topic=args.topic,
        audience=args.audience,
        company_name=args.company,
        verified_facts=verified_facts,
        catalog_map=catalog_map,
        plan_obj=plan_obj,
    )
    (job_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    (job_dir / "pending_ai_images.json").write_text(
        json.dumps(pending_imgs, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"分镜规划完成：{manifest['topic']['shortTitle']} ({len(manifest['shots'])} 镜)")


if __name__ == "__main__":
    main()
