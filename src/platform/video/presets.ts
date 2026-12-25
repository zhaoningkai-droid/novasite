/**
 * NovaSite「AI 云剪」统一创作方向、剪辑风格预设、音色与音乐元数据定义
 * 所有预设均映射到底层真实 Python 预处理与 Remotion 渲染参数，绝非仅替换名称。
 */

import type {
  VideoAudioSpec,
  VideoBgmTrack,
  VideoCreativeBrief,
  VideoImageAIConfig,
  VideoStyleSpec,
} from './types'

export const CREATION_DIRECTIONS = [
  { id: 'feed_stream', label: '信息流文案', desc: '' },
  { id: 'product_intro', label: '产品介绍', desc: '' },
  { id: 'industry_science', label: '行业科普', desc: '' },
] as const

export const COPY_STYLES = [
  { id: 'feed_stream', label: '信息流爆款', desc: '零寒暄直抛争议/价格悬念/痛点，7-13字短句拍点，结尾低门槛互动' },
  { id: 'expert_dry_goods', label: '专业干货', desc: '结论先行、条理清晰、给足可执行的搭配标准' },
  { id: 'natural_spoken', label: '自然口语', desc: '像老师傅面对面聊天，接地气、不端着、无书面套话' },
  { id: 'story_narrative', label: '故事叙述', desc: '从业主真实装修/选材场景切入，层层递进解决难题' },
  { id: 'conversion_driven', label: '营销转化', desc: '节奏紧凑、直指成本与效率优势，结尾清晰引导咨询' },
] as const

export const HOOK_TYPES = [
  { id: 'auto', label: 'AI 按选题智能定钩子（推荐）', desc: '按每套视角自动匹配反问、泼冷水大实话、算账悬念或现场反差，杜绝开头千篇一律' },
  { id: 'pain_contrast', label: '翻车反差开场', desc: '直指常见错误做法与理想落地效果的强烈反差' },
  { id: 'counter_intuitive', label: '反常识大实话', desc: '打破外行惯性误区，说出一句内行人才敢讲的实在话' },
  { id: 'scene_immersion', label: '实景代入开场', desc: '直接把观众带入庭院/厂房/工程现场的具体画面' },
  { id: 'direct_value', label: '开门见山给结论', desc: '第一句直接给出核心判断准绳，零废话留人' },
  { id: 'cost_pitfall', label: '算账省钱避坑', desc: '从报价猫腻与预算花在刀刃上切入，吸引准采购客户' },
] as const

export const DURATION_OPTIONS = [
  {
    sec: 25,
    shots: 8,
    charRange: [88, 152] as const,
    label: '18~34 秒（智能快节奏）',
    desc: '信息流爆款、产品展示、营销获客（7~11 个快切短镜）',
  },
  {
    sec: 40,
    shots: 10,
    charRange: [120, 185] as const,
    label: '28~45 秒（深度拆解）',
    desc: '行业科普、采购避坑、选型对比（8~12 个快切镜头）',
  },
  {
    sec: 60,
    shots: 13,
    charRange: [160, 235] as const,
    label: '40~60 秒（全景实录）',
    desc: '工厂实力、完整案例复盘（10~15 个快切镜头）',
  },
] as const

export const RECOMMENDED_DURATION_BY_DIRECTION: Record<
  VideoCreativeBrief['creationDirection'],
  25 | 40 | 60
> = {
  feed_stream: 25,
  industry_science: 40,
  pitfall_guide: 40,
  product_intro: 25,
  factory_strength: 60,
  case_showcase: 60,
  lead_generation: 25,
}

export function getRecommendedDurationForDirection(
  direction: VideoCreativeBrief['creationDirection'],
): 25 | 40 | 60 {
  return RECOMMENDED_DURATION_BY_DIRECTION[direction] ?? 40
}

export function getRecommendedCharRange(targetDurationSec: number): readonly [number, number] {
  if (targetDurationSec <= 30) return [88, 152]
  if (targetDurationSec >= 52) return [160, 235]
  return [120, 185]
}

export const EDITING_STYLE_PRESETS: Record<
  string,
  { name: string; badge: string; desc: string; spec: VideoStyleSpec }
