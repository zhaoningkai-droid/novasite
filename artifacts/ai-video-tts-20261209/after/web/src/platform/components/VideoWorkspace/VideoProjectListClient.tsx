'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BookmarkPlus,
  Clapperboard,
  Download,
  ExternalLink,
  FileText,
  ImagePlus,
  Play,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import type { WorkspaceCompany } from '@/platform/workspace'
import {
  COPY_STYLES,
  CREATION_DIRECTIONS,
  DURATION_OPTIONS,
  EDITING_STYLE_PRESETS,
  getDefaultAudioSpec,
  getDefaultCreativeBrief,
  getDefaultStyleSpec,
  getRecommendedDurationForDirection,
  HOOK_TYPES,
} from '@/platform/video/presets'
import type {
  VideoApprovedCopy,
  VideoAudioSpec,
  VideoBgmTrack,
  VideoCreativeBrief,
  VideoProjectRecord,
  VideoSavedPreset,
  VideoStyleSpec,
  VideoTenantSettings,
  VideoWorkerHealth,
} from '@/platform/video/types'
import { showWorkspaceError } from '../TransientNotice/WorkspaceFeedback'
import { VideoAudioConfigPanel, VideoStyleConfigPanel } from './StyleAndAudioControls'
import { fetchVideoJSON, formatDateTime, getStatusMeta, useVideoNotice } from './status-helpers'
import './video-workspace.css'

type ProductOption = { id: number; title: string; summary: string }
type UploadedFootageItem = { name: string; path: string; sizeMb: number; updatedAt: string }

type ProjectsResponse = {
  projects: VideoProjectRecord[]
  settings: VideoTenantSettings
  bgmTracks: VideoBgmTrack[]
  products: ProductOption[]
  knowledgeChunkCount: number
  uploadedFootage: UploadedFootageItem[]
  workerStatus?: VideoWorkerHealth
}

