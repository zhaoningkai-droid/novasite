#!/usr/bin/env python3
"""
Gemini 4 Hydrogen 独立高网感短视频文案主笔引擎（copywriter.py）

核心设计原则（彻底解决“AI 八股味”与“每次生成变化不大”）：
1. 职责纯粹解耦：第一阶段完全不接触 JSON 强约束、不接触 45 个素材 asset_id 与 SVG 坐标，
   100% 算力用于 `gemini-4-hydrogen` 原生思考推理（thinkingLevel="HIGH"）打磨真人口语短句。
2. 24 套差异化叙事骨架池（6 大方向 × 4 套鲜明视角）：按选题语义 + 随机轮转种子每次抽取 3 套截然不同的切入视角，
   从根源杜绝千篇一律的“先说XX、再说XX、记住三看”。
3. 零毒药示例 & 高频套话黑名单：绝不在 Prompt 中放置会被模型照抄的死例句，显式封杀“同样花钱做XX”、
   伪造比例口诀（“五到六成/十分之一”）及廉价营销词。
4. 租户历史自动去重 + 实拍素材库弹药接地：自动读取该企业最近 10 条任务的开头/标题/结尾做避重，
   并从本企业实拍目录提炼真实品类、工艺与施工场景，让每一句大白话都有真实画面能接住。
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import random
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from dotenv import load_dotenv

ENGINE_ROOT = Path(os.getenv("VIDEO_ENGINE_ROOT") or Path(__file__).resolve().parent.parent)
load_dotenv(ENGINE_ROOT / ".env")


# ==================== 6 大创作方向 × 4 套差异化叙事骨架（共 24 套） ====================

ARCHETYPE_POOL: Dict[str, List[Dict[str, str]]] = {
    "industry_science": [
        {
            "id": "sci_real_test",
            "label": "内行一眼辨好坏",
            "recommendedStyle": "feed_stream",
            "structure": (
                "第一句直接点出外行看热闹最容易看走眼的一个实物细节 -> "
                "教一两个工地现场最管用的土办法或直观观察点（比如看光影立体厚度、看边角收口、看淋水后的质感变化） -> "
                "讲清好东西和凑合货摆在一起差在哪 -> 结尾留一个轻松低门槛的眼力互动提问。"
            ),
        },
        {
            "id": "sci_less_is_more",
            "label": "主次留白反常识",
            "recommendedStyle": "feed_stream",
            "structure": (
                "第一句打破“花纹越满越显贵”的惯性误区 -> "
                "还原贪多堆砌导致满墙抢戏、看着累眼的真实通病 -> "
                "给出‘只抓一个视觉重心、其余位置做素雅呼应’的内行搭配逻辑 -> 结尾让观众在简约留白与繁复满工之间二选一投票。"
            ),
        },
        {
            "id": "sci_zone_match",
            "label": "不同部位对号入座",
            "recommendedStyle": "knowledge_science",
            "structure": (
                "第一句直接抛出‘不同位置选错款式，花再多钱也不对味’ -> "
                "按入户门头、迎门主墙、院落侧墙等具体空间位置分别给一句实在选配准绳 -> "
                "点明整体色调与风格呼应的关键 -> 结尾用一句干脆的选型提醒收住。"
            ),
        },
        {
            "id": "sci_time_durability",
            "label": "三年日晒雨淋寿命账",
            "recommendedStyle": "feed_stream",
            "structure": (
                "第一句直接问‘刚装上都好看，风吹日晒两三年后呢？’ -> "
                "对比劣质贴皮/水泥件发白掉角与扎实工艺越淋雨越温润的长期反差 -> "
                "讲明白决定耐久度的核心材质与工序 -> 结尾提醒别只看刚上墙头三天的效果。"
            ),
        },
    ],
    "pitfall_guide": [
        {
            "id": "pit_honest_dissuade",
            "label": "实在劝退大实话",
            "recommendedStyle": "feed_stream",
            "structure": (
                "第一句直接泼冷水说句得罪同行的大实话（如‘真不是每面墙都值得花这个钱’） -> "
                "帮业主砍掉最没必要盲目跟风的一两处花销 -> "
                "指出真正该把预算砸在刀刃上的核心视觉焦点 -> 结尾反问观众觉得这笔钱花得值不值。"
            ),
        },
        {
            "id": "pit_quote_trap",
            "label": "询价漏项拆单排雷",
            "recommendedStyle": "feed_stream",
            "structure": (
                "第一句戳破‘拿张网图到处问总价，十有八九要踩坑’ -> "
                "扒出报价里最容易藏猫腻的几个拆项（尺寸规格、做法深浅、收边辅件、物流防损与安装条件） -> "
                "讲清为什么看着差不多的图价格能差一大截 -> 结尾给出询价前先备齐哪两样东西的实用动作。"
            ),
        },
        {
            "id": "pit_install_flop",
            "label": "上墙翻车现场复盘",
            "recommendedStyle": "feed_stream",
            "structure": (
                "第一句从‘单买看着挺漂亮，一装上墙全毁了’的翻车痛点切入 -> "
                "拆解两个施工与选配脱节的常见败笔（如尺寸没压住墙面、东拼西凑色差花脸、收口粗糙） -> "
                "给出下单前和泥瓦师傅交底的实操招数 -> 结尾提醒装前多核对一步省得砸墙返工。"
            ),
        },
        {
            "id": "pit_cheap_illusion",
            "label": "低价平替猫腻揭底",
            "recommendedStyle": "knowledge_science",
            "structure": (
                "第一句直接点破市面上‘看着同款图、报价差一半’的诱惑陷阱 -> "
                "平实拆穿低价货省掉了哪几道硬功夫（模具浅压无立体感、胎体疏松、无配套收边） -> "
                "教准买家下单前让厂家拍哪几个角度的实拍视频验货 -> 结尾干脆利落收束。"
            ),
        },
    ],
    "product_intro": [
        {
            "id": "prd_closeup_craft",
            "label": "怼脸细看刀工肌理",
            "recommendedStyle": "premium_product",
            "structure": (
                "第一句不吹牛，直接请观众把视线拉近看实物刀口与层次 -> "
                "用大白话描述镂空透景、浮雕深浅过渡与自然本色肌理 -> "
                "点明这种质感装在什么空间最提气 -> 结尾交代现货规格或按墙配齐的省心方式。"
            ),
        },
        {
            "id": "prd_small_change_big_win",
            "label": "不动大工程盘活素墙",
            "recommendedStyle": "feed_stream",
            "structure": (
                "第一句抓准‘院墙太素太单调，又不想拆墙大动干戈’的痛点 -> "
                "亮出只用一块点睛挂件或透景窗就能破掉死白墙的轻改造思路 -> "
                "讲清安装省事、预算可控且立竿见影的效果 -> 结尾问观众自家院墙空着还是已经装好了。"
            ),
        },
        {
            "id": "prd_style_match",
            "label": "新老中式对味选款",
            "recommendedStyle": "feed_stream",
            "structure": (
                "第一句回应很多年轻业主怕‘装完显老气沉闷’的顾虑 -> "
                "对比清雅几何/山水款与厚重传统款各自适合的建筑气质 -> "
                "讲清选对纹样就能既有东方韵味又清爽耐看 -> 结尾让观众投票更偏爱哪一种调性。"
            ),
        },
        {
            "id": "prd_full_set_kit",
            "label": "成套咬合告别拼凑",
            "recommendedStyle": "lead_marketing",
            "structure": (
                "第一句点出自己零散买主画、买线条回来拼不齐的糟心事 -> "
                "展示主景、角花、边框与压顶成套配齐后的严丝合缝效果 -> "
                "强调同源出厂无色差、师傅拿到手直接按序上墙 -> 结尾引导发墙面尺寸配成套清单。"
            ),
        },
    ],
    "factory_strength": [
        {
            "id": "fac_shipping_daily",
            "label": "车间打包发车实录",
            "recommendedStyle": "natural_real_shot",
            "structure": (
                "第一句直接带入厂区木架打托、装车发往外地工地的忙碌现场 -> "
                "回应异地业主和工程方最担心的运输磕碰与工期拖延问题 -> "
                "平实亮出常备现货储备与防损包装底气 -> 结尾欢迎随时视频看货或按单配发。"
            ),
        },
        {
            "id": "fac_craftsman_grit",
            "label": "源头手艺人死磕细节",
            "recommendedStyle": "feed_stream",
            "structure": (
                "第一句不喊大厂口号，从车间里一道容易被省掉的修边/选坯工序说起 -> "
                "讲实在话：好构件没有捷径，全靠胚料扎实和刀路干净 -> "
                "展示厂里实实在在的成品成色 -> 结尾用内行人的底气邀请懂行客户细品。"
            ),
        },
        {
            "id": "fac_showroom_stock",
            "label": "百款现货急单不慌",
            "recommendedStyle": "lead_marketing",
            "structure": (
                "第一句直击工地等米下锅、找中间商调货慢又加价的痛点 -> "
                "带看源头展厅与仓库成排常备现货款式 -> "
                "说明常用尺寸直接挑、特殊墙面支持整套定制配齐 -> 结尾给出清晰对接动作。"
            ),
        },
        {
            "id": "fac_direct_supply",
            "label": "源头直对接省心账",
            "recommendedStyle": "feed_stream",
            "structure": (
                "第一句拆解为什么越来越多包工头和自建房业主绕开转手商直接找源头厂 -> "
                "算清沟通不传话、尺寸不报错、整墙构件一次配齐这三笔省心账 -> "
                "用实拍车间与成品说话 -> 结尾低调自然留出看样或核价入口。"
            ),
        },
    ],
    "case_showcase": [
        {
            "id": "case_before_after",
            "label": "素墙大变身前后反差",
            "recommendedStyle": "feed_stream",
            "structure": (
                "第一句直接给改造前光秃秃水泥墙/大白墙的寡淡印象 -> "
                "切入装上构件后门庭气场或院落透景的瞬间反差 -> "
                "点破这套案例最聪明的一两个搭配细节 -> 结尾问观众给这面墙的落地效果打几分。"
            ),
        },
        {
            "id": "case_light_rain_mood",
            "label": "晴雨光影庭院意境",
            "recommendedStyle": "premium_product",
            "structure": (
                "第一句从雨后青灰质感变深、或阳光穿过镂空落影的生活画面切入 -> "
                "讲中式院子耐看的秘密不在于贵重堆砌，而在于有呼吸感的框景与肌理 -> "
                "结合实景镜头展现四季耐看的气质 -> 结尾轻声引发对理想小院的共鸣。"
            ),
        },
        {
            "id": "case_owner_review",
            "label": "完工院子得失复盘",
            "recommendedStyle": "feed_stream",
            "structure": (
                "第一句以刚落地的一处院墙/门楼实景切入，直接点出它最出彩的一笔 -> "
                "拆解这套现场是怎么克制选款、怎么把收边和主景搭出高级感的 -> "
                "顺带提醒普通业主抄作业时最该注意的一个细节 -> 结尾互动提问。"
            ),
        },
        {
            "id": "case_budget_tiers",
            "label": "大小院子按需抄作业",
            "recommendedStyle": "knowledge_science",
            "structure": (
                "第一句点明‘院子不论大小，找准一面核心墙就能出中式味’ -> "
                "分别给出小院局部点睛与大宅整墙气场两种实景搭配范式 -> "
                "点明各自省钱又出彩的关键 -> 结尾让观众对号入座自家属于哪一种。"
            ),
        },
    ],
    "lead_generation": [
        {
            "id": "lead_price_clarity",
            "label": "打破高价滤镜算明账",
            "recommendedStyle": "feed_stream",
            "structure": (
                "第一句直接打破‘弄一面中式文化墙/影壁肯定得花好几万’的心理门槛 -> "
                "讲清丰俭由人：局部点缀几百上千能做，整墙定制按尺寸明明白白核算 -> "
                "亮出源头现货省去层层加价的实在优势 -> 结尾引导报个墙面宽和高先算笔实在账。"
            ),
        },
        {
            "id": "lead_photo_plan",
            "label": "拍墙面照帮配全套清单",
            "recommendedStyle": "lead_marketing",
            "structure": (
                "第一句戳中业主‘看中了款式却不会算尺寸、怕买回来装不上’的最大卡点 -> "
                "说明只需手机拍张现场墙面照片、量个大概长宽 -> "
                "源头厂直接帮把主景、边框、角花配成一套明晰方案 -> 结尾干脆利落邀请发图核对。"
            ),
        },
        {
            "id": "lead_urgent_stock",
            "label": "工期救急现货直发",
            "recommendedStyle": "lead_marketing",
            "structure": (
                "第一句直奔工期紧、泥瓦工已经在现场等料上墙的焦急场景 -> "
                "亮出仓库百款常规规格现货储备、不用漫长排产苦等的硬实力 -> "
                "交代防损木架打包直发工地的省心流程 -> 结尾引导直接挑现货规格。"
            ),
        },
        {
            "id": "lead_verify_first",
            "label": "先看实拍细节再定夺",
            "recommendedStyle": "feed_stream",
            "structure": (
                "第一句替买家说出心里话：‘网上效果图再好看，不如看一眼没滤镜的车间实拍’ -> "
                "用实打实的刀工厚度、青灰本色和配套完整度建立信任 -> "
                "不催单不套路，讲清怎么按自家风格选对不选贵 -> 结尾引导先拿现场尺寸对一对方案。"
            ),
        },
    ],
}

STYLE_TONE_RULES: Dict[str, str] = {
    "feed_stream": (
        "【信息流爆款大白话】：第一秒直接抛冲突、报预算悬念或戳翻车痛点，零寒暄零铺垫；"
        "全篇必须像干了十几年工程的内行朋友当面说大实话，单句小拍严格控制在 6~13 个字，短促带劲；"
        "每两三句话必须有一个具体画面或干货动作（材质变化、报价漏项、安装细节、视觉反差）；"
        "默认冷启动纯内容口吻，绝不硬塞企业名称、电话号码和口号。"
    ),
    "expert_dry_goods": (
        "【内行实战干货】：不掉书袋、不背百科定义，直接给工地验证过的选配准绳与对比判断法；"
        "逻辑利落，听完就能拿去对照自家工地，严禁编造生硬的固定百分比口诀。"
    ),
    "natural_spoken": (
        "【老师傅聊天口语】：像站在院子或车间里边指着实物边跟老朋友唠嗑，多用‘说句实在话’、‘你往近了看’、‘别小看这一步’这类自然口语，绝无播音腔。"
    ),
    "documentary": (
        "【信息流爆款大白话】：零寒暄直奔痛点或反差，6~13字短句快节奏推进，句句有实物锚点，冷启动不露硬广。"
    ),
    "story_narrative": (
        "【现场经历叙事】：从一个具体的业主纠结、工地现场小插曲或选材对比故事切入，顺着‘原本怎么想 -> 实际踩了什么坑/发现了什么妙招 -> 最后怎么落定’娓娓道来。"
    ),
    "conversion_driven": (
        "【高转化实在获客】：不搞虚假促销喊麦，直接帮准买家解决‘怎么算准预算、怎么配齐不出错、怎么按时拿到现货’三个核心顾虑，结尾行动指引简单明确。"
    ),
}

HOOK_OVERRIDE_RULES: Dict[str, str] = {
    "auto": "根据每套方案各自的【切入视角骨架】自由发挥最抓人的第一句话，三套方案的开头句式必须截然不同（可分别用反问、泼冷水大实话、现场画面或算账悬念开场）。",
    "pain_contrast": "第一句直击装完翻车或花冤枉钱的扎心反差，但严禁使用“同样花钱做…”这一陈旧句式，换用更鲜活的大白话！",
    "counter_intuitive": "第一句直接颠覆外行的惯性认知，说出一句让人愣一下想听下去的内行反常识实话。",
    "scene_immersion": "第一句直接把观众拉进正在装修的院墙、大门或施工现场具体情境里。",
    "direct_value": "零铺垫，第一句直接抛出最核心的选配铁律或判断标准。",
    "cost_pitfall": "第一句直接从报价猫腻、预算花错地方或返工赔钱切入。",
}

ANTI_CLICHE_BLACKLIST = """【绝对禁用的 AI 八股套话黑名单（出现任意一类即视为废稿！）】：
1. 严禁出现“同样花钱做XX，有的大气耐看，有的却显小气局促”及其任何变体！
2. 严禁编造或套用固定比例八股口诀（严禁写“占墙面五到六成/三到四成”、“宽度取主画十分之一”、“凸出两到三指”、“先定主画再锁边框”、“四周留白才透气”）！
3. 严禁结尾复读“记住三看：一看…二看…三看…”、“记住这一句口诀”！
4. 严禁使用“震撼来袭、颠覆认知、行业天花板、匠心巨制、尊享奢华、家人们谁懂啊、买不了吃亏、闭眼入、赶紧点赞收藏”等廉价营销词或书面播音腔！
5. 严禁脱离主题乱塞无关构件（例如选题聊的是影壁墙或门楼时，除非对比需要，否则不要莫名其妙硬扯镂空花窗）！"""


def get_duration_targets(direction: str, duration_mode: str, raw_target: Any) -> Tuple[int, int, int, int]:
    """返回 (target_dur_sec, shot_count, min_total_chars, max_total_chars)"""
    recommended = {
        "industry_science": 40,
        "pitfall_guide": 40,
        "product_intro": 25,
        "factory_strength": 60,
        "case_showcase": 60,
        "lead_generation": 25,
    }
    if duration_mode == "auto" and not raw_target:
        target_dur = recommended.get(direction, 40)
    else:
        target_dur = int(raw_target or recommended.get(direction, 40))

    if target_dur <= 28:
        return 25, 4, 82, 108
    if target_dur >= 52:
        return 60, 8, 205, 245
    return 40, 6, 132, 168


def load_recent_tenant_history(
    tenant_id: Optional[str | int] = None,
    extra_exclude_hooks: Optional[List[str]] = None,
    limit: int = 8,
) -> List[str]:
    """扫描该租户最近已生成的任务脚本，提取开头句、短标题与结尾句，强制新文案避重"""
    ws_root = ENGINE_ROOT / "workspaces"
    search_dirs: List[Path] = []
    if tenant_id is not None and str(tenant_id).strip() != "":
        t_dir = ws_root / f"tenant_{tenant_id}"
        if t_dir.exists():
            search_dirs.append(t_dir)
    elif ws_root.exists():
        search_dirs.extend([d for d in ws_root.iterdir() if d.is_dir()])

    manifests: List[Path] = []
    for d in search_dirs:
        manifests.extend(d.glob("*/manifest.json"))
    manifests.sort(key=lambda p: p.stat().st_mtime, reverse=True)

    avoid_items: List[str] = []
    for h in extra_exclude_hooks or []:
        h_clean = str(h).strip()
        if h_clean and h_clean not in avoid_items:
            avoid_items.append(h_clean[:70])

    for mp in manifests[:limit]:
        try:
            doc = json.loads(mp.read_text(encoding="utf-8"))
            shots = doc.get("shots") or []
            st = str((doc.get("topic") or {}).get("shortTitle") or "").strip()
            s1 = str(shots[0].get("narrationText") or "").strip() if shots else ""
            s_last = str(shots[-1].get("narrationText") or "").strip() if len(shots) > 1 else ""
            summary_bits = [x for x in [f"标题《{st}》" if st else "", f"开头「{s1}」" if s1 else "", f"结尾「{s_last}」" if s_last else ""] if x]
            if summary_bits:
                line = " / ".join(summary_bits)
                if line not in avoid_items:
                    avoid_items.append(line)
        except Exception:
            continue
    return avoid_items[:12]


def extract_catalog_domain_ammo(
    tenant_id: Optional[str | int] = None,
    topic: str = "",
    candidates: Optional[List[Dict[str, Any]]] = None,
) -> str:
    """从企业真实实拍目录提炼品类、工艺与施工场景弹药（不含繁琐 ID，只喂真实业务素材面貌）"""
    items: List[Dict[str, Any]] = []
    if candidates:
        items = candidates
    else:
        cat_candidates: List[Path] = []
        if tenant_id is not None and str(tenant_id).strip() != "":
            cat_candidates.append(ENGINE_ROOT / "catalogs" / f"tenant_{tenant_id}" / "catalog.json")
        cat_candidates.append(ENGINE_ROOT / "catalog" / "brick_carving_catalog.json")
        for cp in cat_candidates:
            if cp.exists():
                try:
                    raw = json.loads(cp.read_text(encoding="utf-8"))
                    items = [a for a in (raw.get("assets") or []) if a.get("usable", True)]
                    if items:
                        break
                except Exception:
                    continue

    if not items:
        return "暂未检出本地实拍分类摘要，请严格围绕用户选题与已核实企业事实创作。"

    cats: Dict[str, int] = {}
    crafts: set[str] = set()
    motifs: List[str] = []
    has_install_or_yard = False
    topic_tokens = re.findall(r"[\u4e00-\u9fa5]{2,4}", topic or "")

    for it in items:
        c = str(it.get("category") or it.get("category_dir") or "").strip()
        if c:
            cats[c] = cats.get(c, 0) + 1
        cr = str(it.get("craft") or (it.get("tags") or {}).get("carving_craft_type") or "").strip()
        if cr and cr not in ("未知", "通用"):
            crafts.add(cr)
        mt = str(it.get("motif_summary") or (it.get("tags") or {}).get("motif_summary") or "").strip()
        rel_p = str(it.get("rel_path") or "")
        if any(k in (c + mt + rel_p) for k in ("施工", "安装", "装车", "发货", "庭院", "实景", "门楼")):
            has_install_or_yard = True
        if mt and len(motifs) < 10:
            if not topic_tokens or any(tok in (c + mt) for tok in topic_tokens):
                if mt[:38] not in motifs:
                    motifs.append(mt[:38])

    top_cats = "、".join(f"{k}({v}条)" for k, v in sorted(cats.items(), key=lambda x: x[1], reverse=True)[:7])
    craft_str = "、".join(list(crafts)[:6]) or "传统与新中式实物工艺"
    scene_str = "包含本厂展厅/车间细节实拍，以及户外施工安装、装车发货与庭院落地实景画面" if has_install_or_yard else "以本厂展厅现货与近景工艺细节实拍为主"
    motif_str = "；".join(motifs[:6])

    parts = [f"- 实拍库覆盖品类：{top_cats}", f"- 实拍工艺与画面面貌：{craft_str}（{scene_str}）"]
    if motif_str:
        parts.append(f"- 与本题相关的真实画面细节：{motif_str}")
    return "\n".join(parts)


def pick_archetypes_for_generation(
    direction: str,
    topic: str,
    count: int = 3,
    avoid_labels: Optional[List[str]] = None,
    seed_salt: Optional[str] = None,
) -> List[Dict[str, str]]:
    """为当前方向挑选 count 套互不重复的叙事骨架；必要时跨相邻高相关方向补齐新视角"""
    pool = list(ARCHETYPE_POOL.get(direction) or ARCHETYPE_POOL["industry_science"])
    avoid_set = set(avoid_labels or [])

    # 根据选题关键词给天然契合的骨架微调优先级，同时加入随机扰动确保每次刷出新组合
    rng = random.Random(seed_salt or f"{time.time_ns()}-{os.getpid()}")
    rng.shuffle(pool)

    def relevance_boost(arch: Dict[str, str]) -> float:
        score = rng.uniform(0.0, 1.15)
        if arch["label"] in avoid_set or arch["id"] in avoid_set:
            score -= 3.0
        if any(k in topic for k in ("多少钱", "价格", "报价", "预算", "贵", "便宜", "成本")) and any(
            k in arch["id"] for k in ("quote", "price", "cheap", "direct")
        ):
            score += 1.4
        if any(k in topic for k in ("智商税", "像祠堂", "暴发户", "太满", "留白", "俗", "土")) and any(
            k in arch["id"] for k in ("less_is_more", "dissuade", "style", "flop")
        ):
            score += 1.4
        if any(k in topic for k in ("改造", "白墙", "前后", "落地", "院子")) and any(
            k in arch["id"] for k in ("before_after", "small_change", "mood")
        ):
            score += 1.2
        return score

    pool.sort(key=relevance_boost, reverse=True)
    chosen = pool[:count]

    if len(chosen) < count:
        other_all = [
            a
            for d_key, arr in ARCHETYPE_POOL.items()
            if d_key != direction
            for a in arr
            if a not in chosen
        ]
        rng.shuffle(other_all)
        chosen.extend(other_all[: count - len(chosen)])
    return chosen


def _clean_line(s: str) -> str:
    s = re.sub(r"^\s*(?:镜头\s*\d+|分镜\s*\d+|S\d+|第[一二三四五六七八九十\d]+镜|\d+[\.\、\)\）])\s*[:：\-—]?\s*", "", s.strip())
    s = re.sub(r"^[\-\*•]+\s*", "", s)
    return s.strip().strip("“”\"'")


def _parse_tagged_variants(
    raw_text: str,
    archetypes: List[Dict[str, str]],
    shot_count: int,
    raw_topic: str,
) -> List[Dict[str, Any]]:
    """解析 ===方案N=== 结构化纯文本块，避免 JSON 格式锁死模型文风"""
    blocks = re.split(r"===\s*方案\s*\d+\s*===", raw_text)
    blocks = [b.strip() for b in blocks if b.strip()]
    if not blocks and raw_text.strip():
        blocks = [raw_text.strip()]

    variants: List[Dict[str, Any]] = []
    for idx, blk in enumerate(blocks[: len(archetypes)]):
        arch = archetypes[idx] if idx < len(archetypes) else archetypes[-1]

        def extract_field(pattern: str, default: str = "") -> str:
            m = re.search(pattern, blk, flags=re.MULTILINE)
            return m.group(1).strip() if m else default

        angle_label = extract_field(r"^【视角标签】[：:]\s*(.+)$", arch["label"])
        short_title = extract_field(r"^【短标题】[：:]\s*(.+)$", "")
        short_title = re.sub(r"[？?！!《》\"'“”]+", "", short_title).strip()[:18]
        if not short_title:
            short_title = re.sub(r"[？?！!《》\"'“”]+", "", raw_topic).strip()[:16] or "行业选配实用避坑指南"

        cover_top = extract_field(r"^【封面眉标】[：:]\s*(.+)$", "实用选配 · 内行实话")[:10]
        cover_main = extract_field(r"^【封面主字】[：:]\s*(.+)$", short_title[:8])[:10]
        cover_sub = extract_field(r"^【封面副标】[：:]\s*(.+)$", short_title)[:16]
        publish_summary = extract_field(r"^【发布摘要】[：:]\s*(.+)$", "")

        # 提取【分镜口播】与下一个【...】之间的各镜台词
        script_sec_match = re.search(r"【分镜口播】[：:]?\s*\n([\s\S]*?)(?:\n【|$)", blk)
        raw_lines: List[str] = []
        if script_sec_match:
            for ln in script_sec_match.group(1).splitlines():
                cleaned = _clean_line(ln)
                if cleaned and not cleaned.startswith("【"):
                    raw_lines.append(cleaned)

        if not raw_lines:
            # 兜底：取所有不含【字段】的正文行
            for ln in blk.splitlines():
                if "【" in ln and "】" in ln:
                    continue
                cleaned = _clean_line(ln)
                if len(cleaned) >= 5:
                    raw_lines.append(cleaned)

        # 对齐分镜数量（若模型多写或少写，自动平滑合并/切分）
        while len(raw_lines) > shot_count and len(raw_lines) >= 2:
            # 合并字数最短的相邻两行
            min_pair_idx = min(
                range(len(raw_lines) - 1),
                key=lambda i: len(raw_lines[i]) + len(raw_lines[i + 1]),
            )
            merged = raw_lines[min_pair_idx].rstrip("。，； ") + "，" + raw_lines[min_pair_idx + 1]
            raw_lines = raw_lines[:min_pair_idx] + [merged] + raw_lines[min_pair_idx + 2 :]

        while 0 < len(raw_lines) < shot_count:
            # 拆分最长的一行
            longest_idx = max(range(len(raw_lines)), key=lambda i: len(raw_lines[i]))
            target = raw_lines[longest_idx]
            parts = [p.strip() for p in re.split(r"[。！？；]", target) if p.strip()]
            if len(parts) < 2:
                parts = [p.strip() for p in re.split(r"[，,]", target) if p.strip()]
            if len(parts) >= 2:
                mid = max(1, len(parts) // 2)
                p1 = "，".join(parts[:mid]).rstrip("，。") + "。"
                p2 = "，".join(parts[mid:]).rstrip("，。") + "。"
                raw_lines = raw_lines[:longest_idx] + [p1, p2] + raw_lines[longest_idx + 1 :]
            else:
                break

        full_text = "\n".join(raw_lines)
        pure_cn_chars = len(re.findall(r"[\u4e00-\u9fa5a-zA-Z0-9]", full_text))
        est_sec = round(max(12.0, pure_cn_chars / 4.6), 1)
        hook_line = raw_lines[0] if raw_lines else ""

        # 智能判断推荐剪辑风格
        rec_style = arch.get("recommendedStyle", "feed_stream")
        if any(k in full_text for k in ("多少钱", "总价", "报价", "智商税", "选A", "还是", "你觉得", "你更喜欢", "千万别")):
            rec_style = "feed_stream"

        vid_hash = hashlib.sha1(f"{angle_label}:{full_text}".encode("utf-8")).hexdigest()[:10]
        variants.append({
            "id": f"copy_{vid_hash}",
            "archetypeId": arch["id"],
            "angleLabel": angle_label,
            "shortTitle": short_title,
            "hookLine": hook_line,
            "paragraphs": raw_lines,
            "fullText": full_text,
            "charCount": pure_cn_chars,
            "shotCount": len(raw_lines),
            "estimatedSec": est_sec,
            "recommendedStylePreset": rec_style,
            "cover": {
                "headlineTop": cover_top,
                "headlineMain": cover_main,
                "subTag": cover_sub,
            },
            "publishSummary": publish_summary or f"{hook_line} {short_title}实用干货分享。".strip(),
        })

    return variants


def generate_copy_variants(
    topic: str,
    audience: str = "别墅业主、自建房业主、设计师与工程采购方",
    company_name: str = "",
    verified_facts: Optional[List[str]] = None,
    creative_brief: Optional[Dict[str, Any]] = None,
    tenant_id: Optional[str | int] = None,
    candidates: Optional[List[Dict[str, Any]]] = None,
    variant_count: int = 3,
    exclude_hooks: Optional[List[str]] = None,
    exclude_archetypes: Optional[List[str]] = None,
    show_brand: bool = False,
) -> Dict[str, Any]:
    """
    调用 Gemini 4 Hydrogen (gemini-4-hydrogen, thinkingLevel="HIGH") 纯文案主笔模式，
    一次性产出 1~3 套切入角度完全不同的高网感口播文案（无 JSON 枷锁）。
    """
    from providers.gemini_director import MODEL, tenant_key

    model = MODEL
    api_key = tenant_key(tenant_id)
    if not api_key:
        raise RuntimeError('本公司尚未配置 Gemini 密钥，请在「模型配置 → 配置 API Key」填写本公司的 Gemini API Key。')

    brief = creative_brief or {}
    direction = str(brief.get("creationDirection") or "industry_science")
    copy_style = str(brief.get("copyStyle") or "feed_stream")
    hook_type = str(brief.get("hookType") or "auto")
    duration_mode = str(brief.get("durationMode") or "auto")
    custom_req = str(brief.get("customInstructions") or "").strip()
    ref_copy = str(brief.get("referenceCopy") or "").strip()

    target_dur, shot_count, min_chars, max_chars = get_duration_targets(
        direction, duration_mode, brief.get("targetDurationSec")
    )
    per_shot_min = max(14, round(min_chars / shot_count) - 3)
    per_shot_max = round(max_chars / shot_count) + 4

    archetypes = pick_archetypes_for_generation(
        direction=direction,
        topic=topic,
        count=max(1, min(3, int(variant_count))),
        avoid_labels=exclude_archetypes,
    )
    recent_history = load_recent_tenant_history(tenant_id=tenant_id, extra_exclude_hooks=exclude_hooks)
    catalog_ammo = extract_catalog_domain_ammo(tenant_id=tenant_id, topic=topic, candidates=candidates)

    brand_instruction = (
        f"可在收尾处极自然地轻提一次品牌『{company_name}』，但封面与前段严禁硬广自嗨。"
        if (show_brand and company_name)
        else f"冷启动纯内容模式：全篇严禁出现企业名称『{company_name or '本厂'}』、电话微信号或促销喊麦口号，靠真实内行大实话赢得信任。"
    )

    archetype_specs_text = "\n".join(
        f"- **方案{i + 1}（必须采用视角：【{a['label']}】）**：{a['structure']}"
        for i, a in enumerate(archetypes)
    )

    history_avoid_block = (
        "\n【本企业近期已用过的开头、标题与收尾（本次必须彻底换新切入点，严禁句式雷同！）】：\n"
        + "\n".join(f"  × {item}" for item in recent_history)
        if recent_history
        else ""
    )

    system_prompt = f"""你是抖音/视频号千万级播放量的实体行业金牌短视频主笔（擅长把传统建材、制造业、工程选材写成让人一秒停住、一口气听完的大白话爆款口播）。