> = {
  feed_stream: {
    name: '信息流剪辑',
    badge: '爆款留存',
    desc: '按选题自动切换 4 套视觉皮肤（辩论红金/蓝图算账/宣纸古铜/工厂硬核）+ 5 种不重样分镜构图（上下双倍分屏/画中画特写/三连跳切/虚化相框）+ 6 帧混搭快切与动态 PK 投票条',
    spec: {
      presetId: 'feed_stream',
      pacing: 'fast',
      preferredShotDurationSec: 2.8,
      transitionType: 'mixed',
      transitionFrames: 6,
      imageMotionEffect: 'depth_3d_parallax',
      parallaxIntensity: 0.42,
      captionFontFamily: 'sans',
      captionFontSize: 47,
      captionColor: '#FFFFFF',
      captionPosition: 'lower',
      captionHighlightStyle: 'accent_text',
      titleStyle: 'modern_clean',
      coverStyle: 'magazine_bold',
      enableSvgCallouts: true,
      enableCompareCard: true,
      enableEndChecklist: true,
      showBrandBadge: false,
    },
  },
  editorial_collage: {
    name: '杂志画报 · 撕纸拼贴',
    badge: '高定视觉质感',
    desc: '米白画报边框 + SVG 撕纸贴纸标题条 + 3帧胶片快门闪白转场与快门音效 + 衬线暖金字幕，高定大片感拉满',
    spec: {
      presetId: 'editorial_collage',
      pacing: 'fast',
      preferredShotDurationSec: 3.6,
      transitionType: 'cut',
      transitionFrames: 0,
      imageMotionEffect: 'depth_3d_parallax',
      parallaxIntensity: 0.44,
      captionFontFamily: 'serif',
      captionFontSize: 48,
      captionColor: '#FFFFFF',
      captionPosition: 'lower',
      captionHighlightStyle: 'accent_text',
      titleStyle: 'editorial_gold',
      coverStyle: 'magazine_bold',
      enableSvgCallouts: true,
      enableCompareCard: true,
      enableEndChecklist: true,
      showBrandBadge: false,
    },
  },
  knowledge_science: {
    name: '行业知识科普',
    badge: '高完播收藏',
    desc: '标准紧凑节奏、大号清晰黑体字幕、完整开启 SVG 指示线拆解 + 对比卡 + 片尾口诀清单卡',
    spec: {
      presetId: 'knowledge_science',
      pacing: 'standard',
      preferredShotDurationSec: 6.0,
      transitionType: 'mixed',
      transitionFrames: 12,
      imageMotionEffect: 'depth_3d_parallax',
      parallaxIntensity: 0.42,
      captionFontFamily: 'sans',
      captionFontSize: 46,
      captionColor: '#FFFFFF',
      captionPosition: 'lower',
      captionHighlightStyle: 'gold_pill',
      titleStyle: 'modern_clean',
      coverStyle: 'magazine_bold',
      enableSvgCallouts: true,
      enableCompareCard: true,
      enableEndChecklist: true,
      showBrandBadge: true,
    },
  },
  premium_product: {
    name: '高端产品展示',
    badge: '极简大片感',
    desc: '慢速丝滑镜头、高立体景深视差、极简无底框发光字幕，关闭繁杂指示线，专注展示器物细节',
    spec: {
      presetId: 'premium_product',
      pacing: 'slow',
      preferredShotDurationSec: 6.5,
      transitionType: 'fade',
      transitionFrames: 18,
      imageMotionEffect: 'depth_3d_parallax',
      parallaxIntensity: 0.48,
      captionFontFamily: 'serif',
      captionFontSize: 40,
      captionColor: '#FFFFFF',
      captionPosition: 'bottom_safe',
      captionHighlightStyle: 'accent_text',
      titleStyle: 'minimal_pill',
      coverStyle: 'clean_minimal',
      enableSvgCallouts: false,
      enableCompareCard: false,
      enableEndChecklist: false,
      showBrandBadge: true,
    },
  },
  lead_marketing: {
    name: '营销获客',
    badge: '强转化询盘',
    desc: '快节奏剪辑、高频滑屏/擦除转场、醒目大字高亮、强化前后痛点对比与片尾一站式采购行动卡',
    spec: {
      presetId: 'lead_marketing',
      pacing: 'fast',
      preferredShotDurationSec: 5.0,
      transitionType: 'slide_left',
      transitionFrames: 9,
      imageMotionEffect: 'depth_3d_parallax',
      parallaxIntensity: 0.45,
      captionFontFamily: 'sans',
      captionFontSize: 48,
      captionColor: '#FFFFFF',
      captionPosition: 'middle_low',
      captionHighlightStyle: 'gold_pill',
      titleStyle: 'modern_clean',
      coverStyle: 'magazine_bold',
      enableSvgCallouts: true,
      enableCompareCard: true,
      enableEndChecklist: true,
      showBrandBadge: true,
    },
  },
  natural_real_shot: {
    name: '自然实拍展示',
    badge: '纯实拍零生图',
    desc: '100% 使用真实实拍素材（默认不生 AI 图）、干净硬切与微叠化、小字号底部字幕不挡实物画面',
    spec: {
      presetId: 'natural_real_shot',
      pacing: 'standard',
      preferredShotDurationSec: 5.8,
      transitionType: 'cut',
      transitionFrames: 0,
      imageMotionEffect: 'remotion_ken_burns',
      parallaxIntensity: 0.22,
      captionFontFamily: 'sans',
      captionFontSize: 38,
      captionColor: '#FFFFFF',
      captionPosition: 'bottom_safe',
      captionHighlightStyle: 'underline_glow',
      titleStyle: 'minimal_pill',
      coverStyle: 'clean_minimal',
      enableSvgCallouts: false,
      enableCompareCard: false,
      enableEndChecklist: false,
      showBrandBadge: false,
    },
  },
  custom: {
    name: '自定义风格',
    badge: '全参数可控',
    desc: '自由调节节奏、转场、3D视差、字幕样式、封面版式与叠加动效组件，并可保存为企业预设',
    spec: {
      presetId: 'custom',
      pacing: 'standard',
      preferredShotDurationSec: 6.0,
      transitionType: 'mixed',
      transitionFrames: 12,
      imageMotionEffect: 'depth_3d_parallax',
      parallaxIntensity: 0.42,
      captionFontFamily: 'sans',
      captionFontSize: 44,
      captionColor: '#FFFFFF',
      captionPosition: 'lower',
      captionHighlightStyle: 'gold_pill',
      titleStyle: 'editorial_gold',
      coverStyle: 'oriental_frame',
      enableSvgCallouts: true,
      enableCompareCard: true,
      enableEndChecklist: true,
      showBrandBadge: true,
    },
  },
}

