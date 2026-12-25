"""Internal performance direction; no additional creation form fields or shared preferences."""
from __future__ import annotations

VOICES = {'Kore', 'Puck', 'Charon', 'Fenrir', 'Aoede'}
PERFORMANCES = {
    'feed_stream': ('Puck', '自然有交流感的普通话，像对一个人分享亲身发现。开头直接、有吸引力，中段轻快清晰，关键信息重读，句尾自然收住。不要喊叫、不要夸张叫卖、不要刻意压低声音。'),
    'lead_gen': ('Puck', '真诚利落的普通话，先把问题讲明白再给建议，有行动感但不喊麦，不用促销播音腔。'),
    'premium_product': ('Aoede', '从容、细腻、有质感的普通话产品介绍。语速舒展，细节处稍停，避免气声过多和故作低沉，保持亲近可信。'),
    'knowledge_science': ('Charon', '清楚可信的普通话解释，像懂行的人给朋友讲明白。概念和因果关系适当重读，句间自然停顿，不用新闻播报腔。'),
    'natural_real_shot': ('Aoede', '轻松亲近的普通话实景分享，像带朋友现场参观，节奏自然，避免广告腔和夸张表演。'),
}


def directed_audio_spec(audio_spec: dict, style: dict, direction: dict | None = None) -> dict:
    """Apply one performance to the whole film, without mutating saved company voice/music."""
    result = dict(audio_spec)
    if result.get('ttsProvider') != 'gemini_flash_lite_tts':
        return result
    voice, performance = PERFORMANCES.get(style.get('presetId'), ('Kore', '自然、清晰、真诚的普通话口播，按语义停顿，避免机械朗读和过度表演。'))
    direction = direction if isinstance(direction, dict) else {}
    result['geminiTtsVoice'] = direction.get('voice') if direction.get('voice') in VOICES else voice
    chosen_style = direction.get('style')
    if isinstance(chosen_style, str) and chosen_style.strip():
        performance = chosen_style.strip()[:600]
    result['speechStyle'] = performance + ' 严格朗读所提供的原文，不增删文字；保持全片统一音色和说话人格。'
    # Let the speech model perform tempo naturally, instead of speeding up every render.
    result['ttsRate'] = '+0%'
    result['eqPreset'] = 'natural'
    return result
