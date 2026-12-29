'use client'

import Link from 'next/link'
import { videoCompanyBudgetCny, videoBudgetLabel } from '@/platform/video/budget-policy'
import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  KeyRound,
  RefreshCw,
  Save,
  ShieldAlert,
  Zap,
} from 'lucide-react'
import type { WorkspaceCompany } from '@/platform/workspace'
import type { VideoImageAIConfig, VideoImageProviderStatus } from '@/platform/video/types'
import { showWorkspaceError } from '../TransientNotice/WorkspaceFeedback'
import { fetchVideoJSON, useVideoNotice } from './status-helpers'
import { VideoTtsConfigPanel } from './VideoTtsConfigPanel'
import './video-workspace.css'

type ImageAIRecord = {
  projectId: string
  jobCode: string
  projectTitle: string
  shotId: string
  fileName: string
  prompt: string
  providerUsed: string
  ready: boolean
  lastError: string
  previewUrl: string | null
}

type DirectorStatus = {
  connected: boolean
  source: 'tenant' | 'global' | 'none'
  tenantConnected: boolean
  globalConnected: boolean
  tenantMaskedKey: string
  globalMaskedKey: string
  model: string
}

type ImageAIResponse = {
  imageAIConfig: VideoImageAIConfig
  providers: VideoImageProviderStatus[]
  directorStatus?: DirectorStatus
  recentRecords: ImageAIRecord[]
}

