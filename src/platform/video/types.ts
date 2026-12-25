/**
 * NovaSite「AI 云剪」模块类型定义（支持创作方向、剪辑风格预设、配音与背景音乐管理、AI 生图配置）
 */

export type VideoProjectStatus =
  | 'draft'
  | 'queued'
  | 'running'
  | 'waiting_storyboard_review'
  | 'waiting_images'
  | 'waiting_final_review'
  | 'completed'
  | 'approved'
  | 'failed'
  | 'cancelled'

export type VideoQueuedAction =
  | 'run'
  | 'plan_only'
  | 'resume'
  | 'replan'
  | 'retry_images'
  | 'regenerate_image'
  | 'remux_audio'
  | 'force_render'
  | 'sync_catalog'

export interface VideoApprovedCopy {
  id?: string
  archetypeId?: string
  angleLabel?: string
  shortTitle?: string
  hookLine?: string
  paragraphs: string[]
  fullText: string
  charCount?: number
  shotCount?: number
  estimatedSec?: number
  recommendedStylePreset?: VideoStyleSpec['presetId']
  cover?: {
    headlineTop?: string
    headlineMain?: string
    subTag?: string
  }
  publishSummary?: string
}

export interface VideoCreativeBrief {
  creationDirection:
    | 'feed_stream'
    | 'industry_science'
    | 'pitfall_guide'
    | 'product_intro'
    | 'factory_strength'
    | 'case_showcase'
    | 'lead_generation'
  copyStyle:
    | 'expert_dry_goods'
    | 'natural_spoken'
    | 'feed_stream'
    | 'documentary'
    | 'story_narrative'
    | 'conversion_driven'
  hookType:
    | 'auto'
    | 'pain_contrast'
    | 'counter_intuitive'
    | 'scene_immersion'
    | 'direct_value'
    | 'cost_pitfall'
  targetDurationSec: number
  durationMode?: 'auto' | 'manual'
  customInstructions: string
  referenceCopy: string
  useKnowledgeBase: boolean
  realFootageOnly: boolean
  preferredCategories?: string[]
  autoNetworkVideo?: boolean
  preferredNetworkFiles?: string[]
  approvedCopy?: VideoApprovedCopy
}

export interface VideoStyleSpec {
  presetId:
    | 'feed_stream'
    | 'editorial_collage'
    | 'documentary'
    | 'knowledge_science'
    | 'premium_product'
    | 'lead_marketing'
    | 'natural_real_shot'
    | 'custom'
  pacing: 'slow' | 'standard' | 'fast'
  preferredShotDurationSec: number
  transitionType: 'mixed' | 'fade' | 'slide_left' | 'wipe_left' | 'cut'
  transitionFrames: number
  imageMotionEffect: 'depth_3d_parallax' | 'remotion_ken_burns' | 'none'
  parallaxIntensity: number
  captionFontFamily: 'sans' | 'serif' | 'rounded'
  captionFontSize: number
  captionColor: string
  captionPosition: 'lower' | 'middle_low' | 'bottom_safe'
  captionHighlightStyle: 'gold_pill' | 'underline_glow' | 'accent_text' | 'none'
  titleStyle: 'editorial_gold' | 'modern_clean' | 'minimal_pill' | 'hidden'
  coverStyle: 'oriental_frame' | 'magazine_bold' | 'clean_minimal'
  enableSvgCallouts: boolean
  enableCompareCard: boolean
  enableEndChecklist: boolean
  showBrandBadge: boolean
  studioVersion?: number
}

export interface VideoAudioSpec {
  ttsProvider?: 'edge_tts' | 'gemini_flash_lite_tts'
  geminiTtsVoice?: string
  voiceGender: 'male' | 'female'
  ttsVoice: string
  ttsRate: string
  sampleRate: number
  eqPreset: string
  voiceVolume: number
  customVoiceRelPath?: string
  bgmEnabled: boolean
  bgmTrackId: string
  bgmMode: string
  bgmRelPath: string
  bgmBaseVolume: number
  bgmAutoDucking: boolean
  bgmDuckedVolume: number
  bgmFadeInSec: number
  bgmFadeOutSec: number
  effectsEnabled?: boolean
}

export interface VideoBgmTrack {
  id: string
  title: string
  category: string
  relPath: string
  durationSec: number
  licenseStatus: 'verified_commercial' | 'demo_only' | 'tenant_uploaded'
  licenseSource: string
  isCustom?: boolean
  uploadedAt?: string
}

export interface VideoImageAIConfig {
  defaultProvider: 'hf_flux_free' | 'gemini_nano_banana'
  freeFirstStrategy: boolean
  allowPaidFallback: boolean
  maxImageBudgetCny: number
  geminiModel?: string
  geminiImageSize?: '1K' | '2K'
}

export interface VideoImageProviderStatus {
  id: 'hf_flux_free' | 'gemini_nano_banana'
  name: string
  tierLabel: string
  connected: boolean
  authMode: string
  maskedKey: string
  unitPriceLabel: string
  models: string[]
  statusNote: string
}

export interface VideoSavedPreset {
  id: string
  name: string
  createdAt: string
  creativeBrief: VideoCreativeBrief
  styleSpec: VideoStyleSpec
  audioSpec: VideoAudioSpec
  targetAudience?: string
}

export interface VideoCaptionSegment {
  text: string
  highlight?: string
  startMs: number
  endMs: number
}