你的唯一任务：抛开一切AI书面腔，像一个在工地和车间摸爬滚打了十五年的实在内行，围绕用户选题写出 **{len(archetypes)} 套切入角度截然不同** 的高留存短视频口播文案。

【好文案的黄金呼吸感标尺（请学习这种敢说实在话的短句节奏，绝不照抄字词）】：
- 好的口语节奏是：“说句实在话，不是每面墙都值得做，也不是花纹越多越好。” / “只问一句总价，谁也给不了你准数。尺寸一样，做法不同，价格能差出一大截。” / “单看每一套都漂亮，全堆在一面墙上反而互相抢戏。”
- 每一小拍控制在 **6~13 个汉字**（用逗号隔开，方便剪辑成单行短字幕和利落气口），绝不写二三十字不喘气的长难句！
- 全片共 **{shot_count} 镜**（即【分镜口播】严格写 **{shot_count} 行**，每行对应 1 个镜头的台词，单行字数约 {per_shot_min}~{per_shot_max} 字，全篇总字数控制在 **{min_chars}~{max_chars} 字**，适配约 {target_dur} 秒视频）。

{ANTI_CLICHE_BLACKLIST}

【真实性底线】：
- 严禁捏造未在核实资料中出现的毫米级公差、耐寒度数、专利数或虚假最低价数字；
- {brand_instruction}
- 文案语气要求：{STYLE_TONE_RULES.get(copy_style, STYLE_TONE_RULES['feed_stream'])}
- 开头钩子要求：{HOOK_OVERRIDE_RULES.get(hook_type, HOOK_OVERRIDE_RULES['auto'])}