export function VideoImageAIClient({ company }: { company: WorkspaceCompany }) {
  const { notice, showSuccess } = useVideoNotice()
  const api = `/api/workspace/${encodeURIComponent(company.slug)}/video/image-ai`
  const listRoute = `/workspace/${encodeURIComponent(company.slug)}/video`

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testingId, setTestingId] = useState<string>('')
  const [showKeyConfig, setShowKeyConfig] = useState(false)

  const [config, setConfig] = useState<VideoImageAIConfig>({
    defaultProvider: 'hf_flux_free',
    freeFirstStrategy: true,
    allowPaidFallback: false,
    maxImageBudgetCny: 1.0,
    geminiModel: 'gemini-nano-banana-3',
    geminiImageSize: '1K',
  })
  const [providers, setProviders] = useState<VideoImageProviderStatus[]>([])
  const [directorStatus, setDirectorStatus] = useState<DirectorStatus | null>(null)
  const [records, setRecords] = useState<ImageAIRecord[]>([])

  // 密钥输入框（仅在用户输入新值时提交覆盖，绝不明文回显旧密钥）
  const [hfTokenInput, setHfTokenInput] = useState('')
  const [geminiKeyInput, setGeminiKeyInput] = useState('')
  const [globalDirectorKeyInput, setGlobalDirectorKeyInput] = useState('')

  const loadData = useCallback(async () => {
    const res = await fetchVideoJSON<ImageAIResponse>(api)
    setConfig(res.imageAIConfig)
    setProviders(res.providers)
    setDirectorStatus(res.directorStatus || null)
    setRecords(res.recentRecords || [])
    setLoading(false)
  }, [api])

  useEffect(() => {
    void loadData().catch((err: Error) => {
      showWorkspaceError(err.message)
      setLoading(false)
    })
  }, [loadData])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const payload: Record<string, unknown> = { imageAIConfig: config }
      if (hfTokenInput.trim()) payload.hfToken = hfTokenInput.trim()
      if (geminiKeyInput.trim()) payload.geminiApiKey = geminiKeyInput.trim()
      if (globalDirectorKeyInput.trim()) {
        payload.globalDirectorApiKey = globalDirectorKeyInput.trim()
      }

      const res = await fetchVideoJSON<{
        imageAIConfig: VideoImageAIConfig
        providers: VideoImageProviderStatus[]
        directorStatus?: DirectorStatus
      }>(api, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      setConfig(res.imageAIConfig)
      setProviders(res.providers)
      if (res.directorStatus) setDirectorStatus(res.directorStatus)
      setHfTokenInput('')
      setGeminiKeyInput('')
      setGlobalDirectorKeyInput('')
      showSuccess('AI 生图与编导密钥配置已保存并即时对后台 Worker 生效')
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '保存生图设置失败')
    } finally {
      setSaving(false)
    }
  }

  const handleClearKey = async (envKey: string) => {
    setSaving(true)
    try {
      const res = await fetchVideoJSON<{
        imageAIConfig: VideoImageAIConfig
        providers: VideoImageProviderStatus[]
        directorStatus?: DirectorStatus
      }>(api, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearKey: envKey, imageAIConfig: config }),
      })
      setProviders(res.providers)
      if (res.directorStatus) setDirectorStatus(res.directorStatus)
      showSuccess(`已清除 ${envKey}`)
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '清除密钥失败')
    } finally {
      setSaving(false)
    }
  }

  const handleSetDefaultProvider = async (providerId: VideoImageAIConfig['defaultProvider']) => {
    setSaving(true)
    try {
      const nextConfig: VideoImageAIConfig = {
        ...config,
        defaultProvider: providerId,
        freeFirstStrategy: providerId === 'hf_flux_free',
      }
      const res = await fetchVideoJSON<{
        imageAIConfig: VideoImageAIConfig
        providers: VideoImageProviderStatus[]
      }>(api, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageAIConfig: nextConfig }),
      })
      setConfig(res.imageAIConfig)
      setProviders(res.providers)
      showSuccess(
        providerId === 'gemini_nano_banana'
          ? '已将 Google Nano Banana 3 设为默认生图通道'
          : '已将 HuggingFace FLUX.1-schnell 设为默认生图通道',
      )
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '切换默认通道失败')
    } finally {
      setSaving(false)
    }
  }

  const handleTestProvider = async (providerId: string) => {
    setTestingId(providerId)
    try {
      const res = await fetchVideoJSON<{ ok: boolean; message: string }>(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId }),
      })
      if (res.ok) showSuccess(res.message)
      else showWorkspaceError(res.message)
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '连通性检测失败')
    } finally {
      setTestingId('')
    }
  }

  return (
    <div className="video-workspace">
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
            <ImagePlus size={22} />
            模型配置 · {company.name}
          </h1>
          <p>
            为当前公司配置编导、生图与配音模型。密钥和默认配置按公司隔离。
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`vw-btn ${showKeyConfig ? 'vw-btn--primary' : ''}`}
            aria-expanded={showKeyConfig}
            onClick={() => setShowKeyConfig((v) => !v)}
          >
            <KeyRound size={14} />
            {showKeyConfig ? '收起 API Key 配置' : '配置 API Key'}
          </button>
          <button type="button" className="vw-btn" onClick={() => void loadData()}>
            <RefreshCw size={14} />
            刷新状态
          </button>
        </div>
      </div>

      {/* 顶置 API Key 与生图参数配置表单（点击右上角「配置 API Key」后第一屏立即可见） */}
      {showKeyConfig && (
        <form className="vw-card" onSubmit={(e) => void handleSave(e)}>
          <div className="vw-card__header">
            <h2>API Key 与生图参数配置</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="vw-btn vw-btn--sm"
                onClick={() => setShowKeyConfig(false)}
              >
                收起
              </button>
              <button type="submit" className="vw-btn vw-btn--primary vw-btn--sm" disabled={saving}>
                <Save size={14} />
                {saving ? '保存中…' : '保存配置'}
              </button>
            </div>
          </div>

          <div className="vw-field-grid">
            <div className="vw-field">
              <label>
                本公司专属 GEMINI_API_KEY（仅「{company.name}」使用：优先用于编导 + Nano Banana 3 生图）
              </label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="password"
                  style={{ flex: 1 }}
                  value={geminiKeyInput}
                  onChange={(e) => setGeminiKeyInput(e.target.value)}
                  placeholder={
                    directorStatus?.tenantConnected
                      ? `已配置 ${directorStatus.tenantMaskedKey}（留空保持不变）`
                      : '输入 AIza... 为当前公司单独配置（留空则共享全局编导 Key）'
                  }
                />
                {providers.find((p) => p.id === 'gemini_nano_banana')?.maskedKey && (
                  <button
                    type="button"
                    className="vw-btn vw-btn--sm vw-btn--danger"
                    onClick={() => void handleClearKey('GEMINI_API_KEY')}
                  >
                    清除
                  </button>
                )}
              </div>
            </div>

            <div className="vw-field">
              <label>
                全公司通用 Gemini 编导 Key（GEMINI_DIRECTOR_API_KEY · 所有未单独配置的公司共享文案与编导，不用于生图）
              </label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="password"
                  style={{ flex: 1 }}
                  value={globalDirectorKeyInput}
                  onChange={(e) => setGlobalDirectorKeyInput(e.target.value)}
                  placeholder={
                    directorStatus?.globalConnected
                      ? `已配置 ${directorStatus.globalMaskedKey}（留空保持不变）`
                      : '输入 AIza... 设为全公司通用编导 Key'
                  }
                />
                {directorStatus?.globalConnected && (
                  <button
                    type="button"
                    className="vw-btn vw-btn--sm vw-btn--danger"
                    onClick={() => void handleClearKey('GEMINI_DIRECTOR_API_KEY')}
                  >
                    清除
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="vw-field-grid">
            <div className="vw-field">
              <label>
                全公司通用 HF_TOKEN（免费 HuggingFace 访问令牌，升级至每日 5 分钟独立 ZeroGPU 免费额度）
              </label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="password"
                  style={{ flex: 1 }}
                  value={hfTokenInput}
                  onChange={(e) => setHfTokenInput(e.target.value)}
                  placeholder={
                    providers.find((p) => p.id === 'hf_flux_free')?.maskedKey
                      ? `已配置 ${providers.find((p) => p.id === 'hf_flux_free')?.maskedKey}（留空保持不变）`
                      : '输入 hf_xxx 覆盖保存（留空保持不变）'
                  }
                />
                {providers.find((p) => p.id === 'hf_flux_free')?.maskedKey && (
                  <button
                    type="button"
                    className="vw-btn vw-btn--sm vw-btn--danger"
                    onClick={() => void handleClearKey('HF_TOKEN')}
                  >
                    清除
                  </button>
                )}
              </div>
            </div>

            <div className="vw-field">
              <label>默认首选生图通道（可自由选择任一已接通通道）</label>
              <select
                value={config.defaultProvider}
                onChange={(e) => {
                  const nextProv = e.target.value as VideoImageAIConfig['defaultProvider']
                  setConfig((prev) => ({
                    ...prev,
                    defaultProvider: nextProv,
                    freeFirstStrategy: nextProv === 'hf_flux_free',
                  }))
                }}
              >
                <option value="hf_flux_free">HuggingFace FLUX.1-schnell（免费开源）</option>
                <option value="gemini_nano_banana">
                  Google Nano Banana 3（原生中文 / 2K 高清 / 参考图融合）
                </option>
              </select>
            </div>
          </div>

          <div className="vw-field-grid">
            <div className="vw-field">
              <label>Nano Banana 3 输出分辨率（仅选用 Nano Banana 3 时生效）</label>
              <select
                value={config.geminiImageSize || '1K'}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    geminiModel: 'gemini-nano-banana-3',
                    geminiImageSize: e.target.value as '1K' | '2K',
                  }))
                }
              >
                <option value="1K">1K 标清写实（约 $0.0336/张 · 9:16 竖屏最省额度）</option>
                <option value="2K">2K 超清细节（约 $0.0504/张 · 建筑纹理更锐利）</option>
              </select>
            </div>

            <div className="vw-field" style={{ display: 'flex', alignItems: 'flex-end' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={config.allowPaidFallback}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, allowPaidFallback: e.target.checked }))
                  }
                />
                <span>
                  当免费 FLUX 额度耗尽时自动回退到 Nano Banana 3（当前公司：{videoBudgetLabel(videoCompanyBudgetCny(company.slug))}）
                </span>
              </label>
            </div>
          </div>

          <p style={{ fontSize: 12, color: '#687385', marginTop: 4 }}>
            注：如需为「{company.name}」单独配置按量计费的 Gemini 配音密钥，请在下方「配音供应商与默认模型」区域填写。
          </p>
        </form>
      )}

      <section className="vw-card" aria-label="文案与分镜编导配置">
        <div className="vw-card__header">
          <h2>文案与分镜编导 · Gemini 4 Hydrogen</h2>
          {!loading && (
            directorStatus?.connected ? (
              <span className="vw-badge vw-badge--success">
                <CheckCircle2 size={12} />
                {directorStatus.source === 'tenant'
                  ? `已接通 · 本公司专属密钥 (${directorStatus.tenantMaskedKey})`
                  : `已接通 · 全公司共享编导密钥 (${directorStatus.globalMaskedKey})`}
              </span>
            ) : (
              <span className="vw-badge vw-badge--waiting">
                <ShieldAlert size={12} /> 未配置密钥
              </span>
            )
          )}
        </div>
        <article className="vw-model-provider-card is-default">
          <h3>Gemini 4 Hydrogen（gemini-4-hydrogen）</h3>
          <p>负责看素材关键帧、拆分镜头、选片与安排 AI 场景。初步口播文案与分镜编导均由 Gemini 4 Hydrogen 完成，文案可在制作前编辑确认。</p>
          <p>
            {loading
              ? '正在读取密钥状态…'
              : directorStatus?.source === 'tenant'
                ? `当前使用「${company.name}」专属 Gemini API Key（${directorStatus.tenantMaskedKey}），与本公司 Nano Banana 3 生图共用；配音密钥独立。`
                : directorStatus?.source === 'global'
                  ? `当前使用全公司共享的 Gemini 编导密钥（${directorStatus.globalMaskedKey}），可直接生成文案与分镜；如需本公司专属生图/高配额通道，可点击右上角「配置 API Key」单独配置。`
                  : '尚未配置本公司或全公司共享的 Gemini 编导密钥，请点击右上角「配置 API Key」填写。'}
          </p>
          <div style={{ display: 'flex', gap: 8, paddingTop: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="vw-btn vw-btn--sm"
              disabled={testingId === 'gemini_director'}
              onClick={() => void handleTestProvider('gemini_director')}
            >
              <Zap size={13} />
              {testingId === 'gemini_director' ? '检测中…' : '实测编导连通性'}
            </button>
            {!showKeyConfig && (
              <button
                type="button"
                className="vw-btn vw-btn--sm"
                onClick={() => setShowKeyConfig(true)}
              >
                <KeyRound size={13} />
                配置密钥
              </button>
            )}
          </div>
        </article>
      </section>

      <VideoTtsConfigPanel key={company.id} company={company} showKeyConfig={showKeyConfig} />

      {/* 一、生图供应商状态卡片（直接支持一键设为默认通道） */}
      <div className="vw-card">
        <div className="vw-card__header">
          <h2>生图供应商与默认通道（支持任意切换默认）</h2>
        </div>

        {loading ? (
          <p style={{ color: '#687385', fontSize: 13 }}>正在检测生图供应商状态…</p>
        ) : (
          <div className="vw-preset-grid">
            {providers.map((p) => {
              const isDefault = config.defaultProvider === p.id
              return (
                <div
                  key={p.id}
                  className={`vw-model-provider-card ${p.connected ? 'has-key' : ''} ${isDefault ? 'is-default' : ''}`}
                >
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        marginBottom: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        {isDefault && <span className="vw-badge vw-badge--info">✓ 当前默认</span>}
                        <span className="vw-badge vw-badge--neutral">{p.tierLabel}</span>
                      </div>
                      {p.connected ? (
                        <span className="vw-badge vw-badge--success">
                          <CheckCircle2 size={12} /> 已接通可用
                        </span>
                      ) : (
                        <span className="vw-badge vw-badge--waiting">
                          <ShieldAlert size={12} /> 未配置密钥
                        </span>
                      )}
                    </div>
                    <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>{p.name}</h3>
                    <div style={{ fontSize: 12, color: '#334155', marginBottom: 6 }}>
                      {p.authMode}
                      {p.maskedKey ? ` (${p.maskedKey})` : ''} · {p.unitPriceLabel}
                    </div>
                    <p style={{ fontSize: 12, color: '#687385', lineHeight: 1.5 }}>{p.statusNote}</p>
                  </div>

                  <div style={{ display: 'flex', gap: 8, paddingTop: 6, flexWrap: 'wrap' }}>
                    {isDefault ? (
                      <button type="button" className="vw-btn vw-btn--sm vw-btn--primary" disabled>
                        <CheckCircle2 size={13} />
                        当前默认通道
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="vw-btn vw-btn--sm vw-btn--primary"
                        disabled={saving || !p.connected}
                        onClick={() => void handleSetDefaultProvider(p.id)}
                        title={!p.connected ? '请先点击右上角「配置 API Key」填入密钥' : ''}
                      >
                        设为默认通道
                      </button>
                    )}
                    <button
                      type="button"
                      className="vw-btn vw-btn--sm"
                      disabled={testingId === p.id}
                      onClick={() => void handleTestProvider(p.id)}
                    >
                      <Zap size={13} />
                      {testingId === p.id ? '检测中…' : '实测连通性'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* 三、近期任务生图记录与状态查看 */}
      <div className="vw-card">
        <div className="vw-card__header">
          <h2>本企业视频分镜生图结果与调用状态 ({records.length})</h2>
          <span style={{ fontSize: 12, color: '#687385' }}>
            点击「进入任务改提示词 / 重生」可单独修改某张图的提示词或参考图并重新生成
          </span>
        </div>

        {records.length === 0 ? (
          <p style={{ fontSize: 13, color: '#687385', padding: '18px 0', textAlign: 'center' }}>
            暂无 AI 补充图片记录（纯实拍视频无需生成 AI 图片）。
          </p>
        ) : (
          <div className="vw-table-wrap">
            <table className="vw-table">
              <thead>
                <tr>
                  <th>预览</th>
                  <th>所属任务 / 分镜</th>
                  <th>生图提示词摘要</th>
                  <th>生成通道与状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {records.map((rec) => (
                  <tr key={`${rec.jobCode}-${rec.shotId}-${rec.fileName}`}>
                    <td>
                      {rec.previewUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={rec.previewUrl}
                          alt={rec.fileName}
                          style={{
                            width: 48,
                            height: 84,
                            objectFit: 'cover',
                            borderRadius: 6,
                            border: '1px solid #e5e8ef',
                          }}
                        />
                      ) : (
                        <span className="vw-badge vw-badge--waiting">待生成</span>
                      )}
                    </td>
                    <td>
                      <strong style={{ display: 'block' }}>{rec.projectTitle}</strong>
                      <span className="vw-project-sub">
                        {rec.jobCode} · {rec.shotId} ({rec.fileName})
                      </span>
                    </td>
                    <td style={{ maxWidth: 420, fontSize: 12, color: '#475569' }}>
                      {rec.prompt.slice(0, 110)}
                      {rec.prompt.length > 110 ? '…' : ''}
                    </td>
                    <td>
                      {rec.ready ? (
                        <span className="vw-badge vw-badge--success">{rec.providerUsed}</span>
                      ) : (
                        <span className="vw-badge vw-badge--waiting">待补全</span>
                      )}
                      {rec.lastError && (
                        <span className="vw-project-sub" style={{ color: '#b45309', maxWidth: 240 }}>
                          {rec.lastError}
                        </span>
                      )}
                    </td>
                    <td>
                      <Link
                        className="vw-btn vw-btn--sm"
                        href={`${listRoute}/${rec.projectId}?tab=images`}
                      >
                        <ExternalLink size={13} />
                        改提示词 / 重生
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
