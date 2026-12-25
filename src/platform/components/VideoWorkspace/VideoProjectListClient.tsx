'use client'

import { NetworkMediaPicker, type NetworkPick } from './NetworkMediaPicker'
import Link from 'next/link'
import { videoCompanyBudgetCny, videoBudgetLabel } from '@/platform/video/budget-policy'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Clapperboard,
  Copy,
  Download,
  ExternalLink,
  FileText,
  ImagePlus,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type { WorkspaceCompany } from '@/platform/workspace'
import {
  CREATION_DIRECTIONS,
  EDITING_STYLE_PRESETS,
  getDefaultAudioSpec,
  getDefaultCreativeBrief,
  getDefaultStyleSpec,
  getEditingStyleForDirection,
} from '@/platform/video/presets'
import type {
  VideoApprovedCopy,
  VideoAudioSpec,
  VideoBgmTrack,
  VideoCreativeBrief,
  VideoProjectRecord,
  VideoStyleSpec,
  VideoTenantSettings,
  VideoWorkerHealth,
} from '@/platform/video/types'
import { showWorkspaceError } from '../TransientNotice/WorkspaceFeedback'
import { VideoMusicPicker } from './VideoMusicPicker'
import { fetchVideoJSON, formatDateTime, getStatusMeta, useVideoNotice } from './status-helpers'
import './video-workspace.css'

type ProductOption = { id: number; title: string; summary: string }
type UploadedFootageItem = { name: string; path: string; sizeMb: number; updatedAt: string }

type ProjectsResponse = {
  projects: VideoProjectRecord[]
  settings: VideoTenantSettings
  bgmTracks: VideoBgmTrack[]
  products: ProductOption[]
  catalogCategories?: Array<{ name: string; count: number }>
  knowledgeChunkCount: number
  uploadedFootage: UploadedFootageItem[]
  workerStatus?: VideoWorkerHealth
}

