"""Tenant-scoped Gemini visual storyboard director. No fallback to a text-only director."""
from __future__ import annotations

import base64
import io
import json
import math
import re
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps, ImageDraw

from engine_config import ENGINE_ROOT
from planner import build_planner_prompts
from providers.base import ScriptPlannerProvider, sha256_id

MODEL = 'gemini-4-hydrogen'
MAX_OUTPUT_TOKENS = 16384
MAX_VISUAL_CANDIDATES = 24
# Standard USD / million tokens, including thinking. Currency conversion is an estimate.
INPUT_USD = 1.50
OUTPUT_USD = 7.50
USD_CNY_ESTIMATE = 7.50


def tenant_key(tenant_id: Any) -> str:
    # Never accept a caller-supplied namespace, global env key, or another company's key.
    if not str(tenant_id).isdigit() or int(tenant_id) <= 0:
        raise ValueError('Gemini 编导必须指定有效公司。')
    try:
        doc = json.loads((ENGINE_ROOT / '.runtime_ai_keys.json').read_text())
        return str(doc.get(f'GEMINI_API_KEY__tenant_{int(tenant_id)}') or '').strip()
    except (OSError, ValueError, TypeError):
        return ''


def director_key(tenant_id: Any) -> str:
    """编导/文案/提示词翻译用 Key：优先本公司专属，其次全局共享的 GEMINI_DIRECTOR_API_KEY。"""
    own = tenant_key(tenant_id)  # 同时校验 tenant_id 合法性
    if own:
        return own
    try:
        doc = json.loads((ENGINE_ROOT / '.runtime_ai_keys.json').read_text())
        return str(doc.get('GEMINI_DIRECTOR_API_KEY') or '').strip()
    except (OSError, ValueError, TypeError):
        return ''


def validate_plan(plan: dict, candidates: list[dict], brief: dict, style: dict, facts: list[str]) -> None:
    shots = plan.get('shots')
    if not isinstance(shots, list) or not shots or len(shots) > 16:
        raise ValueError('分镜必须为 1–16 个镜头。')
    real_only = bool(brief.get('realFootageOnly')) or style.get('presetId') == 'natural_real_shot'
    allowed = {c['asset_id'] for c in candidates if c.get('visualFrameCount', 0) > 0}
    used = set()
    images = 0
    approved = brief.get('approvedCopy') or {}
    copy = str(approved.get('fullText') or '\n'.join(approved.get('paragraphs') or []))
    normalize = lambda s: re.sub(r'\s+', '', s)
    narration = ''
    known_numbers = set(re.findall(r'\d+(?:\.\d+)?', copy + '\n' + '\n'.join(facts)))
    for shot in shots:
        if not isinstance(shot, dict) or not str(shot.get('narrationText') or '').strip():
            raise ValueError('每个分镜必须有口播台词。')
        narration += shot['narrationText']
        kind = shot.get('sourceKind')
        if kind == 'real_video':
            asset = shot.get('selectedAssetId')
            if asset not in allowed or asset in used:
                raise ValueError('实拍只能选择已看到关键帧的候选素材，且不能重复选片。')
            used.add(asset)
            candidate = next(c for c in candidates if c['asset_id'] == asset)
            window = candidate.get('clean_window_sec')
            if window and ('selectedStartSec' not in shot or 'selectedEndSec' not in shot):
                raise ValueError('实拍分镜必须明确选择起止时间。')
            if window:
                start = shot['selectedStartSec']
                end = shot.get('selectedEndSec', window[1])
                if (isinstance(start, bool) or isinstance(end, bool)
                    or not isinstance(start, (int, float)) or not isinstance(end, (int, float))
                    or not math.isfinite(start) or not math.isfinite(end)
                    or not window[0] <= start < end <= window[1]
                    or end - start < min(1.0, window[1] - window[0])):
                    raise ValueError('所选实拍起止时间必须在素材可用区间内，并保留足够时长。')
        elif kind in ('ai_image', 'before_after_pair'):
            if real_only:
                raise ValueError('纯实拍模式禁止 AI 生图。')
            spec = shot.get('aiImageSpec') or {}
            if not str(spec.get('prompt') or '').strip() or (kind == 'before_after_pair' and not str(spec.get('afterPrompt') or '').strip()):
                raise ValueError('AI 镜头必须填写完整生图提示词。')
            images += 1
        else:
            raise ValueError('分镜画面来源无效。')
        # Includes checklist strings and priceTarget. Position/duration numbers are deliberately excluded.
        overlay = shot.get('overlay') or {}
        def strings(obj):
            if isinstance(obj, str): return [obj]
            if isinstance(obj, dict): return [v for x in obj.values() for v in strings(x)]
            if isinstance(obj, list): return [v for x in obj for v in strings(x)]
            return []
        extra = set(re.findall(r'\d+(?:\.\d+)?', '\n'.join(strings(overlay)))) - known_numbers
        if extra:
            raise ValueError('画面卡片出现未核实的数字，禁止编造分项价格、尺寸或参数。')
    speech = plan.get('speechDirection')
    if speech is not None:
        if not isinstance(speech, dict) or speech.get('voice') not in {'Kore', 'Puck', 'Charon', 'Fenrir', 'Aoede'}:
            raise ValueError('编导必须选用支持的统一配音音色。')
        if not isinstance(speech.get('style'), str) or not 1 <= len(speech['style']) <= 600:
            raise ValueError('编导必须提供简洁明确的播讲要求。')
    if copy and normalize(narration) != normalize(copy):
        raise ValueError('分镜必须完整保留确认后的口播原文与顺序，可以拆镜，不能改写或遗漏。')
    if not real_only and images < 1:
        raise ValueError('非纯实拍任务必须至少安排一个 AI 场景效果镜头。')