请严格按以下纯文本标记格式输出 {len(archetypes)} 套方案（不要输出 JSON，不要输出多余寒暄）：

===方案1===
【视角标签】：4~8字视角名
【短标题】：10~16字干货陈述句（严禁带问号或感叹号）
【封面眉标】：4~8字栏目短词（不含企业名）
【封面主字】：6~9字抓人核心大字
【封面副标】：8~14字具体副标
【分镜口播】：
1. 第1镜口播台词（前3秒强钩子，用逗号分出6~13字短拍）
2. 第2镜口播台词
...（严格输出 {shot_count} 行，每行对应1个镜头）
【发布摘要】：50~85字真诚自然的发布文案（带2~3个精准话题标签）
"""

    facts_list = [str(x).strip() for x in (verified_facts or []) if str(x).strip()]
    user_parts = [
        f"【本次视频选题】：{topic}",
        f"【目标时长与结构】：约 {target_dur} 秒 / 严格拆分为 {shot_count} 镜（总字数 {min_chars}~{max_chars} 字）",
        f"【目标受众】：{audience}",
        f"【企业已核实事实依据】：\n" + ("\n".join(f"- {f}" for f in facts_list) if facts_list else "- 源头实体厂家，实物实拍品质交付"),
        f"【本企业实拍素材库真实画面支撑（写词时尽量贴合这些能拍到的真实画面，不悬空想象）】：\n{catalog_ammo}",
        f"【本次必须分别执行的 {len(archetypes)} 套差异化切入视角】：\n{archetype_specs_text}",
    ]
    if custom_req:
        user_parts.append(f"【用户自定义特别要求（最高优先级）】：\n{custom_req}")
    if ref_copy:
        user_parts.append(f"【用户提供的对标参考文案（只学其说话劲儿与节奏，严禁照抄原句）】：\n{ref_copy}")
    if history_avoid_block:
        user_parts.append(history_avoid_block)

    user_parts.append(
        f"现在请用最大白话、最有网感的口语，一次性输出这 {len(archetypes)} 套完全不同套路的方案（===方案1=== 至 ===方案{len(archetypes)}===）。写完前在思考过程中自检一遍：有没有出现‘同样花钱’、假比例数字或八股排比？如有立刻改掉！"
    )

    t0 = time.time()
    payload: Dict[str, Any] = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": "\n\n".join(user_parts)}]}],
        "generationConfig": {"maxOutputTokens": 16384, "thinkingConfig": {"thinkingLevel": "HIGH"}},
    }
    req = urllib.request.Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            body = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        raise RuntimeError(f'Gemini 文案调用失败（HTTP {error.code}），请检查本公司密钥的模型权限与额度。') from None
    except Exception:
        raise RuntimeError('Gemini 文案请求未返回明确结果，请核查调用状态后再重试；不会自动重复请求。') from None

    elapsed = round(time.time() - t0, 2)
    usage = body.get("usageMetadata") or {}
    candidate = (body.get("candidates") or [{}])[0]
    if candidate.get("finishReason") != "STOP":
        raise RuntimeError('Gemini 文案输出未完成或被拦截，未创建视频任务。')
    content = "".join(p.get("text", "") for p in candidate.get("content", {}).get("parts", []) if not p.get("thought")).strip()
    if not content:
        raise RuntimeError('Gemini 未返回文案内容，未创建视频任务。')

    variants = _parse_tagged_variants(
        raw_text=content,
        archetypes=archetypes,
        shot_count=shot_count,
        raw_topic=topic,
    )
    if len(variants) != len(archetypes) or any(not v["fullText"].strip() for v in variants):
        raise RuntimeError("Gemini 4 Hydrogen 未返回有效文案内容，请重试。")

    return {
        "ok": True,
        "model": model,
        "direction": direction,
        "targetDurationSec": target_dur,
        "shotCount": shot_count,
        "elapsedSec": elapsed,
        "usage": {
            "promptTokens": int(usage.get("promptTokenCount", 0)),
            "completionTokens": int(usage.get("candidatesTokenCount", 0)),
            "reasoningTokens": int(usage.get("thoughtsTokenCount", 0)),
        },
        "variants": variants,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Gemini 4 Hydrogen 独立短视频文案主笔")
    parser.add_argument("--stdin-json", action="store_true", help="从 stdin 读取完整请求 JSON")
    parser.add_argument("--topic", default="")
    parser.add_argument("--direction", default="industry_science")
    parser.add_argument("--count", type=int, default=3)
    parser.add_argument("--tenant-id", default="")
    args = parser.parse_args()

    if args.stdin_json:
        req_data = json.loads(sys.stdin.read() or "{}")
        res = generate_copy_variants(
            topic=str(req_data.get("topic") or ""),
            audience=str(req_data.get("audience") or "目标行业采购商与终端业主"),
            company_name=str(req_data.get("companyName") or ""),
            verified_facts=req_data.get("verifiedFacts") or [],
            creative_brief=req_data.get("creativeBrief") or {},
            tenant_id=req_data.get("tenantId"),
            variant_count=int(req_data.get("variantCount") or 3),
            exclude_hooks=req_data.get("excludeHooks") or [],
            exclude_archetypes=req_data.get("excludeArchetypes") or [],
            show_brand=bool(req_data.get("showBrand", False)),
        )
    else:
        if not args.topic.strip():
            raise SystemExit("请提供 --topic 或 --stdin-json")
        res = generate_copy_variants(
            topic=args.topic.strip(),
            creative_brief={"creationDirection": args.direction},
            tenant_id=args.tenant_id or None,
            variant_count=args.count,
        )

    sys.stdout.write(json.dumps(res, ensure_ascii=False))
    sys.stdout.flush()


if __name__ == "__main__":
    main()