export function VideoProjectListClient({ company }: { company: WorkspaceCompany }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const cloneHandledRef = useRef<string | null>(null)
  const { notice, showSuccess } = useVideoNotice()
  const baseApi = `/api/workspace/${encodeURIComponent(company.slug)}/video`
  const baseRoute = `/workspace/${encodeURIComponent(company.slug)}/video`

  const [workspaceError, setWorkspaceError] = useState('')
  const [copyError, setCopyError] = useState('')
  const capped = copyError.includes('月度消费上限')
  const [copySeconds, setCopySeconds] = useState(0)
  const [loading, setLoading] = useState(true)
  const [projects, setProjects] = useState<VideoProjectRecord[]>([])
  const [settings, setSettings] = useState<VideoTenantSettings | null>(null)
  const [bgmTracks, setBgmTracks] = useState<VideoBgmTrack[]>([])
  const [products, setProducts] = useState<ProductOption[]>([])
  const [catalogCategories, setCatalogCategories] = useState<Array<{ name: string; count: number }>>([])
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
  const [wizardStep, setWizardStep] = useState<1 | 2>(1)
  const [creating, setCreating] = useState(false)

  const [networkPicks, setNetworkPicks] = useState<NetworkPick[]>([])
  const [networkBusy, setNetworkBusy] = useState(false)
  const [topicPrompt, setTopicPrompt] = useState('')
  const targetAudience = '由 AI 根据选题与企业资料判断适合的受众'
  const [selectedProducts, setSelectedProducts] = useState<number[]>([])
  const [creativeBrief, setCreativeBrief] = useState<VideoCreativeBrief>(getDefaultCreativeBrief)
  const [styleSpec, setStyleSpec] = useState<VideoStyleSpec>(getDefaultStyleSpec)
  const allowNetwork = !creativeBrief.realFootageOnly && styleSpec.presetId !== 'natural_real_shot' && !creativeBrief.preferredCategories?.length

  const [audioSpec, setAudioSpec] = useState<VideoAudioSpec>(() => ({ ...getDefaultAudioSpec(), bgmEnabled: false, bgmTrackId: '', bgmRelPath: '' }))
  const maxBudgetCny = videoCompanyBudgetCny(company.slug)
  const [allowPaidImages, setAllowPaidImages] = useState(false)
  const requireFinalReview = true

  // Gemini 4 Hydrogen 独立文案生成与定稿状态（按剪辑风格生成确认文案 -> Gemini 4 Hydrogen 编导配画面）
  const [copyLoading, setCopyLoading] = useState(false)
  const [copyVariants, setCopyVariants] = useState<VideoApprovedCopy[]>([])
  const [selectedVariantId, setSelectedVariantId] = useState<string>('')
  const [draftShortTitle, setDraftShortTitle] = useState('')
  const [draftCopyText, setDraftCopyText] = useState('')
  const [draftAngleLabel, setDraftAngleLabel] = useState('')
  const [draftRecommendedStyle, setDraftRecommendedStyle] =
    useState<VideoStyleSpec['presetId']>('feed_stream')
  const [seenHooks, setSeenHooks] = useState<string[]>([])
  const [seenArchetypes, setSeenArchetypes] = useState<string[]>([])


  const latestRequest = useRef(0)
  const editedIds = useRef(new Set<string>())
  const updateDraft = (field: 'title' | 'text', value: string) => {
    if (field === 'title') setDraftShortTitle(value)
    else setDraftCopyText(value)
    if (!selectedVariantId) return
    editedIds.current.add(selectedVariantId)
    setCopyVariants((items) => items.map((item) => item.id !== selectedVariantId ? item :
      field === 'title' ? { ...item, shortTitle: value } :
        { ...item, fullText: value, paragraphs: value.split('\n') }))
  }

  const loadData = useCallback(async (lite = false) => {
    const request = ++latestRequest.current
    let res: ProjectsResponse
    try {
      const read = () => fetchVideoJSON<ProjectsResponse>(
        `${baseApi}/projects?${lite ? 'lite=1' : 'view=list'}&q=${encodeURIComponent(query)}`,
        { signal: AbortSignal.timeout(15000) },
      )
      try {
        res = await read()
      } catch (error) {
        if (request !== latestRequest.current || (error instanceof Error && /登录|权限|公司已切换/.test(error.message))) throw error
        res = await read()
      }
      if (!Array.isArray(res.projects) || (!lite && !res.settings)) throw new Error('未收到完整的工作台数据。')
    } catch (error) {
      if (request !== latestRequest.current) return
      if (!lite) {
        setLoading(false)
        setWorkspaceError(error instanceof Error && /登录|权限|公司已切换/.test(error.message)
          ? error.message : '任务和音乐暂时加载失败，请重试。')
      }
      return
    }
    if (request !== latestRequest.current) return
    setWorkspaceError('')
    setProjects(res.projects)
    if (res.workerStatus) setWorkerStatus(res.workerStatus)
    if (lite) return
    setSettings(res.settings)
    setBgmTracks(res.bgmTracks || [])
    setProducts(res.products)
    setCatalogCategories(res.catalogCategories || [])
    setKnowledgeChunkCount(res.knowledgeChunkCount)
    setUploadedFootage(res.uploadedFootage)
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
      void loadData(true).catch(() => {})
    }, 4000)
    return () => clearInterval(timer)
  }, [projects, loadData])

  const openCloneCreator = useCallback((proj: VideoProjectRecord) => {
    setTopicPrompt(proj.topicPrompt || '')
    setSelectedProducts(Array.isArray(proj.productIds) ? proj.productIds : [])
    if (proj.creativeBrief) setCreativeBrief({ ...getDefaultCreativeBrief(), ...proj.creativeBrief })
    if (proj.styleSpec) setStyleSpec({ ...getDefaultStyleSpec(), ...proj.styleSpec })
    if (proj.audioSpec) setAudioSpec({ ...getDefaultAudioSpec(), ...proj.audioSpec })
    setCopyVariants([])
    setDraftCopyText('')
    setDraftShortTitle('')
    setWizardStep(1)
    setCreatorOpen(true)
  }, [])

  useEffect(() => {
    const cloneId = searchParams.get('clone')
    if (!cloneId || cloneHandledRef.current === cloneId || projects.length === 0) return
    const found = projects.find((p) => p.id === cloneId)
    if (found) {
      cloneHandledRef.current = cloneId
      openCloneCreator(found)
    }
  }, [searchParams, projects, openCloneCreator])

  const handleDeleteProject = async (proj: VideoProjectRecord) => {
    if (proj.status === 'running') {
      showWorkspaceError('任务正在运行中，请先进入详情页取消后再删除')
      return
    }
    if (!window.confirm(`确定删除任务「${proj.shortTitle || proj.title}」吗？此操作会清理成片和缓存，不可恢复。`)) {
      return
    }
    try {
      await fetchVideoJSON<{ ok: boolean }>(`${baseApi}/projects/${encodeURIComponent(proj.id)}`, {
        method: 'DELETE',
      })
      setProjects((prev) => prev.filter((p) => p.id !== proj.id))
      showSuccess('已删除视频任务及本地工作区缓存')
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '删除任务失败')
    }
  }

  useEffect(() => {
    // Preserve unsaved copy while migrating an already open four-step creator after hot reload.
    if (creatorOpen) setWizardStep((step) => step === 1 ? 1 : 2)
  }, [creatorOpen])

  const musicStorageKey = `novasite:video:last-music:${company.id}`
  const rememberMusic = (next: VideoAudioSpec) => {
    setAudioSpec(next)
    try {
      localStorage.setItem(musicStorageKey, JSON.stringify({
        bgmEnabled: next.bgmEnabled,
        bgmTrackId: next.bgmTrackId,
        bgmRelPath: next.bgmRelPath,
      }))
    } catch { /* Music selection still works when browser storage is unavailable. */ }
  }

  const openCreator = () => {
    if (settings) {
      setStyleSpec(getEditingStyleForDirection(creativeBrief.creationDirection))
      const base = structuredClone(settings.defaultAudioSpec || getDefaultAudioSpec())
      const latest = [...projects].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
      let previous: Partial<VideoAudioSpec> = latest?.audioSpec || base
      try {
        const saved = JSON.parse(localStorage.getItem(musicStorageKey) || 'null')
        if (saved && typeof saved === 'object') previous = saved
      } catch { /* Ignore invalid preferences and use this company's latest task. */ }
      const selected = previous.bgmEnabled !== false
        ? bgmTracks.find((track) => track.id === previous.bgmTrackId && track.relPath === previous.bgmRelPath)
        : undefined
      setAudioSpec({ ...base, bgmEnabled: Boolean(selected),
        bgmTrackId: selected?.id || '', bgmRelPath: selected?.relPath || '',
      })
      setAllowPaidImages(Boolean(settings.allowPaidImageFallback))
    }
    if (!draftCopyText && !copyLoading) setWizardStep(1)
    setCreatorOpen(true)
  }

  const toggleProduct = (id: number) => {
    setSelectedProducts((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const selectCopyVariant = useCallback(
    (v: VideoApprovedCopy, _autoSyncRecommendedStyle = true) => {
      
      setSelectedVariantId(v.id || '')
      setDraftShortTitle(v.shortTitle || '')
      setDraftAngleLabel(v.angleLabel || '')
      const text =
        v.paragraphs && v.paragraphs.length > 0 ? v.paragraphs.join('\n') : v.fullText || ''
      setDraftCopyText(text)
      const recPreset = (v.recommendedStylePreset || 'feed_stream') as VideoStyleSpec['presetId']
      setDraftRecommendedStyle(recPreset)

    },
    [],
  )

  useEffect(() => {
    if (!copyLoading) return
    const start = Date.now()
    const timer = setInterval(() => setCopySeconds(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [copyLoading])

  const generateCopyDrafts = async (isRefreshBatch = false) => {
    if (!topicPrompt.trim()) {
      setWizardStep(1)
      showWorkspaceError('请先填写视频选题或核心表达内容，再生成 AI 文案。')
      return
    }
    if (copyLoading || creating) return
    setWizardStep(2)
    setCopySeconds(0)
    setCopyError('')
    setCopyLoading(true)
    try {
      const res = await fetchVideoJSON<{
        ok: boolean
        model?: string
        elapsedSec?: number
        variants?: VideoApprovedCopy[]
      }>(`${baseApi}/copy-draft`, {
        signal: AbortSignal.timeout(80000),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicPrompt: topicPrompt.trim(),
          targetAudience: targetAudience.trim(),
          productIds: selectedProducts,
          creativeBrief,
          styleSpec,
          variantCount: 3,
          excludeHooks: isRefreshBatch ? seenHooks : [],
          excludeArchetypes: isRefreshBatch ? seenArchetypes : [],
        }),
      })

      const list = Array.isArray(res.variants) ? res.variants : []
      if (!list.length) throw new Error('这次没有生成可用文案，请重试或直接输入。')
      const edited = copyVariants.filter((item) => editedIds.current.has(item.id || ''))
      if (!selectedVariantId && (draftCopyText.trim() || draftShortTitle.trim())) {
        const id = 'manual-draft'
        editedIds.current.add(id)
        edited.push({ id, shortTitle: draftShortTitle, angleLabel: '手写文案',
          fullText: draftCopyText, paragraphs: draftCopyText.split('\n') })
      }
      const next = list.map((item, i) => ({ ...item, id: item.id || 'variant-' + i }))
      // Keep the edits accessible even when a provider reuses a variant ID.
      const saved = edited.map((item, i) => ({ ...item, id: 'saved-' + i }))
      editedIds.current = new Set(saved.map((item) => item.id))
      setCopyVariants([...next, ...saved])

      if (list.length > 0) {
        selectCopyVariant(next[0], true)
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
      }
    } catch (err) {
      setCopyError(err instanceof Error && err.name === 'TimeoutError'
        ? '文案请求超时，可以重试或直接输入文案。'
        : err instanceof Error && /[一-龥]/.test(err.message) ? err.message : '未收到文案，请检查网络后重试。')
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

  const submitNewProject = async () => {
    if (creating) return
    if (!topicPrompt.trim()) {
      setWizardStep(1)
      showWorkspaceError('请先在第 1 步填写视频主题或核心表达方向。')
      return
    }
    const approvedCopy = buildApprovedCopyPayload()
    if (!approvedCopy || copyLoading) {
      setWizardStep(2)
      showWorkspaceError('请先填写口播文案，再生成视频。')
      return
    }
    const nextBrief: VideoCreativeBrief = {
      ...creativeBrief,
      autoNetworkVideo: allowNetwork && creativeBrief.autoNetworkVideo !== false,
      preferredNetworkFiles: allowNetwork ? networkPicks.map(pick => pick.fileName) : [],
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
          maxBudgetCny: maxBudgetCny,
          allowPaidImages,
          requireStoryboardReview: false,
          requireFinalReview,
          initialAction: 'run',
          creativeBrief: nextBrief,
          styleSpec,
          audioSpec,
        }),
      })
      if (!res?.item?.id) {
        await loadData()
        showWorkspaceError('暂时未收到任务编号，请先查看任务列表，避免重复提交。')
        setCreating(false)
        return
      }
      showSuccess(
        '视频任务已提交，正在自动编导、生成画面并合成视频',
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

      {workspaceError && <div role="status" aria-live="assertive" style={{marginBottom:12,color:'#ad3817'}}>
        {workspaceError} <button type="button" className="vw-btn vw-btn--sm" onClick={()=>void loadData()}>重新加载</button>
      </div>}
      {/* 全宽分步视频创作工作台（替代原狭小弹窗，完整覆盖 10 步闭环与常用模板套用） */}
      {creatorOpen && (
        <div className="vw-card" style={{ border: '1.5px solid #9bb5ff', background: '#fcfdff' }}>
          <div className="vw-wizard-steps">
            <button type="button" className={`vw-wizard-step ${wizardStep === 1 ? 'is-active' : ''}`}
              disabled={copyLoading || creating} onClick={() => setWizardStep(1)}>① 视频内容</button>
            <button type="button" className={`vw-wizard-step ${wizardStep === 2 ? 'is-active' : ''}`}
              disabled={networkBusy} onClick={() => topicPrompt.trim() && !draftCopyText.trim() && !copyVariants.length && !copyError && !copyLoading
                ? void generateCopyDrafts() : setWizardStep(2)}>② 文案与音乐</button>
          </div>

          {wizardStep === 1 && (
            <div>
              <div className="vw-field">
                <label htmlFor="vw-topic-main">视频选题 / 核心表达（必填）</label>
                <textarea
                  id="vw-topic-main"
                  value={topicPrompt}
                  onChange={(e) => setTopicPrompt(e.target.value)}
                  
                />
              </div>

              {allowNetwork && <>
                <label style={{fontSize:14,display:'flex',gap:7,alignItems:'center'}}>
                  <input type="checkbox" checked={creativeBrief.autoNetworkVideo !== false}
                    onChange={e=>setCreativeBrief(prev=>({...prev,autoNetworkVideo:e.target.checked}))}/>
                  按选题自动找视频
                  <small style={{color:'#66748b'}}>向公共图库发送选题关键词，匹配时用作场景示意</small>
                </label>
                <NetworkMediaPicker api={`${baseApi}/materials/collect`} topic={topicPrompt}
                picks={networkPicks} onChange={setNetworkPicks} onBusy={setNetworkBusy} />
              </>}

              {catalogCategories.length > 1 && (
                <div className="vw-field">
                  <label>实拍选片品类范围（默认由 AI 按选题自动隔离防串货，也可点选锁定指定品类提速）</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                    <button
                      type="button"
                      className={`vw-btn vw-btn--sm ${
                        !(creativeBrief.preferredCategories && creativeBrief.preferredCategories.length > 0)
                          ? 'vw-btn--primary'
                          : ''
                      }`}
                      onClick={() =>
                        setCreativeBrief((prev) => ({ ...prev, preferredCategories: [] }))
                      }
                    >
                      ✨ AI 按选题自动匹配品类（默认）
                    </button>
                    {catalogCategories.map((cat) => {
                      const picked = Boolean(creativeBrief.preferredCategories?.includes(cat.name))
                      return (
                        <button
                          key={cat.name}
                          type="button"
                          className={`vw-btn vw-btn--sm ${picked ? 'vw-btn--primary' : ''}`}
                          onClick={() =>
                            setCreativeBrief((prev) => {
                              const cur = prev.preferredCategories || []
                              const next = cur.includes(cat.name)
                                ? cur.filter((c) => c !== cat.name)
                                : [...cur, cat.name]
                              return { ...prev, preferredCategories: next }
                            })
                          }
                        >
                          {cat.name} ({cat.count})
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              <div className="vw-field">
                <label>视频类型</label>
                <div className="vw-preset-grid">
                  {CREATION_DIRECTIONS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className={`vw-preset-card ${
                        creativeBrief.creationDirection === d.id ? 'is-selected' : ''
                      }`}
                      aria-pressed={creativeBrief.creationDirection === d.id}
                      onClick={() => {
                        setCreativeBrief((prev) => ({ ...prev, creationDirection: d.id }))
                        setStyleSpec(getEditingStyleForDirection(d.id))
                        
                      }}
                    >
                      <strong>{d.label}</strong>
                    </button>
                  ))}
                </div>
              </div>

              <div className="vw-field-grid">
                <div className="vw-field">
                  <label>补充要求（选填）</label>
                  <textarea
                    style={{ minHeight: 58 }}
                    value={creativeBrief.customInstructions}
                    onChange={(e) =>
                      setCreativeBrief((prev) => ({
                        ...prev,
                        customInstructions: e.target.value,
                      }))
                    }
                    
                  />
                </div>

                <div className="vw-field">
                  <label>参考文案（选填）</label>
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

          {/* 步骤 2：Gemini 4 Hydrogen 生成 3 套不同切入角度文案 -> 挑选/改字定稿 */}
          {wizardStep === 2 && (
            <div>
              <div className="vw-field-grid" style={{ alignItems: 'start' }}>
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
                    编辑文案
                  </strong>
                  <button type="button" className="vw-btn vw-btn--sm" disabled={copyLoading || creating}
                    onClick={() => void generateCopyDrafts(copyVariants.length > 0)}>
                    {copyLoading ? '生成中…' : capped ? '额度恢复后重试' : copyError ? '重试生成' : copyVariants.length ? '换一批文案' : '生成文案'}
                  </button>
                </div>
                {copyLoading ? (
                  <div role="status" style={{color:'#2457c5',background:'#eef4ff',padding:'10px 12px',borderRadius:8,marginBottom:12,fontSize:14}}>
                    正在生成文案 · 已等待 {copySeconds} 秒{copySeconds >= 15 ? '，模型响应较慢，无需重复提交' : ''}
                  </div>
                ) : copyError ? (
                  <div role="status" aria-live="assertive" style={{color:'#b42318',marginBottom:12,fontSize:14}}>
                    {copyError}{capped && <> <a href="https://aistudio.google.com/spend" target="_blank" rel="noreferrer">查看消费上限 ↗</a>。视频编导也可能受影响。</>}
                  </div>
                ) : copyVariants.length ? (
                  <div role="status" style={{color:'#087752',fontSize:13,marginBottom:10}}>已生成文案，可直接编辑</div>
                ) : !draftCopyText.trim() && (
                  <div style={{fontSize:13,color:'#586981',marginBottom:10}}>尚未生成文案，可手动输入或按选题生成。</div>
                )}

                <div className="vw-field" style={{ marginBottom: 10 }}>
                  <label htmlFor="video-copy-title">视频短标题（可修改）</label>
                  <input
                    type="text"
                    id="video-copy-title"
                    disabled={copyLoading || creating}
                    value={draftShortTitle}
                    onChange={(e) => updateDraft('title', e.target.value)}
                    placeholder="生成文案后自动填入，也可手动输入…"
                  />
                </div>

                <div className="vw-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="video-copy-text">口播文案（可直接修改，编导会按画面需要拆镜）</label>
                  <textarea
                    style={{ minHeight: 136, lineHeight: 1.7, fontSize: 13.5 }}
                    id="video-copy-text"
                    value={draftCopyText}
                    disabled={copyLoading || creating}
                    onChange={(e) => updateDraft('text', e.target.value)}
                    placeholder={
                      '输入或修改口播文案…'
                    }
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                <button
                  type="button"
                  className="vw-btn vw-btn--primary"
                  disabled={creating || copyLoading || !draftCopyText.trim()}
                  onClick={() => void submitNewProject()}
                >
                  <FileText size={15} />
                  {creating ? '正在提交…' : '生成视频'}
                </button>
                </div>
              </div>

                {!settings ? <div role="status">{workspaceError ? '配乐暂不可用' : '正在加载配乐…'}</div> :
                <VideoMusicPicker companySlug={company.slug}
                  value={audioSpec} tracks={bgmTracks} onChange={rememberMusic} />}
              </div>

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

                    return (
                      <div
                        key={v.id || idx}
                        role="button"
                        aria-pressed={isSelected}
                        tabIndex={0}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            if (!creating && !isSelected) selectCopyVariant(v)
                          }
                        }}
                        onClick={() => { if (!creating && !isSelected) selectCopyVariant(v) }}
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
                              {editedIds.current.has(v.id || '') ? '已编辑' : '方案 ' + String.fromCharCode(65 + idx)} · {v.angleLabel || '差异化视角'}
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


            </div>
          )}

          {/* 返回内容与创建入口 */}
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
                  disabled={copyLoading || creating}
                  onClick={() => setWizardStep((s) => Math.max(1, s - 1) as 1 | 2)}
                >
                  ← 上一步
                </button>
              )}
              {wizardStep === 1 && (
                <button
                  type="button"
                  className="vw-btn vw-btn--sm vw-btn--primary"
                  disabled={copyLoading || networkBusy || creating}
                  onClick={() => void generateCopyDrafts(false)}
                >
                  <Sparkles size={13} />
                  {copyLoading ? '正在生成文案…' : '按此方向生成 Gemini 4 Hydrogen 文案 →'}
                </button>
              )}
              <span style={{ color: '#687385' }}>
                {videoBudgetLabel(maxBudgetCny)}
                · 免费生图优先
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>


            </div>
          </div>
        </div>
      )}

      {/* 顶部四维概览 */}
      {settings && <div className="vw-stats">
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
      </div>}

      {/* 列表筛选与表格 */}
      <div className="vw-toolbar">
        <div className="vw-tabs" role="tablist">
          {(
            [
              ['all', `全部 (${projects.length})`],
              ['active', '生产排队中'],
              ['waiting', '待处理'],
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
            placeholder="搜索标题、选题或任务编号…"
          />
        </label>
      </div>

      <div className="vw-card" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: '42px 24px', textAlign: 'center', color: '#687385' }}>
            正在加载当前企业的视频任务…
          </div>
        ) : !settings && workspaceError ? null : filteredProjects.length === 0 ? (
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
                            : '智能弹性时长'}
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
                          <button
                            type="button"
                            className="vw-btn vw-btn--sm"
                            onClick={() => openCloneCreator(proj)}
                          >
                            <Copy size={13} />
                            复刻变体
                          </button>
                          {proj.status !== 'running' && (
                            <button
                              type="button"
                              className="vw-btn vw-btn--sm vw-btn--danger"
                              onClick={() => void handleDeleteProject(proj)}
                            >
                              <Trash2 size={13} />
                              删除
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