export const TTS_VOICE_OPTIONS = [
  {
    id: 'zh-CN-YunjianNeural',
    name: '云剑（浑厚纪录片男声）',
    gender: 'male' as const,
    styleTag: '沉稳质感 · 默认推荐',
    sampleText: '源头实体工厂实拍，每一处纹样层次都经得起近距离细看。',
  },
  {
    id: 'zh-CN-YunxiNeural',
    name: '云希（自然亲切男声）',
    gender: 'male' as const,
    styleTag: '口语干货 · 接地气',
    sampleText: '很多业主第一次选砖雕容易把尺寸配小，今天教你一套实用口诀。',
  },
  {
    id: 'zh-CN-YunyangNeural',
    name: '云扬（稳重专业男声）',
    gender: 'male' as const,
    styleTag: '商务端庄 · 企业介绍',
    sampleText: '专注古建构件生产多年，百款常备现货支持门楼影壁一站式采购。',
  },
  {
    id: 'zh-CN-XiaoxiaoNeural',
    name: '晓晓（温暖知性女声）',
    gender: 'female' as const,
    styleTag: '庭院美学 · 柔和讲解',
    sampleText: '一面素雅白墙嵌上青砖漏窗，光影透过竹叶，江南园林的意境就出来了。',
  },
  {
    id: 'zh-CN-XiaoyiNeural',
    name: '晓伊（清脆干练女声）',
    gender: 'female' as const,
    styleTag: '快节奏科普 · 活力种草',
    sampleText: '记住这三个选配要点，不花冤枉钱也能装出大气耐看的庭院效果。',
  },
]

export const EQ_PRESET_OPTIONS = [
  { id: 'documentary_warm_v1', label: '纪录片温暖低频增益（推荐）' },
  { id: 'clear_bright', label: '通透清晰人声增强（适合快节奏科普）' },
  { id: 'none', label: '原声直出（无均衡器修饰）' },
] as const

