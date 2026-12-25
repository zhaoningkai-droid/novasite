'use client'

import Link from 'next/link'
import { videoBudgetLabel } from '@/platform/video/budget-policy'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  ImagePlus,
  Music,
  Play,
  RefreshCw,
  Save,
  Sliders,
  Sparkles,
  StopCircle,
  Trash2,
  Upload,
} from 'lucide-react'
import type { WorkspaceCompany } from '@/platform/workspace'
import {
  CREATION_DIRECTIONS,
  getDefaultAudioSpec,
  getDefaultCreativeBrief,
  getDefaultStyleSpec,
} from '@/platform/video/presets'
import type {
  VideoApprovedCopy,
  VideoAudioSpec,
  VideoBgmTrack,
  VideoCatalogItemSummary,
  VideoCreativeBrief,
  VideoProjectRecord,
  VideoShotSpec,
  VideoStyleSpec,
  VideoTenantSettings,
  VideoWorkerHealth,
} from '@/platform/video/types'
import { showWorkspaceError } from '../TransientNotice/WorkspaceFeedback'
import { VideoAudioConfigPanel, VideoStyleConfigPanel } from './StyleAndAudioControls'
import {
  fetchVideoJSON,
  formatDateTime,
  getStatusMeta,
  useVideoNotice,
  VIDEO_WORKFLOW_STEPS,
} from './status-helpers'
import './video-workspace.css'

type DetailResponse = {
  item: VideoProjectRecord
  settings: VideoTenantSettings
  bgmTracks: VideoBgmTrack[]
  catalogItems: VideoCatalogItemSummary[]
  uploadedFootage: Array<{ name: string; path: string; sizeMb: number; updatedAt: string }>
  workerStatus?: VideoWorkerHealth
}

type ShotDraft = {
  sectionTag: string
  narrationText: string
  highlightKeywordsText: string
  assetId: string
  trimStartSec: string
  aiPrompt: string
  aiAfterPrompt: string
  referenceImagePath: string
}