class GeminiDirectorAdapter(ScriptPlannerProvider):
    def __init__(self, catalog_map: dict):
        self.catalog_map = catalog_map

    def visual_candidates(self, candidates: list[dict]) -> tuple[list[dict], list[dict]]:
        """Only read frames listed by the current tenant's catalog; never a path from model output."""
        visible, parts = [], []
        for candidate in candidates:
            if len(parts) >= MAX_VISUAL_CANDIDATES * 2:
                break
            asset = self.catalog_map.get(candidate['asset_id']) or {}
            frames = asset.get('keyframes') or []
            stamps = asset.get('sample_timestamps') or []
            window = asset.get('clean_window_sec') or [0, float('inf')]
            eligible = [i for i in range(len(frames)) if i < len(stamps) and window[0] <= stamps[i] <= window[1]]
            indices = list(dict.fromkeys(eligible[round(j * (len(eligible) - 1) / 3)] for j in range(4))) if eligible else []
            thumbnails, shown_stamps = [], []
            for i in indices:
                try:
                    with Image.open(Path(frames[i])) as im:
                        thumbnails.append(ImageOps.contain(im.convert('RGB'), (192, 288)))
                        shown_stamps.append(stamps[i])
                except (OSError, ValueError):
                    continue
            c = dict(candidate, visualFrameCount=len(thumbnails), visualTimestamps=shown_stamps)
            visible.append(c)
            if not thumbnails:
                continue
            canvas = Image.new('RGB', (192 * len(thumbnails), 312), '#202020')
            for i, thumb in enumerate(thumbnails):
                canvas.paste(thumb, (192 * i + (192 - thumb.width) // 2, (288 - thumb.height) // 2))
                ImageDraw.Draw(canvas).text((192 * i + 8, 291), f'{shown_stamps[i]:.2f}s', fill='white')
            buffer = io.BytesIO()
            canvas.save(buffer, format='JPEG', quality=75)
            parts.extend([
                {'text': f"素材 {candidate['asset_id']} 可用区间内均匀采样关键帧（左到右，底部为原片秒数）。标签仅供参考，以实际画面为准："},
                {'inlineData': {'mimeType': 'image/jpeg', 'data': base64.b64encode(buffer.getvalue()).decode()}},
            ])
        visible.sort(key=lambda item: not item["visualFrameCount"])
        return visible[:MAX_VISUAL_CANDIDATES], parts

    def plan_storyboard(self, topic, audience, company_name, verified_facts, candidates, ledger,
                        creative_brief=None, style_spec=None, tenant_id=None):
        key = director_key(tenant_id)
        if not key:
            raise RuntimeError('尚未配置 Gemini 编导密钥（全局或本公司），请在「配置 API Key」中填写。')
        brief, style = creative_brief or {}, style_spec or {}
        visible, image_parts = self.visual_candidates(candidates)
        system, user = build_planner_prompts(topic, audience, company_name, verified_facts, visible, brief, style)
        system += '''\n你实际负责视觉编导与选片，必须看候选关键帧，不凭文件名猜画面。
素材中看到其他公司文字、水印、包装箱、仓库杂物、遮挡主体时，不选该片。画面内容必须能证明本句口播；局部特写不能充当完整应用场景，优先选择竖屏裁切后主体仍清晰完整的片段。
没有 visualFrameCount 的素材不允许选择。禁止重复同一实拍。AI 场景是方案效果示意，不能声称是已交付案例；生图提示词必须具体对应本句的场景、构图、材质、尺度和光线，禁止文字、水印或虚构客户事实。
只有核实资料及已确认文案中的价格、尺寸可用于画面卡片，禁止把总价自行拆成单项价。不能凭空添加编号数字。
为了画面对得上口播，可以把一段长台词拆成多个短镜头；所有 narrationText 按序拼接必须与已确认口播逐字一致（只允许空白变化）。
新增执行要求：
1. 每个 real_video 必须给出 selectedStartSec、selectedEndSec，在 clean_window_sec 内选择与本句最相关的连续片段，参考 visualTimestamps 和画面，不要机械从开头截取。附 selectionReason 说明画面如何证明台词；不要把标签当作实物证明。
2. 按完整意思拆镜，不要把“多看看”“像这样”单独切一镜。信息流通常每镜2.5–5秒，关键展示可以稍长，拒绝无意义碎切和长时间拖慢。起承转合由主题决定，避免连续同景别。
3. 顶层增加 speechDirection: {"voice":"Puck|Aoede|Charon|Kore|Fenrir", "style":"整条视频统一播讲要求"}。根据视频风格、企业和受众选合适音色：Puck活泼、Aoede轻松、Charon解说、Kore坚定、Fenrir兴奋。信息流要像真人直接分享，产品介绍从容有质感，科普清楚可信；不要一律低沉播音腔。style写明语速、情绪、停顿和重音，不改写台词，全片同一音色。
4. 大部分画面 overlay 用 none；只在真正需要解释处简洁强调，不要每镜堆卡片。
最终严格输出一个 JSON 对象。'''
        parts = [{'text': user}, *image_parts]
        last_error = None
        for attempt in range(2):
            payload = {
                'systemInstruction': {'parts': [{'text': system}]},
                'contents': [{'role': 'user', 'parts': parts}],
                'generationConfig': {'responseMimeType': 'application/json', 'maxOutputTokens': MAX_OUTPUT_TOKENS,
                                     'thinkingConfig': {'thinkingLevel': 'HIGH'}},
            }
            # Conservative upper bound, not an assertion of provider billing. Account for image + thought tokens.
            upper_input = len((system + json.dumps(parts, ensure_ascii=False)).encode()) if not image_parts else len((system + user).encode()) + len(image_parts) // 2 * 2048 + 2048
            reserve = round((upper_input * INPUT_USD + MAX_OUTPUT_TOKENS * OUTPUT_USD) / 1_000_000 * USD_CNY_ESTIMATE, 4)
            if last_error and ledger.max_budget_cny > 0 and ledger.spent_cny + ledger.reserved_cny + reserve > ledger.max_budget_cny:
                raise RuntimeError(f'Gemini 分镜未通过校验：{last_error}；剩余预算不足以重新规划，未开始生图或渲染。')
            entry = ledger.reserve('2_script_plan', 'google_gemini', MODEL,
                                   sha256_id({'tenant': str(tenant_id), 'payload': payload}), reserve)
            request = urllib.request.Request(
                f'https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent',
                data=json.dumps(payload, ensure_ascii=False).encode(),
                headers={'Content-Type': 'application/json', 'x-goog-api-key': key}, method='POST')
            try:
                with urllib.request.urlopen(request, timeout=180) as response:
                    result = json.loads(response.read())
            except urllib.error.HTTPError as error:
                # No response bodies or request URLs/headers in logs (may expose credentials).
                if error.code in (400, 401, 403, 404, 429):
                    ledger.mark_failed_unbilled(entry, f'Gemini HTTP {error.code}')
                else:
                    ledger.mark_unknown_hold(entry, f'Gemini HTTP {error.code}，请核对调用后再重试')
                raise RuntimeError(f'Gemini 编导调用失败（HTTP {error.code}），请检查本公司密钥的模型权限、额度和网络。') from None
            except Exception:
                ledger.mark_unknown_hold(entry, 'Gemini 响应结果未知，已阻止相同请求自动重扣费')
                raise RuntimeError('Gemini 编导未返回明确结果，已暂停，避免重复计费。') from None
            self.last_response = result
            usage = result.get('usageMetadata') or {}
            tokens_in = int(usage.get('promptTokenCount') or 0)
            tokens_out = int(usage.get('candidatesTokenCount') or 0) + int(usage.get('thoughtsTokenCount') or 0)
            estimate = (tokens_in * INPUT_USD + tokens_out * OUTPUT_USD) / 1_000_000 * USD_CNY_ESTIMATE
            entry['cost_is_estimate'] = True
            ledger.mark_succeeded(entry, estimate if usage else reserve, tokens_in, tokens_out,
                                  '按标准 token 价格和估算汇率记账，非供应商账单；含推理 token。')
            try:
                candidate = (result.get('candidates') or [{}])[0]
                if candidate.get('finishReason') not in (None, 'STOP'):
                    raise ValueError('编导输出被截断或拦截。')
                text = ''.join(p.get('text', '') for p in candidate.get('content', {}).get('parts', []) if not p.get('thought'))
                plan = json.loads(text)
                validate_plan(plan, visible, brief, style, verified_facts)
                plan['director'] = {'provider': 'google_gemini', 'model': MODEL,
                                    'visualAssetCount': sum(c['visualFrameCount'] > 0 for c in visible),
                                    'minAiImageShots': 0 if brief.get('realFootageOnly') or style.get('presetId') == 'natural_real_shot' else 1}
                return plan
            except (ValueError, TypeError, KeyError) as error:
                last_error = str(error)
                entry['validation_error'] = last_error
                ledger.mark_succeeded(entry, estimate if usage else reserve, tokens_in, tokens_out,
                                      f'按标准 token 价格估算；分镜校验未通过：{last_error}')
                if attempt:
                    raise RuntimeError(f'Gemini 分镜未通过校验，未开始生图或渲染：{error}') from None
                parts = [{'text': user + f'\n上次分镜未通过校验：{error}。请修正并重新输出完整 JSON。'}, *image_parts]
        raise RuntimeError('Gemini 编导未生成有效分镜。')