export const BUILTIN_BGM_TRACKS: VideoBgmTrack[] = [
  {
    id: 'bgm_claude_immersive',
    title: '东方雅韵 · 沉浸古琴氛围',
    category: '纪录片/国风',
    relPath: 'bgm/bgm_claude_immersive.mp3',
    durationSec: 152.2,
    licenseStatus: 'verified_commercial',
    licenseSource: '本地程序合成免版税原创氛围音轨（可正式商用发布）',
    isCustom: false,
  },
  {
    id: 'bgm_dexin_fixed',
    title: '青砖黛瓦 · 沉稳匠心器乐',
    category: '纪录片/国风',
    relPath: 'bgm/bgm_dexin_fixed.mp3',
    durationSec: 182.1,
    licenseStatus: 'verified_commercial',
    licenseSource: '本地免版税纯器乐背景音乐库（可正式商用发布）',
    isCustom: false,
  },
  {
    id: 'bgm_urban',
    title: '现代知性 · 专业干货轻节拍',
    category: '行业科普/商务',
    relPath: 'bgm/bgm_urban.mp3',
    durationSec: 288.7,
    licenseStatus: 'verified_commercial',
    licenseSource: '本地免版税现代商务纯音乐库（可正式商用发布）',
    isCustom: false,
  },
  {
    id: 'bgm_guofeng_epic',
    title: '山河气象 · 实体大厂实力叙事',
    category: '工厂实力/大气',
    relPath: 'bgm/bgm_guofeng_epic.mp3',
    durationSec: 96.5,
    licenseStatus: 'verified_commercial',
    licenseSource: '本地免版税大气国风纯音乐库（可正式商用发布）',
    isCustom: false,
  },
  {
    id: 'bgm_sports',
    title: '明快律动 · 爆款产品快剪节拍',
    category: '营销获客/快节奏',
    relPath: 'bgm/bgm_sports.mp3',
    durationSec: 96.4,
    licenseStatus: 'verified_commercial',
    licenseSource: '本地免版税动感节奏纯音乐库（可正式商用发布）',
    isCustom: false,
  },
  {
    id: 'bgm_tianruoyouqing_dj',
    title: '经典怀旧 · 卡点展示 DJ 版',
    category: '营销获客/快节奏',
    relPath: 'bgm/bgm_tianruoyouqing_dj.mp3',
    durationSec: 150.5,
    licenseStatus: 'demo_only',
    licenseSource: '历史测试演示曲目（仅限内部样片预览，正式外发请切换免版税曲目或上传企业自有授权音乐）',
    isCustom: false,
  },
]

export function getDefaultCreativeBrief(): VideoCreativeBrief {
  return {
    creationDirection: 'feed_stream',
    copyStyle: 'feed_stream',
    hookType: 'auto',
    targetDurationSec: 25,
    durationMode: 'auto',
    customInstructions: '',
    referenceCopy: '',
    useKnowledgeBase: true,
    realFootageOnly: false,
  }
}

export function getDefaultStyleSpec(): VideoStyleSpec {
  return structuredClone(EDITING_STYLE_PRESETS.feed_stream.spec)
}

export function getDefaultAudioSpec(): VideoAudioSpec {
  return {
    ttsProvider: 'edge_tts',
    geminiTtsVoice: 'Kore',
    voiceGender: 'male',
    ttsVoice: 'zh-CN-YunjianNeural',
    ttsRate: '+4%',
    sampleRate: 48000,
    eqPreset: 'documentary_warm_v1',
    voiceVolume: 1.0,
    customVoiceRelPath: '',
    bgmEnabled: true,
    bgmTrackId: 'bgm_sports',
    bgmMode: 'narration_immersive',
    bgmRelPath: 'bgm/bgm_sports.mp3',
    bgmBaseVolume: 0.22,
    bgmAutoDucking: true,
    bgmDuckedVolume: 0.085,
    bgmFadeInSec: 0.4,
    bgmFadeOutSec: 0.8,
  }
}

export function getDefaultImageAIConfig(): VideoImageAIConfig {
  return {
    defaultProvider: 'hf_flux_free',
    freeFirstStrategy: true,
    allowPaidFallback: false,
    maxImageBudgetCny: 1.0,
    geminiModel: 'gemini-nano-banana-3',
    geminiImageSize: '1K',
  }
}

/** Approximate duration follows the editing style; old manual duration settings are ignored. */
export function getRecommendedDurationForStyle(style: Partial<VideoStyleSpec>): number {
  const durations: Record<string, number> = {
    feed_stream: 25, documentary: 25, knowledge_science: 40,
    premium_product: 40, lead_marketing: 25, natural_real_shot: 60,
  }
  return durations[style.presetId || 'feed_stream']
    ?? (style.pacing === 'fast' ? 25 : String(style.pacing) === 'slow' ? 60 : 40)
}

export function getEditingStyleForDirection(direction: VideoCreativeBrief['creationDirection']): VideoStyleSpec {
  const preset = direction === 'product_intro' ? 'premium_product'
    : direction === 'industry_science' ? 'knowledge_science' : 'feed_stream'
  return { ...structuredClone(EDITING_STYLE_PRESETS[preset].spec), transitionType: 'mixed' }
}