export function VideoProjectDetailClient({
  company,
  projectId,
  initialProject = null,
}: {
  company: WorkspaceCompany
  projectId: string
  initialProject?: VideoProjectRecord | null
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { notice, showSuccess } = useVideoNotice()
  const baseApi = `/api/workspace/${encodeURIComponent(company.slug)}/video/projects/${encodeURIComponent(projectId)}`
  const copyDraftApi = `/api/workspace/${encodeURIComponent(company.slug)}/video/copy-draft`
  const audioApi = `/api/workspace/${encodeURIComponent(company.slug)}/video/audio`
  const settingsApi = `/api/workspace/${encodeURIComponent(company.slug)}/video/settings`
  const listRoute = `/workspace/${encodeURIComponent(company.slug)}/video`

  const initialTabParam = searchParams.get('tab')
  const [studioTab, setStudioTab] = useState<'script' | 'style' | 'audio' | 'images'>(
    initialTabParam === 'images'
      ? 'images'
      : initialTabParam === 'audio'
        ? 'audio'
        : initialTabParam === 'style'
          ? 'style'
          : 'script',
  )

  const [loading, setLoading] = useState(!initialProject)
  const [readError, setReadError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [project, setProject] = useState<VideoProjectRecord | null>(initialProject)
  const [bgmTracks, setBgmTracks] = useState<VideoBgmTrack[]>([])
  const [catalogItems, setCatalogItems] = useState<VideoCatalogItemSummary[]>([])
  const [workerStatus, setWorkerStatus] = useState<VideoWorkerHealth | null>(null)
  const [showReplanBox, setShowReplanBox] = useState(false)

  // 可编辑状态草稿
  const [shortTitleDraft, setShortTitleDraft] = useState('')
  const [publishSummaryDraft, setPublishSummaryDraft] = useState('')
  const [coverTopDraft, setCoverTopDraft] = useState('')
  const [coverMainDraft, setCoverMainDraft] = useState('')
  const [coverSubDraft, setCoverSubDraft] = useState('')

  const [briefDraft, setBriefDraft] = useState<VideoCreativeBrief>(getDefaultCreativeBrief)
  const [styleDraft, setStyleDraft] = useState<VideoStyleSpec>(getDefaultStyleSpec)
  const [audioDraft, setAudioDraft] = useState<VideoAudioSpec>(getDefaultAudioSpec)
  const [shotDrafts, setShotDrafts] = useState<Record<string, ShotDraft>>({})
  const [expandedShotEditorId, setExpandedShotEditorId] = useState<string | null>(null)
  const [shotAssetSearch, setShotAssetSearch] = useState('')
  const [previewTab, setPreviewTab] = useState<'srt' | 'copy'>('copy')

  // 详情页 Gemini 4 Hydrogen 多角度文案重刷状态
  const [replanCopyLoading, setReplanCopyLoading] = useState(false)
  const [replanVariants, setReplanVariants] = useState<VideoApprovedCopy[]>([])
  const [replanSelectedId, setReplanSelectedId] = useState('')
  const [replanCopyText, setReplanCopyText] = useState('')
  const [replanShortTitle, setReplanShortTitle] = useState('')
  const [replanSeenHooks, setReplanSeenHooks] = useState<string[]>([])
  const [replanSeenArchetypes, setReplanSeenArchetypes] = useState<string[]>([])

  const syncDraftsFromProject = useCallback((item: VideoProjectRecord, forceReset = false) => {
    setShortTitleDraft((prev) =>
      forceReset || !prev ? item.shortTitle || item.manifest?.topic?.shortTitle || '' : prev,
    )
    setPublishSummaryDraft((prev) =>
      forceReset || !prev ? item.manifest?.topic?.publishSummary || '' : prev,
    )
    setCoverTopDraft((prev) =>
      forceReset || !prev ? item.manifest?.outputSpec?.cover?.headlineTop || '' : prev,
    )
    setCoverMainDraft((prev) =>
      forceReset || !prev ? item.manifest?.outputSpec?.cover?.headlineMain || '' : prev,
    )
    setCoverSubDraft((prev) =>
      forceReset || !prev ? item.manifest?.outputSpec?.cover?.subTag || '' : prev,
    )

    if (forceReset) {
      setBriefDraft(item.creativeBrief || getDefaultCreativeBrief())
      setStyleDraft(item.styleSpec || getDefaultStyleSpec())
      setAudioDraft(item.audioSpec || getDefaultAudioSpec())
    }

    if (Array.isArray(item.manifest?.shots)) {
      setShotDrafts((prev) => {
        const next = { ...prev }
        for (const shot of item.manifest.shots || []) {
          if (forceReset || !next[shot.shotId]) {
            next[shot.shotId] = {
              sectionTag: shot.sectionTag || '',
              narrationText: shot.narrationText || '',
              highlightKeywordsText: (shot.highlightKeywords || []).join('，'),
              assetId: shot.realAsset?.assetId || '',
              trimStartSec:
                shot.realAsset?.trimStartSec !== undefined
                  ? String(shot.realAsset.trimStartSec)
                  : '0',
              aiPrompt: shot.aiImage?.prompt || '',
              aiAfterPrompt: shot.aiImage?.afterPrompt || '',
              referenceImagePath: shot.aiImage?.referenceImagePath || '',
            }
          }
        }
        return next
      })
    }
  }, [])

  const loadDetail = useCallback(
    async (forceResetDrafts = false, litePoll = false) => {
      const read = async (lite: boolean) => {
        const data = await fetchVideoJSON<Partial<DetailResponse>>(
          lite ? `${baseApi}?lite=1` : baseApi, { signal: AbortSignal.timeout(15000) },
        )
        if (!data?.item?.id || data.item.id !== projectId) throw new Error('任务数据暂不可用')
        return { ...data, item: data.item }
      }
      try {
        const res = litePoll ? await read(true) : await read(false).catch(() => read(true))
        if (res.bgmTracks) setBgmTracks(res.bgmTracks.filter((track) => track?.id))
        if (res.catalogItems) setCatalogItems(res.catalogItems.filter((c) => c && c.usable !== false))
        if (res.workerStatus) setWorkerStatus(res.workerStatus)
        syncDraftsFromProject(res.item, forceResetDrafts)
        setProject(res.item)
        setReadError(false)
      } catch {
        setReadError(true)
      } finally {
        setLoading(false)
      }
    },
    [baseApi, projectId, syncDraftsFromProject],
  )

  useEffect(() => {
    if (initialProject) syncDraftsFromProject(initialProject, true)
    void loadDetail(!initialProject)
  }, [initialProject, loadDetail, syncDraftsFromProject])

  useEffect(() => {
    if (!project || (project.status !== 'queued' && project.status !== 'running')) return
    const timer = setInterval(() => {
      void loadDetail(false, true).catch(() => {})
    }, 3000)
    return () => clearInterval(timer)
  }, [project, loadDetail])

  const triggerAction = async (action: string, extra?: Record<string, unknown>, msg?: string) => {
    setBusy(true)
    try {
      const res = await fetchVideoJSON<{ item: VideoProjectRecord }>(baseApi, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...(extra || {}) }),
      })
      setProject(res.item)
      syncDraftsFromProject(res.item, true)
      showSuccess(msg || '指令已提交')
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '操作失败')
    } finally {
      setBusy(false)
    }
  }

  const patchProjectConfig = async (
    payload: Record<string, unknown>,
    successMsg: string,
  ) => {
    setBusy(true)
    try {
      const res = await fetchVideoJSON<{ item: VideoProjectRecord }>(baseApi, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      setProject(res.item)
      syncDraftsFromProject(res.item, true)
      showSuccess(successMsg)
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '更新失败')
    } finally {
      setBusy(false)
    }
  }

  const saveAsCompanyDefault = async (kind: 'style' | 'audio') => {
    setBusy(true)
    try {
      await fetchVideoJSON(settingsApi, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          kind === 'style'
            ? { defaultStyleSpec: styleDraft }
            : { defaultAudioSpec: audioDraft },
        ),
      })
      showSuccess(
        kind === 'style'
          ? '已将当前剪辑风格设为本企业默认风格'
          : '已将当前配音与音乐配置设为本企业默认设置',
      )
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '保存企业默认设置失败')
    } finally {
      setBusy(false)
    }
  }

  const saveSingleShot = async (
    shotId: string,
    autoRun: boolean,
    actionOverride?: string,
    extraPatch?: Record<string, unknown>,
  ) => {
    const draft = shotDrafts[shotId]
    if (!draft) return
    const kws = draft.highlightKeywordsText
      .split(/[，,、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)

    await patchProjectConfig(
      {
        shotId,
        sectionTag: draft.sectionTag,
        narrationText: draft.narrationText,
        highlightKeywords: kws,
        assetId: draft.assetId || undefined,
        trimStartSec: draft.trimStartSec !== '' ? Number(draft.trimStartSec) : undefined,
        aiPrompt: draft.aiPrompt,
        aiAfterPrompt: draft.aiAfterPrompt,
        referenceImagePath: draft.referenceImagePath,
        autoRun,
        actionOverride,
        ...(extraPatch || {}),
      },
      actionOverride === 'regenerate_image'
        ? `已保存提示词并提交分镜 ${shotId} 自动重新生图`
        : autoRun
          ? `分镜 ${shotId} 已保存并启动局部增量合成（未改动镜头复用缓存）`
          : `分镜 ${shotId} 修改已保存`,
    )
  }

  const uploadSupplementImage = async (fileName: string, file?: File | null, autoResume = true) => {
    if (!file) return
    setBusy(true)
    try {
      const form = new FormData()
      form.append('fileName', fileName)
      form.append('file', file)
      form.append('autoResume', autoResume ? 'true' : 'false')
      const res = await fetchVideoJSON<{ item: VideoProjectRecord }>(baseApi, {
        method: 'POST',
        body: form,
      })
      setProject(res.item)
      showSuccess(
        autoResume ? `已上传图片 ${fileName} 并自动继续合成` : `已更新图片 ${fileName}`,
      )
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '上传图片失败')
    } finally {
      setBusy(false)
    }
  }

  const uploadCustomShotVoice = async (shotId: string, file?: File | null) => {
    if (!file || !project) return
    setBusy(true)
    try {
      const form = new FormData()
      form.append('uploadKind', 'voice')
      form.append('projectId', project.id)
      form.append('shotId', shotId)
      form.append('file', file)
      const res = await fetchVideoJSON<{ item: VideoProjectRecord }>(audioApi, {
        method: 'POST',
        body: form,
      })
      setProject(res.item)
      syncDraftsFromProject(res.item, true)
      showSuccess(`已为 ${shotId} 绑定自定义配音录音，点击「局部重算成片」即可生效`)
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '上传自定义配音失败')
    } finally {
      setBusy(false)
    }
  }

  const uploadReferenceImageForShot = async (shotId: string, file?: File | null) => {
    if (!file) return
    setBusy(true)
    try {
      const form = new FormData()
      form.append('uploadKind', 'reference_image')
      form.append('file', file)
      const res = await fetchVideoJSON<{ referenceImagePath: string; fileName: string }>(audioApi, {
        method: 'POST',
        body: form,
      })
      setShotDrafts((prev) => ({
        ...prev,
        [shotId]: { ...prev[shotId], referenceImagePath: res.referenceImagePath },
      }))
      showSuccess(`已上传参考图 ${res.fileName}，点击「修改提示词并重新生图」即可按参考图生成`)
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '上传参考图失败')
    } finally {
      setBusy(false)
    }
  }

  if (loading || !project) {
    return (
      <div className="video-workspace">
        <div className="vw-card" style={{ textAlign: 'center', padding: '48px 24px' }}>
          {loading ? '正在加载视频创作工作台…' : (
            <div role="alert">
              暂时无法读取任务，请确认当前公司和登录状态。无需重复提交。
              <button type="button" className="vw-btn" onClick={() => {
                setLoading(true)
                void loadDetail(true)
              }}>重新加载</button>
              <Link href={listRoute}>返回任务列表</Link>
            </div>
          )}
        </div>
      </div>
    )
  }

  const statusMeta = getStatusMeta(project.status)
  const shots: VideoShotSpec[] = Array.isArray(project.manifest?.shots)
    ? project.manifest.shots
    : []
  const aiShots = shots.filter(
    (s) => s.sourceKind === 'ai_image' || s.sourceKind === 'before_after_pair',
  )
  const wfSteps =
    ((project.workflowState?.steps as Record<string, Record<string, unknown>>) || {})
  const step3Error = String(wfSteps['3_image_supplement']?.error || '')
  const hasVideo = Boolean(project.deliverables?.videoUrl)
  const hasCover = Boolean(project.deliverables?.coverUrl)
  const isRunning = project.status === 'running' || project.status === 'queued'
  const isCurrentApproved =
    project.approvedRevision !== null && project.approvedRevision === project.revision

  return (
    <div className="video-workspace">
      {readError && <div role="status">任务状态更新失败，已保留当前内容。可点击刷新重试。</div>}
      {notice && (
        <div className="vw-alert vw-alert--success" role="status">
          {notice}
        </div>
      )}

      <div className="video-workspace__topbar">
        <div className="video-workspace__title-group">
          <div style={{ marginBottom: 8 }}>
            <Link
              href={listRoute}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 13,
                color: '#687385',
                textDecoration: 'none',
              }}
            >
              <ArrowLeft size={15} />
              返回视频任务列表
            </Link>
          </div>
          <h1>
            {project.shortTitle || project.title}
            <span className={`vw-badge vw-badge--${statusMeta.tone}`}>{statusMeta.label}</span>
            <span className="vw-badge vw-badge--neutral">v{project.revision}</span>
            {isCurrentApproved && (
              <span className="vw-badge vw-badge--success">
                已终审归档 v{project.approvedRevision}
              </span>
            )}
          </h1>
          <p>
            任务编号：{project.jobCode} · 累计费用：<strong>¥{project.spentCny.toFixed(4)}</strong>{' '}
            / {videoBudgetLabel(project.maxBudgetCny)}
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
          <button
            type="button"
            className="vw-btn"
            onClick={() => void loadDetail(false)}
            disabled={busy}
          >
            <RefreshCw size={14} />
            刷新
          </button>

          {!isRunning && (
            <button
              type="button"
              className="vw-btn vw-btn--primary"
              disabled={busy}
              onClick={() => {
                const nextAction =
                  project.status === 'waiting_storyboard_review'
                    ? 'approve_storyboard'
                    : shots.length === 0
                      ? 'run'
                      : 'resume'
                const msg =
                  nextAction === 'run'
                    ? '已重新启动任务，正在从头自动执行流水线'
                    : '已启动继续执行（自动复用已有缓存）'
                void triggerAction(nextAction, undefined, msg)
              }}
            >
              <Play size={14} />
              {project.status === 'waiting_storyboard_review'
                ? '确认文案并一键合成视频'
                : project.status === 'failed' || project.status === 'cancelled'
                  ? shots.length === 0
                    ? '重新开始执行'
                    : '从中断处续跑'
                  : shots.length === 0
                    ? '开始生成视频'
                    : '继续生成 / 合成视频'}
            </button>
          )}

          {isRunning && (
            <button
              type="button"
              className="vw-btn vw-btn--danger"
              disabled={busy}
              onClick={() => void triggerAction('cancel', undefined, '已发送安全取消指令')}
            >
              <StopCircle size={14} />
              取消运行
            </button>
          )}

          {project.status === 'approved' && isCurrentApproved && project.deliverables?.videoMediaId && (
            <Link className="vw-btn" href={`/workspace/${encodeURIComponent(company.slug)}/social/publish?project=${encodeURIComponent(project.id)}`}>
              用于社媒发布
            </Link>
          )}

          {hasVideo && !isCurrentApproved && !isRunning && (
            <button
              type="button"
              className="vw-btn vw-btn--success"
              disabled={busy}
              onClick={() =>
                void triggerAction(
                  'approve_final',
                  undefined,
                  `版本 v${project.revision} 已终审通过并归档至企业 Media 素材库`,
                )
              }
            >
              <CheckCircle2 size={15} />
              审核通过并归档 (v{project.revision})
            </button>
          )}

          <button
            type="button"
            className="vw-btn"
            onClick={() => router.push(`${listRoute}?clone=${encodeURIComponent(project.id)}`)}
          >
            <Copy size={14} />
            复刻变体
          </button>

          {!isRunning && (
            <button
              type="button"
              className="vw-btn vw-btn--danger"
              disabled={busy}
              onClick={async () => {
                if (!window.confirm('确定删除当前视频任务吗？此操作将清理本地工作区缓存且不可恢复。')) return
                setBusy(true)
                try {
                  await fetchVideoJSON<{ ok: boolean }>(baseApi, { method: 'DELETE' })
                  router.push(listRoute)
                } catch (err) {
                  showWorkspaceError(err instanceof Error ? err.message : '删除任务失败')
                  setBusy(false)
                }
              }}
            >
              <Trash2 size={14} />
              删除任务
            </button>
          )}
        </div>
      </div>

      {project.lastError && (
        <div className="vw-alert vw-alert--danger" role="alert">
          <div>
            <strong>执行中断提示：</strong> {project.lastError}
          </div>
          <button
            type="button"
            className="vw-btn vw-btn--sm"
            disabled={busy}
            onClick={() => void triggerAction('resume', undefined, '已从断点继续执行')}
          >
            从断点重试继续
          </button>
        </div>
      )}

      {project.status === 'waiting_storyboard_review' && (
        <div className="vw-alert vw-alert--warning">
          <div>
            <strong>文案与分镜已生成完毕，请先确认文案再选剪辑风格：</strong>{' '}
            您可以先核对下方分镜文案，再点「② 剪辑风格」选定视觉包装（如信息流剪辑），满意后点击右侧按钮自动合成完整成片。
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="vw-btn vw-btn--sm"
              onClick={() => setStudioTab('style')}
            >
              ② 选择剪辑风格
            </button>
            <button
              type="button"
              className="vw-btn vw-btn--primary vw-btn--sm"
              disabled={busy}
              onClick={() =>
                void triggerAction('approve_storyboard', undefined, '已确认文案与剪辑风格，开始自动生图与合成')
              }
            >
              确认文案与风格，继续生成视频
            </button>
          </div>
        </div>
      )}

      {/* 当免费生图额度不足或网络波动进入 waiting_images 时，明确提供 4 种处理方式 */}
      {project.status === 'waiting_images' && (
        <div className="vw-alert vw-alert--warning">
          <div style={{ width: '100%' }}>
            <strong>AI 自动生图暂时挂起（已保留已完成进度，零重复计费）：</strong>
            <p style={{ marginTop: 4, fontSize: 12.5 }}>
              {step3Error ||
                '免费生图通道当前排队或额度暂时受限。您可以任选以下 4 种方式继续生产，无需重做脚本：'}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
              <button
                type="button"
                className="vw-btn vw-btn--sm vw-btn--primary"
                disabled={busy}
                onClick={() =>
                  void triggerAction('retry_images', undefined, '已重新发起免费 AI 生图任务')
                }
              >
                ① 立即重新调用免费生图
              </button>
              <button
                type="button"
                className="vw-btn vw-btn--sm"
                disabled={busy}
                onClick={() =>
                  void triggerAction(
                    'retry_images',
                    { allowPaidImages: true, maxBudgetCny: project.maxBudgetCny },
                    '已授权本次任务启用已配置的备用生图 API 继续生产',
                  )
                }
              >
                ② 启用已授权备用生图 API 继续
              </button>
              <Link className="vw-btn vw-btn--sm" href={`${listRoute}/image-ai`}>
                <ImagePlus size={13} />③ 配置免费 HF_TOKEN / 生图服务商
              </Link>
              <button
                type="button"
                className="vw-btn vw-btn--sm"
                onClick={() => setStudioTab('images')}
              >
                ④ 手动上传备用图或改用实拍镜头
              </button>
              <button
                type="button"
                className="vw-btn vw-btn--sm vw-btn--success"
                disabled={busy}
                onClick={() =>
                  void triggerAction(
                    'fallback_missing_images_to_real',
                    undefined,
                    '已将所有未完成生图镜头一键切换为实拍素材并继续合成',
                  )
                }
              >
                ⑤ 一键全部转实拍继续合成
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 仅在运行或排队中显示极简单行当前进度，非运行态隐藏以保持页面简洁 */}
      {isRunning &&
        (() => {
          const runningStep =
            VIDEO_WORKFLOW_STEPS.find((st) => String(wfSteps[st.key]?.status) === 'running') ||
            VIDEO_WORKFLOW_STEPS.find(
              (st) => !['completed', 'skipped'].includes(String(wfSteps[st.key]?.status || '')),
            )
          return (
            <div
              className="vw-alert vw-alert--warning"
              style={{
                background: '#eff6ff',
                borderColor: '#bfdbfe',
                color: '#1e40af',
                padding: '10px 14px',
              }}
            >
              <div>
                <strong>
                  {project.status === 'queued'
                    ? '任务已排队，等待本地 Worker 领取…'
                    : runningStep
                      ? `正在处理：第 ${runningStep.num}/7 步 · ${runningStep.label}`
                      : '正在处理视频任务…'}
                </strong>
              </div>
              <span style={{ fontSize: 12 }}>更新于 {formatDateTime(project.updatedAt)}</span>
            </div>
          )
        })()}

      <div className="vw-detail-grid">
        {/* 左栏：四合一专业控制工作台（文案分镜 / 剪辑风格 / 配音音乐 / AI 生图） */}
        <div>
          <div className="vw-toolbar" style={{ marginBottom: 14 }}>
            <div className="vw-tabs">
              <button
                type="button"
                className={`vw-tab ${studioTab === 'script' ? 'is-active' : ''}`}
                onClick={() => setStudioTab('script')}
              >
                <Sparkles size={13} style={{ marginRight: 5, verticalAlign: -2 }} />
                ① 文案脚本与分镜 ({shots.length})
              </button>
              <button
                type="button"
                className={`vw-tab ${studioTab === 'style' ? 'is-active' : ''}`}
                onClick={() => setStudioTab('style')}
              >
                <Sliders size={13} style={{ marginRight: 5, verticalAlign: -2 }} />
                ② 剪辑风格与封面样式
              </button>
              <button
                type="button"
                className={`vw-tab ${studioTab === 'audio' ? 'is-active' : ''}`}
                onClick={() => setStudioTab('audio')}
              >
                <Music size={13} style={{ marginRight: 5, verticalAlign: -2 }} />
                ③ 配音与背景音乐
              </button>
              {studioTab === 'images' && (
                <button
                  type="button"
                  className="vw-tab is-active"
                  onClick={() => setStudioTab('images')}
                >
                  <ImageIcon size={13} style={{ marginRight: 5, verticalAlign: -2 }} />
                  ④ AI 补图明细 ({aiShots.length})
                </button>
              )}
            </div>
          </div>

          {/* ==================== Tab 1: 文案脚本与分镜编辑 ==================== */}
          {studioTab === 'script' && (
            <>
              <div className="vw-card">
                <div className="vw-card__header">
                  <h2>标题、封面文案与 AI 重新策划</h2>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="vw-btn vw-btn--sm"
                      onClick={() => setShowReplanBox((v) => !v)}
                    >
                      <Sparkles size={13} />
                      {showReplanBox ? '收起重新生成面板' : '调整方向并重新生成 AI 文案'}
                    </button>
                    <button
                      type="button"
                      className="vw-btn vw-btn--sm vw-btn--primary"
                      disabled={busy || isRunning}
                      onClick={() =>
                        void patchProjectConfig(
                          {
                            shortTitle: shortTitleDraft,
                            publishSummary: publishSummaryDraft,
                            coverHeadlineTop: coverTopDraft,
                            coverHeadlineMain: coverMainDraft,
                            coverSubTag: coverSubDraft,
                            autoRun: false,
                          },
                          '陈述式短标题、封面文字与发布摘要已保存',
                        )
                      }
                    >
                      <Save size={13} />
                      保存标题与封面文案
                    </button>
                  </div>
                </div>

                {showReplanBox && (
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 10,
                      background: '#f7f9fc',
                      border: '1px solid #cbd5e1',
                      marginBottom: 14,
                    }}
                  >
                    <div className="vw-field-grid-3">
                      <div className="vw-field">
                        <label>创作方向</label>
                        <select
                          value={briefDraft.creationDirection}
                          onChange={(e) => {
                            const nextDir = e.target
                              .value as VideoCreativeBrief['creationDirection']
                            setBriefDraft((p) => ({
                              ...p,
                              creationDirection: nextDir,

                            }))
                          }}
                        >
                          {CREATION_DIRECTIONS.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="vw-field-grid">
                      <div className="vw-field" style={{ marginBottom: 8 }}>
                        <label>补充创作要求</label>
                        <textarea
                          style={{ minHeight: 54 }}
                          value={briefDraft.customInstructions}
                          onChange={(e) =>
                            setBriefDraft((p) => ({ ...p, customInstructions: e.target.value }))
                          }
                          placeholder="写明对文案的具体改进要求…"
                        />
                      </div>
                      <div className="vw-field" style={{ marginBottom: 8 }}>
                        <label>优秀文案参考输入</label>
                        <textarea
                          style={{ minHeight: 54 }}
                          value={briefDraft.referenceCopy}
                          onChange={(e) =>
                            setBriefDraft((p) => ({ ...p, referenceCopy: e.target.value }))
                          }
                          placeholder="粘贴参考口播文本…"
                        />
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <label style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <input
                          type="checkbox"
                          checked={briefDraft.realFootageOnly}
                          onChange={(e) =>
                            setBriefDraft((p) => ({ ...p, realFootageOnly: e.target.checked }))
                          }
                        />
                        强制 100% 纯实拍（不生成 AI 补充图）
                      </label>

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="vw-btn vw-btn--sm"
                          disabled={busy || isRunning || replanCopyLoading}
                          onClick={async () => {
                            if (!project?.topicPrompt) return
                            setReplanCopyLoading(true)
                            try {
                              const res = await fetchVideoJSON<{
                                ok: boolean
                                variants?: VideoApprovedCopy[]
                              }>(copyDraftApi, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  topicPrompt: project.topicPrompt,
                                  targetAudience: project.targetAudience,
                                  productIds: project.productIds,
                                  creativeBrief: briefDraft,
                                  styleSpec: styleDraft,
                                  variantCount: 3,
                                  excludeHooks: replanSeenHooks,
                                  excludeArchetypes: replanSeenArchetypes,
                                }),
                              })
                              const list = Array.isArray(res.variants) ? res.variants : []
                              setReplanVariants(list)
                              if (list[0]) {
                                setReplanSelectedId(list[0].id || '')
                                setReplanShortTitle(list[0].shortTitle || '')
                                setReplanCopyText((list[0].paragraphs || []).join('\n') || list[0].fullText || '')
                              }
                              setReplanSeenHooks((prev) =>
                                Array.from(
                                  new Set([
                                    ...prev,
                                    ...list.map((x) => x.hookLine || '').filter(Boolean),
                                  ]),
                                ).slice(-18),
                              )
                              setReplanSeenArchetypes((prev) =>
                                Array.from(
                                  new Set([
                                    ...prev,
                                    ...list.map((x) => x.archetypeId || '').filter(Boolean),
                                  ]),
                                ).slice(-12),
                              )
                              showSuccess('Gemini 4 Hydrogen 已生成 3 套全新切入角度文案供您挑选')
                            } catch (err) {
                              showWorkspaceError(err instanceof Error ? err.message : '生成候选文案失败')
                            } finally {
                              setReplanCopyLoading(false)
                            }
                          }}
                        >
                          <RefreshCw size={13} className={replanCopyLoading ? 'vw-spin' : ''} />
                          {replanCopyLoading
                            ? 'Gemini 4 Hydrogen 思考写稿中…'
                            : replanVariants.length > 0
                              ? '换一批新角度候选文案'
                              : '✨ 先用 Gemini 4 Hydrogen 刷 3 版文案挑选'}
                        </button>

                        <button
                          type="button"
                          className="vw-btn vw-btn--sm vw-btn--primary"
                          disabled={busy || isRunning || replanCopyLoading}
                          onClick={() => {
                            const cleanedLines = replanCopyText
                              .split('\n')
                              .map((s) => s.trim())
                              .filter(Boolean)
                            const matched = replanVariants.find((v) => v.id === replanSelectedId)
                            const approvedCopy: VideoApprovedCopy | undefined =
                              cleanedLines.length > 0
                                ? {
                                    ...(matched || {}),
                                    shortTitle: replanShortTitle.trim() || matched?.shortTitle || '',
                                    hookLine: cleanedLines[0],
                                    paragraphs: cleanedLines,
                                    fullText: cleanedLines.join('\n'),
                                  }
                                : undefined
                            void patchProjectConfig(
                              {
                                creativeBrief: {
                                  ...briefDraft,
                                  ...(approvedCopy ? { approvedCopy } : { approvedCopy: undefined }),
                                },
                                autoRun: true,
                                actionOverride: 'plan_only',
                              },
                              approvedCopy
                                ? '已锁定您选定的 Gemini 4 Hydrogen 文案并重新排布分镜（随后可去 Tab ② 切换剪辑风格）'
                                : '已按新创作方向由 Gemini 4 Hydrogen 重新生成文案与分镜（生成后暂停供您确认）',
                            )
                          }}
                        >
                          {replanCopyText.trim() ? '按选定文案更新分镜预览' : '直接重新生成文案与分镜'}
                        </button>
                      </div>
                    </div>

                    {replanVariants.length > 0 && (
                      <div style={{ marginTop: 12 }}>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                            gap: 10,
                            marginBottom: 10,
                          }}
                        >
                          {replanVariants.map((v, idx) => {
                            const active = v.id === replanSelectedId
                            return (
                              <div
                                key={v.id || idx}
                                onClick={() => {
                                  setReplanSelectedId(v.id || '')
                                  setReplanShortTitle(v.shortTitle || '')
                                  setReplanCopyText((v.paragraphs || []).join('\n') || v.fullText || '')
                                }}
                                style={{
                                  cursor: 'pointer',
                                  padding: 10,
                                  borderRadius: 8,
                                  border: active ? '2px solid #2563eb' : '1px solid #cbd5e1',
                                  background: active ? '#eff6ff' : '#fff',
                                  fontSize: 12,
                                }}
                              >
                                <div style={{ fontWeight: 700, color: '#1e3a8a', marginBottom: 4 }}>
                                  方案 {String.fromCharCode(65 + idx)} · {v.angleLabel}
                                </div>
                                <div style={{ fontWeight: 600, marginBottom: 4 }}>《{v.shortTitle}》</div>
                                <div style={{ color: '#475569', lineHeight: 1.55 }}>
                                  {(v.paragraphs || []).slice(0, 3).join(' ')}…
                                </div>
                              </div>
                            )
                          })}
                        </div>
                        <div className="vw-field" style={{ marginBottom: 0 }}>
                          <label>选定文案微调（每行 1 个镜头，确认后点右上「按选定文案更新分镜预览」）</label>
                          <textarea
                            style={{ minHeight: 105, fontSize: 12.5, lineHeight: 1.65 }}
                            value={replanCopyText}
                            onChange={(e) => setReplanCopyText(e.target.value)}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="vw-field-grid">
                  <div className="vw-field">
                    <label>干货陈述式短标题（不带问号）</label>
                    <input
                      type="text"
                      value={shortTitleDraft}
                      onChange={(e) => setShortTitleDraft(e.target.value)}
                    />
                  </div>
                  <div className="vw-field">
                    <label>3:4 通用封面主大字 / 眉标 / 副标（不含具体企业名）</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="text"
                        style={{ width: '32%' }}
                        value={coverTopDraft}
                        onChange={(e) => setCoverTopDraft(e.target.value)}
                        placeholder="眉标"
                      />
                      <input
                        type="text"
                        style={{ width: '34%' }}
                        value={coverMainDraft}
                        onChange={(e) => setCoverMainDraft(e.target.value)}
                        placeholder="封面主大字"
                      />
                      <input
                        type="text"
                        style={{ width: '34%' }}
                        value={coverSubDraft}
                        onChange={(e) => setCoverSubDraft(e.target.value)}
                        placeholder="副标"
                      />
                    </div>
                  </div>
                </div>

                <div className="vw-field" style={{ marginBottom: 0 }}>
                  <label>短视频发布正文摘要</label>
                  <textarea
                    style={{ minHeight: 56 }}
                    value={publishSummaryDraft}
                    onChange={(e) => setPublishSummaryDraft(e.target.value)}
                  />
                </div>
              </div>

              <div className="vw-card">
                <div className="vw-card__header">
                  <h2>文案与分镜脚本（共 {shots.length} 镜）</h2>
                </div>

                {shots.length === 0 ? (
                  <p style={{ fontSize: 13, color: '#687385', padding: '16px 0' }}>
                    {project.status === 'failed' || project.status === 'cancelled'
                      ? '任务已中断，请点击右上角「重新开始执行」重新生成分镜脚本。'
                      : '正在等待 Worker 生成分镜脚本…'}
                  </p>
                ) : (
                  <div className="vw-shot-list">
                    {shots.map((shot) => {
                      const draft = shotDrafts[shot.shotId] || {
                        sectionTag: shot.sectionTag || '',
                        narrationText: shot.narrationText || '',
                        highlightKeywordsText: (shot.highlightKeywords || []).join('，'),
                        assetId: shot.realAsset?.assetId || '',
                        trimStartSec: String(shot.realAsset?.trimStartSec ?? 0),
                        aiPrompt: shot.aiImage?.prompt || '',
                        aiAfterPrompt: shot.aiImage?.afterPrompt || '',
                        referenceImagePath: shot.aiImage?.referenceImagePath || '',
                      }
                      const updateDraft = (patch: Partial<ShotDraft>) =>
                        setShotDrafts((prev) => ({
                          ...prev,
                          [shot.shotId]: { ...draft, ...patch },
                        }))

                      const credit = shot.sourceKind === 'real_video' ? shot.realAsset?.credit : undefined
                      const thumbUrl = credit && shot.realAsset?.assetId === 'net_commons_video_' + credit.id
                        ? `${audioApi}?kind=network_frame&job=${encodeURIComponent(project.jobCode)}&file=net_commons_video_${encodeURIComponent(credit.id)}.0.jpg`
                        :
                        shot.sourceKind === 'real_video' && shot.realAsset?.assetId
                          ? `/api/workspace/${encodeURIComponent(company.slug)}/video/materials/thumbnail?assetId=${encodeURIComponent(shot.realAsset.assetId)}&idx=0`
                          : shot.aiImage?.fileName
                            ? `${audioApi}?kind=shot_img&job=${encodeURIComponent(project.jobCode)}&file=${encodeURIComponent(shot.aiImage.fileName)}`
                            : null

                      return (
                        <div key={shot.shotId} className="vw-shot-card">
                          <div className="vw-shot-card__head">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <strong>镜头 #{shot.order}</strong>
                              <span className="vw-badge vw-badge--neutral" style={{ fontSize: 11 }}>
                                {credit ? <a target="_blank" rel="noreferrer"
                                  href={`https://commons.wikimedia.org/?curid=${encodeURIComponent(credit.id)}`}>
                                  网络示意 · {credit.author} · {credit.license} ↗
                                </a> : shot.sourceKind === 'real_video' ? '实拍' : 'AI 场景'}
                              </span>
                              {shot.adMotion?.kind && (
                                <span className="vw-badge vw-badge--info" style={{ fontSize: 11 }}>
                                  动效：{{
                                    compare: '分屏对比',
                                    proof: '证据特写',
                                    list: '要点清单',
                                    title: '金句标题',
                                    cta: '行动号召',
                                  }[shot.adMotion.kind] || shot.adMotion.kind}
                                </span>
                              )}
                            </div>

                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="vw-btn vw-btn--sm"
                                onClick={() =>
                                  setExpandedShotEditorId((cur) =>
                                    cur === shot.shotId ? null : shot.shotId,
                                  )
                                }
                              >
                                <Sliders size={12} />
                                {expandedShotEditorId === shot.shotId ? '收起换景' : '换画面 / 微调'}
                              </button>
                              <button
                                type="button"
                                className="vw-btn vw-btn--sm"
                                disabled={busy || isRunning}
                                onClick={() => void saveSingleShot(shot.shotId, false)}
                              >
                                保存修改
                              </button>
                              <button
                                type="button"
                                className="vw-btn vw-btn--sm vw-btn--primary"
                                disabled={busy || isRunning}
                                onClick={() => void saveSingleShot(shot.shotId, true)}
                              >
                                保存并局部重算
                              </button>
                            </div>
                          </div>

                          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                            {thumbUrl && (
                              <img
                                src={thumbUrl}
                                alt={`镜头 ${shot.order} 画面`}
                                onError={(e) => {
                                  ;(e.currentTarget as HTMLImageElement).style.display = 'none'
                                }}
                                style={{
                                  width: 54,
                                  height: 96,
                                  objectFit: 'cover',
                                  borderRadius: 6,
                                  border: '1px solid #cbd5e1',
                                  flexShrink: 0,
                                  background: '#0f172a',
                                }}
                              />
                            )}
                            <div className="vw-field" style={{ marginBottom: 0, flex: 1 }}>
                              <label>口播台词</label>
                              <textarea
                                style={{ minHeight: 74 }}
                                value={draft.narrationText}
                                onChange={(e) => updateDraft({ narrationText: e.target.value })}
                              />
                            </div>
                          </div>

                          {expandedShotEditorId === shot.shotId && (
                            <div
                              style={{
                                marginTop: 10,
                                padding: 12,
                                borderRadius: 8,
                                background: '#f8fafc',
                                border: '1px solid #e2e8f0',
                                display: 'grid',
                                gap: 10,
                              }}
                            >
                              {shot.sourceKind === 'real_video' ? (
                                <>
                                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                    <input
                                      type="search"
                                      value={shotAssetSearch}
                                      onChange={(e) => setShotAssetSearch(e.target.value)}
                                      placeholder="搜索企业实拍素材（分类/描述）…"
                                      style={{
                                        border: '1px solid #cbd5e1',
                                        borderRadius: 6,
                                        padding: '4px 8px',
                                        fontSize: 12,
                                        minWidth: 200,
                                      }}
                                    />
                                    <select
                                      value={draft.assetId}
                                      onChange={(e) => {
                                        const chosen = catalogItems.find((c) => c.asset_id === e.target.value)
                                        updateDraft({
                                          assetId: e.target.value,
                                          trimStartSec: chosen ? String(chosen.clean_window_sec[0] ?? 0) : draft.trimStartSec,
                                        })
                                      }}
                                      style={{
                                        border: '1px solid #cbd5e1',
                                        borderRadius: 6,
                                        padding: '4px 8px',
                                        fontSize: 12,
                                        flex: 1,
                                        minWidth: 220,
                                      }}
                                    >
                                      <option value={draft.assetId}>
                                        当前素材：{draft.assetId || '未指定'}
                                      </option>
                                      {catalogItems
                                        .filter((c) => {
                                          if (c.usable === false) return false
                                          if (!shotAssetSearch.trim()) return true
                                          const q = shotAssetSearch.trim().toLowerCase()
                                          return (
                                            c.category_dir.toLowerCase().includes(q) ||
                                            c.motif_summary.toLowerCase().includes(q) ||
                                            c.asset_id.toLowerCase().includes(q)
                                          )
                                        })
                                        .slice(0, 40)
                                        .map((c) => (
                                          <option key={c.asset_id} value={c.asset_id}>
                                            [{c.category_dir}] {c.asset_id} · {c.motif_summary.slice(0, 22)}
                                          </option>
                                        ))}
                                    </select>
                                    <label style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                      入点(秒):
                                      <input
                                        type="number"
                                        min={0}
                                        step={0.5}
                                        value={draft.trimStartSec}
                                        onChange={(e) => updateDraft({ trimStartSec: e.target.value })}
                                        style={{
                                          width: 64,
                                          border: '1px solid #cbd5e1',
                                          borderRadius: 6,
                                          padding: '3px 6px',
                                          fontSize: 12,
                                        }}
                                      />
                                    </label>
                                  </div>
                                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                    <button
                                      type="button"
                                      className="vw-btn vw-btn--sm vw-btn--primary"
                                      disabled={busy || isRunning}
                                      onClick={() => void saveSingleShot(shot.shotId, true)}
                                    >
                                      应用画面并局部重算
                                    </button>
                                    <button
                                      type="button"
                                      className="vw-btn vw-btn--sm"
                                      disabled={busy || isRunning}
                                      onClick={() =>
                                        void saveSingleShot(shot.shotId, true, undefined, {
                                          sourceKind: 'ai_image',
                                        })
                                      }
                                    >
                                      改用 AI 场景图
                                    </button>
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="vw-field" style={{ marginBottom: 0 }}>
                                    <label style={{ fontSize: 12 }}>AI 场景提示词</label>
                                    <textarea
                                      style={{ minHeight: 54, fontSize: 12 }}
                                      value={draft.aiPrompt}
                                      onChange={(e) => updateDraft({ aiPrompt: e.target.value })}
                                    />
                                  </div>
                                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                                    <button
                                      type="button"
                                      className="vw-btn vw-btn--sm vw-btn--primary"
                                      disabled={busy || isRunning}
                                      onClick={() =>
                                        void saveSingleShot(shot.shotId, true, 'regenerate_image')
                                      }
                                    >
                                      重新生成此镜 AI 图
                                    </button>
                                    {catalogItems.length > 0 && (
                                      <select
                                        defaultValue=""
                                        onChange={(e) => {
                                          if (!e.target.value) return
                                          const chosen = catalogItems.find((c) => c.asset_id === e.target.value)
                                          void patchProjectConfig(
                                            {
                                              shotId: shot.shotId,
                                              sourceKind: 'real_video',
                                              assetId: e.target.value,
                                              trimStartSec: chosen?.clean_window_sec[0] ?? 0,
                                              autoRun: true,
                                            },
                                            `已将 ${shot.shotId} 切换为实拍素材 ${e.target.value}`,
                                          )
                                        }}
                                        style={{
                                          border: '1px solid #cbd5e1',
                                          borderRadius: 6,
                                          padding: '4px 8px',
                                          fontSize: 12,
                                          maxWidth: 280,
                                        }}
                                      >
                                        <option value="">改用企业实拍素材…</option>
                                        {catalogItems
                                          .filter((c) => c.usable !== false)
                                          .slice(0, 30)
                                          .map((c) => (
                                            <option key={c.asset_id} value={c.asset_id}>
                                              [{c.category_dir}] {c.asset_id} · {c.motif_summary.slice(0, 18)}
                                            </option>
                                          ))}
                                      </select>
                                    )}
                                  </div>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {(() => {
                type CreativeReviewState = {
                  status?: string
                  score?: number
                  selected?: number
                  rounds?: Array<{
                    score?: number
                    scores?: Record<string, number>
                    reason?: string
                  }>
                }
                const review = project.workflowState?.creativeReview as CreativeReviewState | undefined
                if (!review || !Array.isArray(review.rounds) || review.rounds.length === 0) return null
                const selectedIdx = typeof review.selected === 'number' ? review.selected : review.rounds.length - 1
                const selectedRound = review.rounds[selectedIdx] || review.rounds[review.rounds.length - 1]
                const totalScore = review.score ?? selectedRound?.score
                const statusBadgeMap: Record<string, { label: string; cls: string }> = {
                  passed: { label: '复审通过', cls: 'vw-badge--success' },
                  needs_review: { label: '建议微调', cls: 'vw-badge--warning' },
                  running: { label: '复审中', cls: 'vw-badge--info' },
                  budget: { label: '预算上限跳过', cls: 'vw-badge--neutral' },
                  unavailable: { label: '暂不可用', cls: 'vw-badge--neutral' },
                }
                const stMeta = statusBadgeMap[String(review.status || '')] || { label: String(review.status || '已评分'), cls: 'vw-badge--neutral' }
                const dimLabels: Record<string, string> = {
                  beauty: '画面美感',
                  match: '图文贴合度',
                  hook: '开头抓停力',
                  rhythm: '剪辑节奏',
                  voice: '配音质感',
                  impact: '信息流冲击力',
                }
                return (
                  <div className="vw-card">
                    <div className="vw-card__header">
                      <h2>AI 6 维导演质检评分</h2>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <span className={`vw-badge ${stMeta.cls}`}>{stMeta.label}</span>
                        {totalScore !== undefined && (
                          <span className="vw-badge vw-badge--success">
                            综合 {Number(totalScore).toFixed(1)} / 100
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
                      {Object.entries(selectedRound?.scores || {}).map(([key, score]) => (
                        <div key={key} style={{ fontSize: 12, padding: '6px 10px', background: '#f8fafc', borderRadius: 6 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                            <span>{dimLabels[key] || key}</span>
                            <strong>{score}</strong>
                          </div>
                          <div style={{ height: 5, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden' }}>
                            <div style={{ width: `${Math.min(100, Math.max(0, Number(score)))}%`, height: '100%', background: '#2860ed' }} />
                          </div>
                        </div>
                      ))}
                    </div>
                    {selectedRound?.reason && (
                      <p style={{ marginTop: 10, fontSize: 12, color: '#475569', lineHeight: 1.5 }}>
                        <strong>复审点评：</strong>{selectedRound.reason}
                      </p>
                    )}
                  </div>
                )
              })()}
            </>
          )}

          {/* ==================== Tab 2: 剪辑风格设置 ==================== */}
          {studioTab === 'style' && (
            <div className="vw-card">
              <div className="vw-card__header">
                <div>
                  <h2>剪辑风格与视觉包装调整</h2>
                  <span style={{ fontSize: 12, color: '#687385' }}>
                    调整剪辑风格不会重新调用 Gemini 4 Hydrogen，也不会重新生成 AI 图片，仅快速重合成包装层
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="vw-btn vw-btn--sm"
                    disabled={busy}
                    onClick={() => void saveAsCompanyDefault('style')}
                  >
                    设为本企业默认风格
                  </button>
                  <button
                    type="button"
                    className="vw-btn vw-btn--sm vw-btn--primary"
                    disabled={busy || isRunning}
                    onClick={() =>
                      void patchProjectConfig(
                        {
                          styleSpec: styleDraft,
                          autoRun: hasVideo || shots.length > 0,
                          actionOverride: 'remux_audio',
                        },
                        '已应用新剪辑风格并加入增量重合成队列（零 API 消耗）',
                      )
                    }
                  >
                    <Film size={13} />
                    应用风格并增量合成成片
                  </button>
                </div>
              </div>

              <VideoStyleConfigPanel value={styleDraft} onChange={setStyleDraft} />
            </div>
          )}

          {/* ==================== Tab 3: 配音与背景音乐管理 ==================== */}
          {studioTab === 'audio' && (
            <div className="vw-card">
              <div className="vw-card__header">
                <div>
                  <h2>配音音色、音量与背景音乐替换</h2>
                  <span style={{ fontSize: 12, color: '#687385' }}>
                    修改背景音乐或混音音量时，不重扫素材、不调 Gemini 4 Hydrogen、不重生图，仅重混音合成
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="vw-btn vw-btn--sm"
                    disabled={busy}
                    onClick={() => void saveAsCompanyDefault('audio')}
                  >
                    设为本企业默认音频配置
                  </button>
                  <button
                    type="button"
                    className="vw-btn vw-btn--sm vw-btn--primary"
                    disabled={busy || isRunning}
                    onClick={() =>
                      void patchProjectConfig(
                        {
                          audioSpec: audioDraft,
                          autoRun: hasVideo || shots.length > 0,
                          actionOverride: 'remux_audio',
                        },
                        '已保存配音与背景音乐设置，正在仅针对音频增量重新合成成片',
                      )
                    }
                  >
                    <Save size={13} />
                    应用音频设置并重合成视频
                  </button>
                </div>
              </div>

              <VideoAudioConfigPanel
                companySlug={company.slug}
                value={audioDraft}
                bgmTracks={bgmTracks}
                onBgmTracksChange={setBgmTracks}
                onChange={setAudioDraft}
                sampleText={shots[0]?.narrationText || project.topicPrompt}
              />
            </div>
          )}

          {/* ==================== Tab 4: AI 生图与提示词管理 ==================== */}
          {studioTab === 'images' && (
            <div className="vw-card">
              <div className="vw-card__header">
                <div>
                  <h2>分镜 AI 生图状态、提示词修改与参考图控制</h2>
                  <span style={{ fontSize: 12, color: '#687385' }}>
                    支持修改提示词单独重新生图、上传参考图对齐色调，或一键将该分镜切换为实拍素材
                  </span>
                </div>
                <Link className="vw-btn vw-btn--sm" href={`${listRoute}/image-ai`}>
                  <ImagePlus size={13} />
                  打开 AI 生图全局设置
                </Link>
              </div>

              {aiShots.length === 0 ? (
                <p style={{ fontSize: 13, color: '#687385', padding: '20px 0' }}>
                  当前视频全部分镜均使用企业真实实拍镜头，无需生成任何 AI 补充图片。
                </p>
              ) : (
                <div style={{ display: 'grid', gap: 14 }}>
                  {aiShots.map((shot) => {
                    const draft = shotDrafts[shot.shotId] || {
                      sectionTag: shot.sectionTag || '',
                      narrationText: shot.narrationText || '',
                      highlightKeywordsText: '',
                      assetId: '',
                      trimStartSec: '0',
                      aiPrompt: shot.aiImage?.prompt || '',
                      aiAfterPrompt: shot.aiImage?.afterPrompt || '',
                      referenceImagePath: shot.aiImage?.referenceImagePath || '',
                    }
                    const fileName = shot.aiImage?.fileName || `${shot.shotId}_scene.png`
                    const thumbUrl = `${audioApi}?kind=shot_img&job=${encodeURIComponent(
                      project.jobCode,
                    )}&file=${encodeURIComponent(fileName)}&rev=${project.revision}`

                    return (
                      <div key={shot.shotId} className="vw-shot-card">
                        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                          <div
                            style={{
                              width: 96,
                              height: 170,
                              borderRadius: 8,
                              background: '#0f172a',
                              overflow: 'hidden',
                              flexShrink: 0,
                              display: 'grid',
                              placeItems: 'center',
                              color: '#94a3b8',
                              fontSize: 11,
                              textAlign: 'center',
                            }}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={thumbUrl}
                              alt={fileName}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              onError={(e) => {
                                ;(e.currentTarget as HTMLImageElement).style.display = 'none'
                              }}
                            />
                          </div>

                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                                marginBottom: 8,
                              }}
                            >
                              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                <strong>
                                  镜头 #{shot.order} ({shot.shotId}) · {fileName}
                                </strong>
                                {shot.aiImage?.lastProviderUsed && (
                                  <span className="vw-badge vw-badge--success">
                                    通道: {shot.aiImage.lastProviderUsed}
                                  </span>
                                )}
                              </div>

                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                <label className="vw-btn vw-btn--sm" style={{ cursor: 'pointer' }}>
                                  <Upload size={12} />
                                  选参考图
                                  <input
                                    type="file"
                                    accept="image/*,.heic,.heif"
                                    style={{ display: 'none' }}
                                    onChange={(e) =>
                                      void uploadReferenceImageForShot(
                                        shot.shotId,
                                        e.target.files?.[0],
                                      )
                                    }
                                  />
                                </label>

                                <label className="vw-btn vw-btn--sm" style={{ cursor: 'pointer' }}>
                                  <Upload size={12} />
                                  手动传图备用
                                  <input
                                    type="file"
                                    accept="image/*,.heic,.heif"
                                    style={{ display: 'none' }}
                                    onChange={(e) =>
                                      void uploadSupplementImage(
                                        fileName,
                                        e.target.files?.[0],
                                        true,
                                      )
                                    }
                                  />
                                </label>

                                <button
                                  type="button"
                                  className="vw-btn vw-btn--sm vw-btn--primary"
                                  disabled={busy || isRunning}
                                  onClick={() =>
                                    void saveSingleShot(
                                      shot.shotId,
                                      true,
                                      'regenerate_image',
                                    )
                                  }
                                >
                                  <RefreshCw size={12} />
                                  保存提示词并重新生图
                                </button>
                              </div>
                            </div>

                            {shot.aiImage?.lastError && (
                              <p style={{ fontSize: 12, color: '#b45309', marginBottom: 6 }}>
                                状态说明：{shot.aiImage.lastError}
                              </p>
                            )}

                            <div className="vw-field" style={{ marginBottom: 8 }}>
                              <label>生图提示词（可直接修改场景描述后点击右上「保存提示词并重新生图」）</label>
                              <textarea
                                style={{ minHeight: 62 }}
                                value={draft.aiPrompt}
                                onChange={(e) =>
                                  setShotDrafts((prev) => ({
                                    ...prev,
                                    [shot.shotId]: { ...draft, aiPrompt: e.target.value },
                                  }))
                                }
                              />
                            </div>

                            {catalogItems.length > 0 && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <span style={{ fontSize: 12, color: '#687385' }}>
                                  不想用 AI 图？直接替换为实拍：
                                </span>
                                <select
                                  defaultValue=""
                                  style={{
                                    border: '1px solid #cbd5e1',
                                    borderRadius: 6,
                                    padding: '4px 8px',
                                    fontSize: 12,
                                    maxWidth: 320,
                                  }}
                                  onChange={(e) => {
                                    if (!e.target.value) return
                                    const chosen = catalogItems.find(
                                      (c) => c.asset_id === e.target.value,
                                    )
                                    void patchProjectConfig(
                                      {
                                        shotId: shot.shotId,
                                        assetId: e.target.value,
                                        trimStartSec: chosen?.clean_window_sec[0] ?? 0,
                                        autoRun: true,
                                      },
                                      `已将 ${shot.shotId} 切换为实拍素材 ${e.target.value} 并启动继续合成`,
                                    )
                                  }}
                                >
                                  <option value="">选择一条实拍素材直接替代此分镜…</option>
                                  {catalogItems.slice(0, 30).map((c) => (
                                    <option key={c.asset_id} value={c.asset_id}>
                                      [{c.category_dir}] {c.asset_id} · {c.motif_summary.slice(0, 16)}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 右栏固定预览与交付面板 */}
        <div className="vw-preview-sticky">
          <div className="vw-card">
            <div className="vw-card__header">
              <h2>成片预览与交付物下载</h2>
              {project.deliverables?.videoMediaId && (
                <span className="vw-badge vw-badge--success">
                  Media #{project.deliverables.videoMediaId}
                </span>
              )}
            </div>

            <div className="vw-player-box">
              {hasVideo ? (
                <video
                  key={`${project.id}-v${project.revision}-${project.deliverables?.renderedAt || project.updatedAt}`}
                  controls
                  playsInline
                  preload="metadata"
                  poster={
                    hasCover
                      ? `${baseApi}/download?kind=cover&rev=${project.revision}&t=${encodeURIComponent(project.deliverables?.renderedAt || project.updatedAt)}`
                      : undefined
                  }
                  src={`${baseApi}/download?kind=video&rev=${project.revision}&t=${encodeURIComponent(project.deliverables?.renderedAt || project.updatedAt)}`}
                />
              ) : (
                <div style={{ padding: 24, textAlign: 'center', fontSize: 13 }}>
                  <Film size={28} style={{ marginBottom: 8, opacity: 0.7 }} />
                  <div>
                    {project.status === 'waiting_storyboard_review'
                      ? '文案分镜待您确认'
                      : '成片合成后在此直接预览'}
                  </div>
                </div>
              )}
            </div>

            <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
              <a
                className={`vw-btn ${hasVideo ? 'vw-btn--primary' : ''}`}
                href={
                  hasVideo
                    ? `${baseApi}/download?kind=video&download=1&t=${encodeURIComponent(project.deliverables?.renderedAt || project.updatedAt)}`
                    : undefined
                }
                style={{
                  width: '100%',
                  justifyContent: 'center',
                  ...(!hasVideo ? { pointerEvents: 'none', opacity: 0.5 } : {}),
                }}
              >
                <Download size={14} />
                下载视频 (MP4)
              </a>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <a
                  className="vw-btn vw-btn--sm"
                  href={
                    hasCover
                      ? `${baseApi}/download?kind=cover&download=1&t=${encodeURIComponent(project.deliverables?.renderedAt || project.updatedAt)}`
                      : undefined
                  }
                  style={{
                    justifyContent: 'center',
                    ...(!hasCover ? { pointerEvents: 'none', opacity: 0.5 } : {}),
                  }}
                >
                  <ImageIcon size={13} />
                  下载 3:4 封面
                </a>
                <a
                  className="vw-btn vw-btn--sm"
                  href={
                    hasVideo
                      ? `${baseApi}/download?kind=srt&download=1&t=${encodeURIComponent(project.deliverables?.renderedAt || project.updatedAt)}`
                      : undefined
                  }
                  style={{
                    justifyContent: 'center',
                    ...(!hasVideo ? { pointerEvents: 'none', opacity: 0.5 } : {}),
                  }}
                >
                  <Download size={13} />
                  下载 SRT 字幕
                </a>
              </div>

              {shots.length > 0 && (
                <div style={{ marginTop: 6, borderTop: '1px solid #e2e8f0', paddingTop: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div className="vw-tabs">
                      <button
                        type="button"
                        className={`vw-tab ${previewTab === 'copy' ? 'is-active' : ''}`}
                        onClick={() => setPreviewTab('copy')}
                      >
                        口播全文
                      </button>
                      <button
                        type="button"
                        className={`vw-tab ${previewTab === 'srt' ? 'is-active' : ''}`}
                        onClick={() => setPreviewTab('srt')}
                      >
                        字幕时间轴
                      </button>
                    </div>
                    <button
                      type="button"
                      className="vw-btn vw-btn--sm"
                      onClick={() => {
                        const txt = shots.map((s) => s.narrationText).filter(Boolean).join('\n')
                        void navigator.clipboard?.writeText(txt).then(() => showSuccess('已复制完整口播文案'))
                      }}
                    >
                      <Copy size={12} />
                      复制
                    </button>
                  </div>
                  <div
                    style={{
                      maxHeight: 160,
                      overflowY: 'auto',
                      fontSize: 12,
                      lineHeight: 1.6,
                      color: '#334155',
                      background: '#f8fafc',
                      padding: 10,
                      borderRadius: 8,
                    }}
                  >
                    {previewTab === 'copy'
                      ? shots.map((s) => (
                          <div key={s.shotId} style={{ marginBottom: 4 }}>
                            <strong>#{s.order}</strong> {s.narrationText}
                          </div>
                        ))
                      : shots.map((s) => (
                          <div key={s.shotId} style={{ marginBottom: 6 }}>
                            <strong>#{s.order}</strong>{' '}
                            {(s.build?.captions || []).map((c, idx) => (
                              <span key={idx}>
                                [{(c.startMs / 1000).toFixed(1)}s] {c.text}{' '}
                              </span>
                            ))}
                          </div>
                        ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