export interface VideoShotSpec {
  shotId: string
  order: number
  sourceKind: 'real_video' | 'real_frame_still' | 'ai_image' | 'before_after_pair' | 'ai_video'
  narrationText: string
  highlightKeywords?: string[]
  customVoicePath?: string
  sectionTag?: string
  transitionAfter: 'fade' | 'slide_left' | 'wipe_left' | 'cut'
  realAsset?: {
    credit?: { id: string; title: string; author: string; license: string; licenseUrl: string; pageUrl: string }
    assetId: string
    readOnlyPath: string
    trimStartSec: number
    trimDurationSec?: number
    playbackRate: number
    isHdr: boolean
    orientation: 'portrait' | 'landscape'
    landscapeMode?: 'pan_scan' | 'blurred_frame' | null
  }
  aiImage?: {
    provider: 'agent_handoff' | 'external_api' | string
    role: string
    prompt: string
    afterPrompt?: string
    negativePrompt?: string
    fileName: string
    beforeFileName?: string
    afterFileName?: string
    referenceImagePath?: string
    lastProviderUsed?: string
    lastGeneratedAt?: string
    lastError?: string
    colorMatch: string
  }
  localMotion?: {
    engine: string
    cameraMove: string
    intensity: number
    sunlightSweep?: boolean
  }
  overlay?: {
    type: 'none' | 'feature_badge' | 'before_after_wipe' | 'svg_callouts' | 'checklist_card'
    badgeTitle?: string
    badgeSubtitle?: string
    beforeLabel?: string
    afterLabel?: string
    callouts?: Array<{
      label: string
      sub?: string
      xPercent: number
      yPercent: number
      appearRatio: number
    }>
    checklistTitle?: string
    checklistItems?: string[]
  }
  adMotion?: {
    kind?: string
    badge?: string
    title?: string
    items?: string[]
    ordinal?: string
    previousLabel?: string
    [key: string]: unknown
  }
  build?: {
    audioHash: string
    visualHash: string
    voRelPath: string
    voDurationSec: number
    mediaRelPath: string
    beforeMediaRelPath?: string | null
    afterMediaRelPath?: string | null
    durationFrames: number
    captions: VideoCaptionSegment[]
  }
}

export interface VideoManifestV1 {
  schemaVersion: '1.0'
  jobId: string
  revision: number
  createdAt: string
  updatedAt: string
  productionMode: string
  company: {
    slug: string
    name: string
    brandIntroOnly: boolean
    verifiedFacts: string[]
  }
  topic: {
    rawPrompt: string
    targetAudience: string
    shortTitle: string
    hookTitle: string
    publishSummary: string
    hashtags: string[]
  }
  creativeBrief?: VideoCreativeBrief
  styleSpec?: VideoStyleSpec
  outputSpec: {
    width: number
    height: number
    fps: number
    transitionFrames: number
    cover: {
      embeddedFrames: number
      exportStandalone3x4: boolean
      headlineTop: string
      headlineMain: string
      subTag: string
      bgMediaRelPath?: string
    }
  }
  audioSpec: VideoAudioSpec
  shots: VideoShotSpec[]
}

export interface VideoDeliverables {
  videoMediaId?: number | null
  coverMediaId?: number | null
  videoUrl?: string
  coverUrl?: string
  srtText?: string
  publishCopy?: string
  durationSec?: number
  sizeMb?: number
  resolution?: string
  renderedAt?: string
}

export interface VideoWorkerHealth {
  status: 'online' | 'busy' | 'offline' | 'error'
  label: string
  message: string
  workerNode?: string | null
  pid?: number | null
  lastSeenAt?: string | null
  activeProjectId?: string | null
  recentError?: string | null
}

export interface VideoCatalogItemSummary {
  asset_id: string
  rel_path: string
  category_dir: string
  product_type: string
  usable: boolean
  clean_window_sec: [number, number]
  clean_duration_sec: number
  quality_score: number
  orientation: 'portrait' | 'landscape'
  duration_sec: number
  width?: number
  height?: number
  resolution?: string
  size_mb?: number
  fps_raw?: string
  is_hdr?: boolean
  keyframe_count?: number
  has_thumbnail?: boolean
  thumbnail_url?: string
  motif_summary: string
  camera_motion: string
  color_finish: string
}

export interface VideoTenantSettings {
  tenantId: number
  sourceDir: string
  verifiedFacts: string[]
  defaultMaxBudgetCny: number
  allowPaidImageFallback: boolean
  defaultStyleSpec: VideoStyleSpec
  defaultAudioSpec: VideoAudioSpec
  imageAIConfig: VideoImageAIConfig
  savedPresets: VideoSavedPreset[]
  customBgmTracks: VideoBgmTrack[]
  catalogSummary: {
    totalAssets?: number
    usableAssets?: number
    lastSyncedAt?: string
    items?: VideoCatalogItemSummary[]
  }
  updatedAt: string
}

export interface VideoProjectRecord {
  id: string
  tenantId: number
  jobCode: string
  title: string
  shortTitle: string
  topicPrompt: string
  targetAudience: string
  productIds: number[]
  uploadedMediaIds: number[]
  status: VideoProjectStatus
  queuedAction: VideoQueuedAction | null
  forceShotId: string | null
  revision: number
  approvedRevision: number | null
  approvedBy: number | null
  approvedAt: string | null
  maxBudgetCny: number
  spentCny: number
  allowPaidImages: boolean
  requireStoryboardReview: boolean
  requireFinalReview: boolean
  creativeBrief: VideoCreativeBrief
  styleSpec: VideoStyleSpec
  audioSpec: VideoAudioSpec
  manifest: Partial<VideoManifestV1>
  workflowState: Record<string, unknown>
  deliverables: VideoDeliverables
  workerNode: string | null
  lastError: string | null
  createdAt: string
  updatedAt: string
}