export function VideoProjectListClient({ company }: { company: WorkspaceCompany }) {
  const router = useRouter()
  const { notice, showSuccess } = useVideoNotice()
  const baseApi = `/api/workspace/${encodeURIComponent(company.slug)}/video`
  const baseRoute = `/workspace/${encodeURIComponent(company.slug)}/video`

  const [loading, setLoading] = useState(true)
  const [projects, setProjects] = useState<VideoProjectRecord[]>([])
  const [settings, setSettings] = useState<VideoTenantSettings | null>(null)
  const [bgmTracks, setBgmTracks] = useState<VideoBgmTrack[]>([])
  const [products, setProducts] = useState<ProductOption[]>([])
  const [knowledgeChunkCount, setKnowledgeChunkCount] = useState(0)
  const [uploadedFootage, setUploadedFootage] = useState<UploadedFootageItem[]>([])
  const [workerStatus, setWorkerStatus] = useState<VideoWorkerHealth | null>(null)
  const [viewingCopyProject, setViewingCopyProject] = useState<VideoProjectRecord | null>(null)

  const [query, setQuery] = useState('')
  const [filterGroup, setFilterGroup] = useState<
    'all' | 'active' | 'waiting' | 'ready' | 'approved'
  >('all')

  // 向导式创建工作流状态
  const [creatorOpen, setCreatorOpen] = useState(false)
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1)
  const [creating, setCreating] = useState(false)
  const [uploadingClip, setUploadingClip] = useState(false)
  const [presetNameInput, setPresetNameInput] = useState('')

  const [topicPrompt, setTopicPrompt] = useState('')
  const [targetAudience, setTargetAudience] = useState('别墅业主、民宿主、设计师与工程采购方')
  const [selectedProducts, setSelectedProducts] = useState<number[]>([])
  const [creativeBrief, setCreativeBrief] = useState<VideoCreativeBrief>(getDefaultCreativeBrief)
  const [styleSpec, setStyleSpec] = useState<VideoStyleSpec>(getDefaultStyleSpec)
  const [audioSpec, setAudioSpec] = useState<VideoAudioSpec>(getDefaultAudioSpec)
  const [maxBudgetCny, setMaxBudgetCny] = useState('2.0')
  const [allowPaidImages, setAllowPaidImages] = useState(false)
  const [requireFinalReview, setRequireFinalReview] = useState(true)

  // DeepSeek-V4.1-Flash 独立文案生成与定稿状态（先生成确认文案 -> 再选剪辑风格）
  const [copyLoading, setCopyLoading] = useState(false)
  const [copyModelLabel, setCopyModelLabel] = useState('deepseek-flash')
  const [copyElapsedSec, setCopyElapsedSec] = useState<number | null>(null)
  const [copyVariants, setCopyVariants] = useState<VideoApprovedCopy[]>([])
  const [selectedVariantId, setSelectedVariantId] = useState<string>('')
  const [draftShortTitle, setDraftShortTitle] = useState('')
  const [draftCopyText, setDraftCopyText] = useState('')
  const [draftAngleLabel, setDraftAngleLabel] = useState('')
  const [draftRecommendedStyle, setDraftRecommendedStyle] =
    useState<VideoStyleSpec['presetId']>('feed_stream')
  const [seenHooks, setSeenHooks] = useState<string[]>([])
  const [seenArchetypes, setSeenArchetypes] = useState<string[]>([])
  const [userTouchedStyle, setUserTouchedStyle] = useState(false)

  const quickFileInputRef = useRef<HTMLInputElement>(null)

  const loadData = useCallback(async () => {
    const res = await fetchVideoJSON<ProjectsResponse>(
      `${baseApi}/projects?q=${encodeURIComponent(query)}`,
    )
    setProjects(res.projects)
    setSettings(res.settings)
    setBgmTracks(res.bgmTracks || [])
    setProducts(res.products)
    setKnowledgeChunkCount(res.knowledgeChunkCount)
    setUploadedFootage(res.uploadedFootage)
    if (res.workerStatus) setWorkerStatus(res.workerStatus)
    setLoading(false)
  }, [baseApi, query])

  useEffect(() => {
    const delay = query ? 150 : 0
    const t = setTimeout(() => {
      void loadData().catch((err: Error) => {
        showWorkspaceError(err.message)
        setLoading(false)
      })
    }, delay)
    return () => clearTimeout(t)
  }, [loadData, query])

  useEffect(() => {
    const hasRunning = projects.some((p) => p.status === 'queued' || p.status === 'running')
    if (!hasRunning) return
    const timer = setInterval(() => {
      void loadData().catch(() => {})
    }, 4000)
    return () => clearInterval(timer)
  }, [projects, loadData])

  const openCreator = () => {
    if (settings) {
      setStyleSpec(structuredClone(settings.defaultStyleSpec || getDefaultStyleSpec()))
      setAudioSpec(structuredClone(settings.defaultAudioSpec || getDefaultAudioSpec()))
      setMaxBudgetCny(String(settings.defaultMaxBudgetCny ?? 2.0))
      setAllowPaidImages(Boolean(settings.allowPaidImageFallback))
    }
    setWizardStep(1)
    setCreatorOpen(true)
  }

  const applySavedPreset = (presetId: string) => {
    const found = settings?.savedPresets?.find((p) => p.id === presetId)
    if (!found) return
    setCreativeBrief(structuredClone(found.creativeBrief))
    setStyleSpec(structuredClone(found.styleSpec))
    setAudioSpec(structuredClone(found.audioSpec))
    if (found.targetAudience) setTargetAudience(found.targetAudience)
    showSuccess(`已一键套用常用创作模板「${found.name}」`)
  }

  const saveCurrentAsPreset = async () => {
    const name = presetNameInput.trim()
    if (!name) {
      showWorkspaceError('请输入要保存的常用配置模板名称（如：行业科普干货模板）。')
      return
    }
    try {
      const nextPreset: VideoSavedPreset = {
        id: `preset_${Date.now()}`,
        name,
        createdAt: new Date().toISOString(),
        creativeBrief,
        styleSpec,
        audioSpec,
        targetAudience,
      }
      const nextList = [nextPreset, ...(settings?.savedPresets || [])].slice(0, 20)
      const res = await fetchVideoJSON<{ settings: VideoTenantSettings }>(`${baseApi}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ savedPresets: nextList }),
      })
      setSettings(res.settings)
      setPresetNameInput('')
      showSuccess(`已保存为本企业常用模板「${name}」，下次新建可直接套用`)
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '保存模板失败')
    }
  }

  const toggleProduct = (id: number) => {
    setSelectedProducts((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const handleQuickUpload = async (file?: File | null) => {
    if (!file) return
    setUploadingClip(true)
    try {
      const form = new FormData()
      form.append('file', file)
      const res = await fetchVideoJSON<{ uploadedFootage: UploadedFootageItem[] }>(
        `${baseApi}/settings`,
        { method: 'POST', body: form },
      )
      setUploadedFootage(res.uploadedFootage)
      showSuccess(`已上传实拍素材：${file.name}`)
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '素材上传失败')
    } finally {
      setUploadingClip(false)
      if (quickFileInputRef.current) quickFileInputRef.current.value = ''
    }
  }

  const selectCopyVariant = useCallback(
    (v: VideoApprovedCopy, autoSyncRecommendedStyle = true) => {
      setSelectedVariantId(v.id || '')
      setDraftShortTitle(v.shortTitle || '')
      setDraftAngleLabel(v.angleLabel || '')
      const text =
        v.paragraphs && v.paragraphs.length > 0 ? v.paragraphs.join('\n') : v.fullText || ''
      setDraftCopyText(text)
      const recPreset = (v.recommendedStylePreset || 'feed_stream') as VideoStyleSpec['presetId']
      setDraftRecommendedStyle(recPreset)
      if (autoSyncRecommendedStyle && !userTouchedStyle && EDITING_STYLE_PRESETS[recPreset]) {
        setStyleSpec(structuredClone(EDITING_STYLE_PRESETS[recPreset].spec))
      }
    },
    [userTouchedStyle],
  )

  const generateCopyDrafts = async (isRefreshBatch = false) => {
    if (!topicPrompt.trim()) {
      setWizardStep(1)
      showWorkspaceError('请先填写视频选题或核心表达内容，再生成 AI 文案。')
      return
    }
    setWizardStep(2)
    setCopyLoading(true)
    try {
      const res = await fetchVideoJSON<{
        ok: boolean
        model?: string
        elapsedSec?: number
        variants?: VideoApprovedCopy[]
      }>(`${baseApi}/copy-draft`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicPrompt: topicPrompt.trim(),
          targetAudience: targetAudience.trim(),
          productIds: selectedProducts,
          creativeBrief,
          variantCount: 3,
          excludeHooks: isRefreshBatch ? seenHooks : [],
          excludeArchetypes: isRefreshBatch ? seenArchetypes : [],
        }),
      })

      const list = Array.isArray(res.variants) ? res.variants : []
      if (res.model) setCopyModelLabel(res.model)
      if (typeof res.elapsedSec === 'number') setCopyElapsedSec(res.elapsedSec)
      setCopyVariants(list)

      if (list.length > 0) {
        selectCopyVariant(list[0], true)
        setSeenHooks((prev) =>
          Array.from(
            new Set([
              ...prev,
              ...list.map((x) => x.hookLine || x.paragraphs?.[0] || '').filter(Boolean),
            ]),
          ).slice(-18),
        )
        setSeenArchetypes((prev) =>
          Array.from(new Set([...prev, ...list.map((x) => x.archetypeId || '').filter(Boolean)])).slice(
            -12,
          ),
        )
        showSuccess(
          isRefreshBatch
            ? '已为您避开前序套路，重新生成 3 套全新切入角度的文案'
            : 'DeepSeek 4.1-Flash 已生成 3 套不同角度文案，请挑选或微调后再选剪辑风格',
        )
      }
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : 'AI 文案生成失败')
    } finally {
      setCopyLoading(false)
    }
  }

  const buildApprovedCopyPayload = (): VideoApprovedCopy | undefined => {
    const cleanedLines = draftCopyText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
    if (cleanedLines.length === 0) return undefined
    const matched = copyVariants.find((v) => v.id === selectedVariantId)
    const full = cleanedLines.join('\n')
    const pureChars = (full.match(/[\u4e00-\u9fa5a-zA-Z0-9]/g) || []).length
    return {
      ...(matched || {}),
      angleLabel: draftAngleLabel || matched?.angleLabel || '选定定稿文案',
      shortTitle: draftShortTitle.trim() || matched?.shortTitle || '',
      hookLine: cleanedLines[0],
      paragraphs: cleanedLines,
      fullText: full,
      charCount: pureChars,
      shotCount: cleanedLines.length,
      estimatedSec: Math.round((pureChars / 4.6) * 10) / 10,
      recommendedStylePreset: draftRecommendedStyle,
    }
  }

  const submitNewProject = async (initialAction: 'plan_only' | 'run') => {
    if (!topicPrompt.trim()) {
      setWizardStep(1)
      showWorkspaceError('请先在第 1 步填写视频主题或核心表达方向。')
      return
    }
    const approvedCopy = buildApprovedCopyPayload()
    const nextBrief: VideoCreativeBrief = {
      ...creativeBrief,
      ...(approvedCopy ? { approvedCopy } : {}),
    }
    setCreating(true)
    try {
      const res = await fetchVideoJSON<{ item: VideoProjectRecord }>(`${baseApi}/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: approvedCopy?.shortTitle || undefined,
          topicPrompt: topicPrompt.trim(),
          targetAudience: targetAudience.trim(),
          productIds: selectedProducts,
          maxBudgetCny: Number(maxBudgetCny || 0),
          allowPaidImages,
          requireStoryboardReview: initialAction === 'plan_only',
          requireFinalReview,
          initialAction,
          creativeBrief: nextBrief,
          styleSpec,
          audioSpec,
        }),
      })
      showSuccess(
        initialAction === 'plan_only'
          ? '正在按选定文案与剪辑风格排布分镜选片，稍后可预览微调'
          : approvedCopy
            ? '已锁定您的定稿文案与剪辑风格，正在自动匹配素材并合成视频'
            : '全自动视频生产已启动，正在自动生成文案、匹配素材并补齐画面',
      )
      setCreatorOpen(false)
      router.push(`${baseRoute}/${res.item.id}`)
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '创建任务失败')
      setCreating(false)
    }
  }

  const filteredProjects = projects.filter((p) => {
    if (filterGroup === 'active') return p.status === 'queued' || p.status === 'running'
    if (filterGroup === 'waiting') {
      return (
        p.status === 'waiting_storyboard_review' ||
        p.status === 'waiting_images' ||
        p.status === 'failed'
      )
    }
    if (filterGroup === 'ready') {
      return p.status === 'waiting_final_review' || p.status === 'completed'
    }
    if (filterGroup === 'approved') return p.status === 'approved'
    return true
  })

  const usableAssetCount = (settings?.catalogSummary.usableAssets || 0) + uploadedFootage.length
  const completedCount = projects.filter((p) =>
    ['waiting_final_review', 'completed', 'approved'].includes(p.status),
  ).length
  const approvedCount = projects.filter((p) => p.status === 'approved').length

  return (
    <div className="video-workspace">
      {notice && (
        <div className="vw-alert vw-alert--success" role="status">
          {notice}
        </div>
      )}

      <div className="video-workspace__topbar">
        <div className="video-workspace__title-group">
          <h1>
            <Clapperboard size={22} />
            AI 云剪 · {company.name}
          </h1>
          <p>
            可配置行业文案创作 · 6 套真实剪辑风格预设 · 男女音色与免版税音乐库 · 自动 AI 生图补缺与租户隔离
          </p>
        </div>
        <div className="video-workspace__actions">
          {workerStatus && (
            <span
              className={`vw-badge ${
                workerStatus.status === 'online'
                  ? 'vw-badge--success'
                  : workerStatus.status === 'busy'
                    ? 'vw-badge--info'
                    : workerStatus.status === 'error'
                      ? 'vw-badge--danger'
                      : 'vw-badge--neutral'
              }`}
              title={`${workerStatus.message}${workerStatus.recentError ? `\n最近日志：${workerStatus.recentError}` : ''}`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px' }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background:
                    workerStatus.status === 'online'
                      ? '#16a34a'
                      : workerStatus.status === 'busy'
                        ? '#2563eb'
                        : workerStatus.status === 'error'
                          ? '#dc2626'
                          : '#94a3b8',
                  display: 'inline-block',
                }}
              />
              {workerStatus.label}
            </span>
          )}
          <button className="vw-btn" onClick={() => void loadData()} type="button">
            <RefreshCw size={15} />
            刷新
          </button>
          <Link className="vw-btn" href={`${baseRoute}/image-ai`}>
            <ImagePlus size={15} />
            模型配置
          </Link>
          <Link className="vw-btn" href={`${baseRoute}/materials`}>
            <SlidersHorizontal size={15} />
            实拍素材与默认配置
          </Link>
          <button
            className="vw-btn vw-btn--primary"
            onClick={() => (creatorOpen ? setCreatorOpen(false) : openCreator())}
            type="button"
          >
            {creatorOpen ? <X size={16} /> : <Plus size={16} />}
            {creatorOpen ? '收起创建工作台' : '新建视频任务'}
          </button>
        </div>
      </div>

      {/* 全宽分步视频创作工作台（替代原狭小弹窗，完整覆盖 10 步闭环与常用模板套用） */}
      {creatorOpen && (
        <div className="vw-card" style={{ border: '1.5px solid #9bb5ff', background: '#fcfdff' }}>
          <div className="vw-card__header">
            <div>
              <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Sparkles size={18} color="#2860ed" />
                新建 AI 视频任务向导（DeepSeek 4.1-Flash 先定文案 · 再选剪辑风格）
              </h2>
              <span style={{ fontSize: 12, color: '#687385' }}>
                第 ① 步定选题与文案方向 → 第 ② 步用 4.1-Flash 生成多角度鲜活文案并确认 → 第 ③ 步选择剪辑风格与背景音乐 → 第 ④ 步确认并生成
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              {(settings?.savedPresets?.length || 0) > 0 && (
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) applySavedPreset(e.target.value)
                  }}
                  style={{
                    border: '1px solid #cbd5e1',
                    borderRadius: 8,
                    padding: '6px 10px',
                    fontSize: 12.5,
                    background: '#fff',
                  }}
                >
                  <option value="">⚡ 套用已保存常用配置模板…</option>
                  {settings!.savedPresets.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.name}
                    </option>
                  ))}
                </select>
              )}

              <input
                type="text"
                placeholder="输入名称保存当前参数…"
                value={presetNameInput}
                onChange={(e) => setPresetNameInput(e.target.value)}
                style={{
                  border: '1px solid #cbd5e1',
                  borderRadius: 8,
                  padding: '6px 10px',
                  fontSize: 12,
                  width: 155,
                }}
              />
              <button
                type="button"
                className="vw-btn vw-btn--sm"
                onClick={() => void saveCurrentAsPreset()}
              >
                <BookmarkPlus size={13} />
                存为常用模板
              </button>
            </div>
          </div>

          <div className="vw-wizard-steps">
            {(
              [
                [1, '① 选题与文案方向'],
                [2, `② 生成与确认文案${draftCopyText.trim() ? '（已定稿）' : '（4.1-Flash）'}`],
                [3, `③ 剪辑风格与背景音乐（${EDITING_STYLE_PRESETS[styleSpec.presetId]?.name || '自定义'}）`],
                [4, '④ 确认并生成'],
              ] as const
            ).map(([num, label]) => (
              <button
                key={num}
                type="button"
                className={`vw-wizard-step ${wizardStep === num ? 'is-active' : ''} ${
                  wizardStep > num ? 'is-done' : ''
                }`}
                onClick={() => setWizardStep(num)}
              >
                {label}
              </button>
            ))}
          </div>

          {/* 步骤 1：选题、产品素材关联 + 文案创作方向 */}
          {wizardStep === 1 && (
            <div>
              <div className="vw-field">
                <label htmlFor="vw-topic-main">视频选题 / 核心表达（必填）</label>
                <textarea
                  id="vw-topic-main"
                  value={topicPrompt}
                  onChange={(e) => setTopicPrompt(e.target.value)}
                  placeholder="例如：为什么很多中式别墅花几百万，装完却像祠堂或暴发户？ / 一面砖雕影壁墙到底多少钱？"
                />
              </div>

              <div className="vw-field">
                <label>文案创作方向（决定切入视角骨架与收尾方式）</label>
                <div className="vw-preset-grid">
                  {CREATION_DIRECTIONS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className={`vw-preset-card ${
                        creativeBrief.creationDirection === d.id ? 'is-selected' : ''
                      }`}
                      onClick={() =>
                        setCreativeBrief((prev) => ({
                          ...prev,
                          creationDirection: d.id,
                          targetDurationSec:
                            prev.durationMode === 'manual'
                              ? prev.targetDurationSec
                              : getRecommendedDurationForDirection(d.id),
                        }))
                      }
                    >
                      <strong>{d.label}</strong>
                      <p>{d.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="vw-field" style={{ marginTop: 4 }}>
                <label>
                  目标时长（
                  {creativeBrief.durationMode === 'manual'
                    ? `已手动指定 ${creativeBrief.targetDurationSec} 秒`
                    : `AI 推荐：当前方向 ${getRecommendedDurationForDirection(creativeBrief.creationDirection)} 秒`}
                  ）
                </label>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                    gap: 8,
                  }}
                >
                  <button
                    type="button"
                    className={`vw-preset-card ${
                      creativeBrief.durationMode !== 'manual' ? 'is-selected' : ''
                    }`}
                    onClick={() =>
                      setCreativeBrief((prev) => ({
                        ...prev,
                        durationMode: 'auto',
                        targetDurationSec: getRecommendedDurationForDirection(
                          prev.creationDirection,
                        ),
                      }))
                    }
                  >
                    <strong>
                      AI 智能推荐（
                      {getRecommendedDurationForDirection(creativeBrief.creationDirection)}秒）
                    </strong>
                    <p>根据创作方向自动匹配最佳节奏与口播字数</p>
                  </button>
                  {DURATION_OPTIONS.map((du) => {
                    const isManualSelected =
                      creativeBrief.durationMode === 'manual' &&
                      creativeBrief.targetDurationSec === du.sec
                    return (
                      <button
                        key={du.sec}
                        type="button"
                        className={`vw-preset-card ${isManualSelected ? 'is-selected' : ''}`}
                        onClick={() =>
                          setCreativeBrief((prev) => ({
                            ...prev,
                            durationMode: 'manual',
                            targetDurationSec: du.sec,
                          }))
                        }
                      >
                        <strong>
                          {du.label} · {du.shots} 镜
                        </strong>
                        <p>{du.desc}</p>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="vw-field-grid">
                <div className="vw-field">
                  <label>文案口语调性</label>
                  <select
                    value={creativeBrief.copyStyle}
                    onChange={(e) =>
                      setCreativeBrief((prev) => ({
                        ...prev,
                        copyStyle: e.target.value as VideoCreativeBrief['copyStyle'],
                      }))
                    }
                  >
                    {COPY_STYLES.map((cs) => (
                      <option key={cs.id} value={cs.id}>
                        {cs.label} — {cs.desc.slice(0, 18)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="vw-field">
                  <label>前 3 秒开头钩子策略</label>
                  <select
                    value={creativeBrief.hookType}
                    onChange={(e) =>
                      setCreativeBrief((prev) => ({
                        ...prev,
                        hookType: e.target.value as VideoCreativeBrief['hookType'],
                      }))
                    }
                  >
                    {HOOK_TYPES.map((ht) => (
                      <option key={ht.id} value={ht.id}>
                        {ht.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="vw-field-grid">
                <div className="vw-field">
                  <label>自定义创作要求（选填：指定必须聊到的痛点、禁忌词或收尾方式）</label>
                  <textarea
                    style={{ minHeight: 58 }}
                    value={creativeBrief.customInstructions}
                    onChange={(e) =>
                      setCreativeBrief((prev) => ({
                        ...prev,
                        customInstructions: e.target.value,
                      }))
                    }
                    placeholder="例如：站在十五年老师傅角度说大实话，重点拆穿假水泥砖雕和真青砖深浮雕的区别…"
                  />
                </div>

                <div className="vw-field">
                  <label>优秀对标文案参考（选填：只学说话呼吸感与节奏，绝不照抄原词）</label>
                  <textarea
                    style={{ minHeight: 58 }}
                    value={creativeBrief.referenceCopy}
                    onChange={(e) =>
                      setCreativeBrief((prev) => ({ ...prev, referenceCopy: e.target.value }))
                    }
                    placeholder="可粘贴您满意的爆款口播文本作为语感标尺…"
                  />
                </div>
              </div>

              <div className="vw-field-grid">
                <div className="vw-field">
                  <label htmlFor="vw-aud-main">目标受众人群</label>
                  <input
                    id="vw-aud-main"
                    type="text"
                    value={targetAudience}
                    onChange={(e) => setTargetAudience(e.target.value)}
                  />
                </div>

                <div className="vw-field">
                  <label>实拍素材池（可用镜头 {usableAssetCount} 条）</label>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '6px 11px',
                      border: '1px solid var(--vw-border)',
                      borderRadius: 8,
                      background: '#fff',
                      fontSize: 12.5,
                    }}
                  >
                    <span>
                      目录索引 {settings?.catalogSummary.usableAssets || 0} 条 · 网页上传{' '}
                      {uploadedFootage.length} 条
                    </span>
                    <input
                      ref={quickFileInputRef}
                      type="file"
                      accept="video/*,image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => void handleQuickUpload(e.target.files?.[0])}
                    />
                    <button
                      type="button"
                      className="vw-btn vw-btn--sm"
                      disabled={uploadingClip}
                      onClick={() => quickFileInputRef.current?.click()}
                    >
                      <Upload size={13} />
                      {uploadingClip ? '上传中…' : '上传新实拍素材'}
                    </button>
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  marginTop: 4,
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                    <input
                      type="checkbox"
                      checked={creativeBrief.useKnowledgeBase}
                      onChange={(e) =>
                        setCreativeBrief((prev) => ({
                          ...prev,
                          useKnowledgeBase: e.target.checked,
                        }))
                      }
                    />
                    自动结合企业事实库与实拍品类（知识库 {knowledgeChunkCount} 段）
                  </label>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 12.5,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={creativeBrief.realFootageOnly}
                      onChange={(e) =>
                        setCreativeBrief((prev) => ({ ...prev, realFootageOnly: e.target.checked }))
                      }
                    />
                    强制 100% 纯实拍素材成片（不生 AI 图）
                  </label>
                </div>

                {products.length > 0 && (
                  <div className="vw-product-chips">
                    {products.map((prod) => {
                      const checked = selectedProducts.includes(prod.id)
                      return (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() => toggleProduct(prod.id)}
                          className={`vw-product-chip ${checked ? 'is-selected' : ''}`}
                        >
                          <span>{checked ? '✓' : '+'}</span>
                          <span>{prod.title}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 步骤 2：DeepSeek 4.1-Flash 生成 3 套不同切入角度文案 -> 挑选/改字定稿 */}
          {wizardStep === 2 && (
            <div>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 14px',
                  borderRadius: 10,
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  marginBottom: 14,
                }}
              >
                <div style={{ fontSize: 12.5, color: '#1e3a8a' }}>
                  <strong>DeepSeek-V4.1-Flash（{copyModelLabel}）独立文案主笔：</strong>{' '}
                  自动结合当前方向「
                  {CREATION_DIRECTIONS.find((d) => d.id === creativeBrief.creationDirection)?.label}
                  」与实拍素材品类，并避开历史重复开头，一次生成 3 种截然不同的切入视角。
                  {copyElapsedSec !== null && !copyLoading && (
                    <span style={{ marginLeft: 8, color: '#2563eb' }}>
                      （本次推理耗时 {copyElapsedSec}s）
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="vw-btn vw-btn--sm vw-btn--primary"
                    disabled={copyLoading}
                    onClick={() => void generateCopyDrafts(copyVariants.length > 0)}
                  >
                    <RefreshCw size={13} className={copyLoading ? 'vw-spin' : ''} />
                    {copyLoading
                      ? '4.1-Flash 正在深度思考写稿…'
                      : copyVariants.length > 0
                        ? '换一批新角度文案（自动避重）'
                        : '立即生成 3 套候选文案'}
                  </button>
                </div>
              </div>

              {copyLoading && (
                <div
                  style={{
                    padding: '28px 18px',
                    textAlign: 'center',
                    borderRadius: 10,
                    border: '1px dashed #93c5fd',
                    background: '#f8fbff',
                    marginBottom: 14,
                    color: '#1e40af',
                    fontSize: 13.5,
                  }}
                >
                  <strong>✨ DeepSeek-V4.1-Flash 正在思考 3 套完全不同套路的口播方案…</strong>
                  <p style={{ marginTop: 6, fontSize: 12, color: '#64748b' }}>
                    正在执行去 AI 八股自检、短拍节奏打磨与企业历史脚本去重（约需 10~20 秒）
                  </p>
                </div>
              )}

              {!copyLoading && copyVariants.length > 0 && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))',
                    gap: 12,
                    marginBottom: 16,
                  }}
                >
                  {copyVariants.map((v, idx) => {
                    const isSelected = v.id === selectedVariantId
                    const recStyleName =
                      EDITING_STYLE_PRESETS[v.recommendedStylePreset || 'feed_stream']?.name ||
                      '信息流剪辑'
                    return (
                      <div
                        key={v.id || idx}
                        onClick={() => selectCopyVariant(v, true)}
                        style={{
                          cursor: 'pointer',
                          padding: 14,
                          borderRadius: 10,
                          border: isSelected ? '2px solid #2563eb' : '1px solid #cbd5e1',
                          background: isSelected ? '#f0f7ff' : '#fff',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: 10,
                          boxShadow: isSelected ? '0 4px 14px rgba(37,99,235,0.1)' : 'none',
                        }}
                      >
                        <div>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 6,
                              marginBottom: 8,
                            }}
                          >
                            <span
                              className={`vw-badge ${isSelected ? 'vw-badge--info' : 'vw-badge--neutral'}`}
                            >
                              方案 {String.fromCharCode(65 + idx)} · {v.angleLabel || '差异化视角'}
                            </span>
                            <span style={{ fontSize: 11.5, color: '#64748b' }}>
                              {v.shotCount || v.paragraphs.length} 镜 · {v.charCount} 字
                            </span>
                          </div>
                          <div
                            style={{
                              fontWeight: 700,
                              fontSize: 13.5,
                              color: '#0f172a',
                              marginBottom: 8,
                            }}
                          >
                            《{v.shortTitle}》
                          </div>
                          <div
                            style={{
                              fontSize: 12.5,
                              lineHeight: 1.65,
                              color: '#334155',
                              whiteSpace: 'pre-line',
                            }}
                          >
                            {(v.paragraphs || []).map((ln, lIdx) => (
                              <div key={lIdx} style={{ marginBottom: 4 }}>
                                <span style={{ color: '#94a3b8', marginRight: 4 }}>
                                  {lIdx + 1}.
                                </span>
                                {ln}
                              </div>
                            ))}
                          </div>
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            paddingTop: 8,
                            borderTop: '1px dashed #e2e8f0',
                            fontSize: 11.5,
                          }}
                        >
                          <span style={{ color: '#475569' }}>建议风格：{recStyleName}</span>
                          <span
                            style={{
                              fontWeight: 600,
                              color: isSelected ? '#2563eb' : '#64748b',
                            }}
                          >
                            {isSelected ? '✓ 当前已选用' : '点击选用此版'}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              <div
                style={{
                  padding: 14,
                  borderRadius: 10,
                  border: '1px solid #cbd5e1',
                  background: '#fff',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginBottom: 10,
                  }}
                >
                  <strong style={{ fontSize: 13.5, color: '#0f172a' }}>
                    已选定稿口播文案（可直接手动改字润色，每行对应 1 个分镜镜头）
                  </strong>
                  {draftCopyText.trim() && (
                    <span style={{ fontSize: 12, color: '#2563eb' }}>
                      当前共{' '}
                      {
                        draftCopyText
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean).length
                      }{' '}
                      镜 ·{' '}
                      {(draftCopyText.match(/[\u4e00-\u9fa5a-zA-Z0-9]/g) || []).length} 字（预计约{' '}
                      {Math.round(
                        ((draftCopyText.match(/[\u4e00-\u9fa5a-zA-Z0-9]/g) || []).length / 4.6) *
                          10,
                      ) / 10}{' '}
                      秒）
                    </span>
                  )}
                </div>

                <div className="vw-field" style={{ marginBottom: 10 }}>
                  <label>定稿短标题（10~16字干货陈述句，不带问号）</label>
                  <input
                    type="text"
                    value={draftShortTitle}
                    onChange={(e) => setDraftShortTitle(e.target.value)}
                    placeholder="生成文案后自动填入，也可手动输入…"
                  />
                </div>

                <div className="vw-field" style={{ marginBottom: 0 }}>
                  <label>逐镜口播台词（每行 1 个镜头，确认满意后点击下方「下一步选剪辑风格」）</label>
                  <textarea
                    style={{ minHeight: 136, lineHeight: 1.7, fontSize: 13.5 }}
                    value={draftCopyText}
                    onChange={(e) => setDraftCopyText(e.target.value)}
                    placeholder={
                      '点击上方「立即生成 3 套候选文案」由 DeepSeek 4.1-Flash 自动撰写，或直接在此粘贴/编写您的口播词（每行代表 1 个镜头）…'
                    }
                  />
                </div>
              </div>
            </div>
          )}

          {/* 步骤 3：文案确认后，再选择视频剪辑风格 */}
          {wizardStep === 3 && (
            <div>
              {draftCopyText.trim() ? (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: '#f0fdf4',
                    border: '1px solid #bbf7d0',
                    marginBottom: 14,
                    fontSize: 12.5,
                    color: '#166534',
                  }}
                >
                  <div>
                    <strong>✓ 文案已锁定：</strong>
                    {draftShortTitle ? `《${draftShortTitle}》 · ` : ''}
                    {draftAngleLabel ? `[${draftAngleLabel}] · ` : ''}共{' '}
                    {
                      draftCopyText
                        .split('\n')
                        .map((s) => s.trim())
                        .filter(Boolean).length
                    }{' '}
                    镜 / {(draftCopyText.match(/[\u4e00-\u9fa5a-zA-Z0-9]/g) || []).length} 字。
                    <span style={{ marginLeft: 8 }}>
                      系统建议适配风格：
                      <strong>
                        {EDITING_STYLE_PRESETS[draftRecommendedStyle]?.name || '信息流剪辑'}
                      </strong>
                      （您可在下方自由切换任意剪辑风格）
                    </span>
                  </div>
                  <button
                    type="button"
                    className="vw-btn vw-btn--sm"
                    onClick={() => setWizardStep(2)}
                  >
                    ← 返回改文案
                  </button>
                </div>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    marginBottom: 14,
                    fontSize: 12.5,
                    color: '#92400e',
                  }}
                >
                  <span>
                    您尚未在第 ② 步预生成文案；建议先生成并挑选满意文案后再定剪辑风格（若直接启动，后台也会自动调用 4.1-Flash 生成文案）。
                  </span>
                  <button
                    type="button"
                    className="vw-btn vw-btn--sm vw-btn--primary"
                    onClick={() => void generateCopyDrafts(false)}
                  >
                    ✨ 先去生成文案
                  </button>
                </div>
              )}

              <VideoStyleConfigPanel
                value={styleSpec}
                onChange={(next) => {
                  setUserTouchedStyle(true)
                  setStyleSpec(next)
                }}
                compact
              />
              <div style={{ marginTop: 16 }}>
                <VideoAudioConfigPanel
                  section="music"
                  companySlug={company.slug}
                  value={audioSpec}
                  bgmTracks={bgmTracks}
                  onBgmTracksChange={setBgmTracks}
                  onChange={setAudioSpec}
                />
              </div>
            </div>
          )}

          {wizardStep === 4 && (
            <div className="vw-alert vw-alert--success">
              <p>剪辑风格与背景音乐已设置，配音使用本公司的模型配置。</p>
              <p>当前配音：{settings?.defaultAudioSpec.ttsProvider === 'gemini_flash_lite_tts'
                ? 'Gemini Flash-Lite TTS（失败时自动使用 Edge-TTS）' : 'Edge-TTS（免费）'}。</p>
              <Link href={`${baseRoute}/image-ai`}>前往模型配置</Link>
            </div>
          )}

          {/* 底部统一操作栏：上一步/下一步 + 双模式启动 */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginTop: 16,
              paddingTop: 14,
              borderTop: '1px solid var(--vw-border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12.5 }}>
              {wizardStep > 1 && (
                <button
                  type="button"
                  className="vw-btn vw-btn--sm"
                  onClick={() => setWizardStep((s) => Math.max(1, s - 1) as 1 | 2 | 3 | 4)}
                >
                  ← 上一步
                </button>
              )}
              {wizardStep === 1 && (
                <button
                  type="button"
                  className="vw-btn vw-btn--sm vw-btn--primary"
                  disabled={copyLoading}
                  onClick={() => void generateCopyDrafts(false)}
                >
                  <Sparkles size={13} />
                  {copyLoading ? '正在生成文案…' : '✨ 按此方向生成 DeepSeek 4.1 文案 →'}
                </button>
              )}
              {wizardStep === 2 && (
                <button
                  type="button"
                  className="vw-btn vw-btn--sm vw-btn--primary"
                  onClick={() => setWizardStep(3)}
                >
                  文案已确认，下一步选剪辑风格 →
                </button>
              )}
              {wizardStep === 3 && (
                <button
                  type="button"
                  className="vw-btn vw-btn--sm vw-btn--primary"
                  onClick={() => setWizardStep(4)}
                >
                  剪辑风格与音乐已选好，下一步确认 →
                </button>
              )}
              <span style={{ color: '#687385' }}>
                预算上限 ¥
                <input
                  type="number"
                  step="0.2"
                  min="0"
                  max="50"
                  value={maxBudgetCny}
                  onChange={(e) => setMaxBudgetCny(e.target.value)}
                  style={{
                    width: 58,
                    margin: '0 4px',
                    padding: '3px 6px',
                    border: '1px solid #cbd5e1',
                    borderRadius: 6,
                  }}
                />
                · 免费生图优先
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {wizardStep >= 3 ? (
                <>
                  <button
                    type="button"
                    className="vw-btn"
                    disabled={creating || copyLoading}
                    onClick={() => void submitNewProject('plan_only')}
                  >
                    <FileText size={15} />
                    {creating ? '提交中…' : '先预览分镜选片再合成'}
                  </button>
                  <button
                    type="button"
                    className="vw-btn vw-btn--primary"
                    disabled={creating || copyLoading}
                    onClick={() => void submitNewProject('run')}
                  >
                    <Play size={15} />
                    {creating
                      ? '正在启动…'
                      : draftCopyText.trim()
                        ? '按定稿文案与所选风格合成视频'
                        : '一键全自动生成完整视频'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="vw-btn"
                  disabled={creating || copyLoading}
                  onClick={() => void submitNewProject('run')}
                  title="跳过手动选文案，由后台两阶段自动用 4.1-Flash 写稿并合成"
                >
                  <Play size={14} />
                  {creating ? '启动中…' : '跳过预览，直接全自动成片'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 顶部四维概览 */}
      <div className="vw-stats">
        <div className="vw-stat-card">
          <span>当前企业视频任务</span>
          <strong>{projects.length}</strong>
          <small>已生成成片 {completedCount} 条</small>
        </div>
        <div className="vw-stat-card">
          <span>已审核归档成片</span>
          <strong>{approvedCount}</strong>
          <small>归档至本企业 Media 素材库</small>
        </div>
        <div className="vw-stat-card">
          <span>可用实拍素材池</span>
          <strong>{usableAssetCount}</strong>
          <small>
            目录索引 {settings?.catalogSummary.usableAssets || 0} 条 · 网页上传{' '}
            {uploadedFootage.length} 条
          </small>
        </div>
        <div className="vw-stat-card">
          <span>默认风格与音乐库</span>
          <strong>
            {EDITING_STYLE_PRESETS[settings?.defaultStyleSpec?.presetId || 'knowledge_science']
              ?.name || '行业科普'}
          </strong>
          <small>可选配乐 {bgmTracks.length} 首 · 知识库 {knowledgeChunkCount} 段</small>
        </div>
      </div>

      {/* 列表筛选与表格 */}
      <div className="vw-toolbar">
        <div className="vw-tabs" role="tablist">
          {(
            [
              ['all', `全部 (${projects.length})`],
              ['active', '生产排队中'],
              ['waiting', '待确认文案 / 生图'],
              ['ready', '待终审 / 已出片'],
              ['approved', '已审核归档'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`vw-tab ${filterGroup === key ? 'is-active' : ''}`}
              onClick={() => setFilterGroup(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="vw-search">
          <Search size={15} color="#7a8392" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索陈述句短标题、选题或任务编号…"
          />
        </label>
      </div>

      <div className="vw-card" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: '42px 24px', textAlign: 'center', color: '#687385' }}>
            正在加载当前企业的视频任务…
          </div>
        ) : filteredProjects.length === 0 ? (
          <div style={{ padding: '48px 24px', textAlign: 'center' }}>
            <p style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>暂无匹配的视频任务</p>
            <button className="vw-btn vw-btn--primary" onClick={openCreator} type="button">
              <Plus size={16} />
              新建视频任务
            </button>
          </div>
        ) : (
          <div className="vw-table-wrap">
            <table className="vw-table">
              <thead>
                <tr>
                  <th>干货陈述短标题 / 选题</th>
                  <th>剪辑风格</th>
                  <th>状态</th>
                  <th>视频时长</th>
                  <th>更新时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {filteredProjects.map((proj) => {
                  const meta = getStatusMeta(proj.status)
                  const hasVideo = Boolean(proj.deliverables?.videoUrl)
                  const hasCopy = Boolean(
                    proj.deliverables?.publishCopy ||
                      proj.manifest?.topic?.publishSummary ||
                      (proj.manifest?.shots && proj.manifest.shots.length > 0),
                  )
                  const styleName =
                    EDITING_STYLE_PRESETS[proj.styleSpec?.presetId || 'knowledge_science']?.name ||
                    '自定义风格'
                  return (
                    <tr key={proj.id}>
                      <td>
                        <Link className="vw-project-title" href={`${baseRoute}/${proj.id}`}>
                          {proj.shortTitle || proj.title}
                        </Link>
                      </td>
                      <td>
                        <span className="vw-badge vw-badge--neutral">{styleName}</span>
                      </td>
                      <td>
                        <span className={`vw-badge vw-badge--${meta.tone}`}>{meta.label}</span>
                        {proj.lastError && (
                          <span
                            className="vw-project-sub"
                            style={{ color: '#c81e1e', maxWidth: 210 }}
                          >
                            {proj.lastError.slice(0, 42)}
                          </span>
                        )}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <strong>
                          {proj.deliverables?.durationSec
                            ? `${proj.deliverables.durationSec.toFixed(1)}s`
                            : `目标 ${proj.creativeBrief?.targetDurationSec || 40}s`}
                        </strong>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', color: '#687385' }}>
                        {formatDateTime(proj.updatedAt)}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <Link
                            className="vw-btn vw-btn--sm vw-btn--primary"
                            href={`${baseRoute}/${proj.id}`}
                          >
                            <ExternalLink size={13} />
                            编辑 / 预览
                          </Link>
                          {hasVideo && (
                            <a
                              className="vw-btn vw-btn--sm"
                              href={`${baseApi}/projects/${proj.id}/download?kind=video&download=1`}
                            >
                              <Download size={13} />
                              下载
                            </a>
                          )}
                          {hasCopy && (
                            <button
                              type="button"
                              className="vw-btn vw-btn--sm"
                              onClick={() => setViewingCopyProject(proj)}
                            >
                              <FileText size={13} />
                              查看文案
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {viewingCopyProject && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
          onClick={() => setViewingCopyProject(null)}
        >
          <div
            className="vw-card"
            style={{ maxWidth: 640, width: '100%', margin: 0, maxHeight: '85vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="vw-card__header">
              <h2 style={{ marginBottom: 0 }}>
                发布文案 · {viewingCopyProject.shortTitle || viewingCopyProject.title}
              </h2>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="vw-btn vw-btn--sm vw-btn--primary"
                  onClick={() => {
                    const text =
                      viewingCopyProject.deliverables?.publishCopy ||
                      viewingCopyProject.manifest?.topic?.publishSummary ||
                      (viewingCopyProject.manifest?.shots || [])
                        .map((s) => s.narrationText)
                        .filter(Boolean)
                        .join('\n')
                    void navigator.clipboard?.writeText(text)
                    showSuccess('已复制文案到剪贴板')
                  }}
                >
                  复制文案
                </button>
                <button
                  type="button"
                  className="vw-btn vw-btn--sm"
                  onClick={() => setViewingCopyProject(null)}
                >
                  <X size={14} /> 关闭
                </button>
              </div>
            </div>
            <pre className="vw-code-preview" style={{ maxHeight: 460 }}>
              {viewingCopyProject.deliverables?.publishCopy ||
                viewingCopyProject.manifest?.topic?.publishSummary ||
                (viewingCopyProject.manifest?.shots || [])
                  .map((s, idx) => `${idx + 1}. ${s.narrationText}`)
                  .join('\n') ||
                '暂无文案内容'}
            </pre>
          </div>
        </div>
      )}
    </div>
  )
}
