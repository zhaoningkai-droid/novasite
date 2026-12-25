"""Editing style guides pacing; hidden legacy tone/hook/manual-duration values do not govern AI."""

def duration_targets(style=None):
    style = style or {}
    target = {'feed_stream':25, 'documentary':25, 'knowledge_science':40,
              'premium_product':40, 'lead_marketing':25, 'natural_real_shot':60}.get(style.get('presetId') or 'feed_stream')
    if target is None:
        target = 25 if style.get('pacing') == 'fast' else 60 if style.get('pacing') == 'slow' else 40
    return (25,4,82,108) if target <= 28 else (60,8,205,245) if target >= 52 else (40,6,132,168)


def autonomous_voice_guide(style=None):
    preset = (style or {}).get('presetId') or 'feed_stream'
    return (f'由你结合选题、企业事实、创作方向和剪辑风格 {preset} 自主决定口语调性、前3秒开场与收尾。'
            '不同候选方案采用不同切入点，不机械套用固定钩子或统一爆款腔。'
            '信息流简洁紧凑，产品展示突出质感，科普清楚可信，纯实拍自然真实。')
