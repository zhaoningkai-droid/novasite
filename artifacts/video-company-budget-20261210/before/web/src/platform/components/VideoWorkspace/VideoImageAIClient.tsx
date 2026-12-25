'use client'

import Link from 'next/link'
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

type ImageAIResponse = {
  imageAIConfig: VideoImageAIConfig
  providers: VideoImageProviderStatus[]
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
  const [records, setRecords] = useState<ImageAIRecord[]>([])

  // 密钥输入框（仅在用户输入新值时提交覆盖，绝不明文回显旧密钥）
  const [hfTokenInput, setHfTokenInput] = useState('')
  const [geminiKeyInput, setGeminiKeyInput] = useState('')

  const loadData = useCallback(async () => {
    const res = await fetchVideoJSON<ImageAIResponse>(api)
    setConfig(res.imageAIConfig)
    setProviders(res.providers)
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

      const res = await fetchVideoJSON<{
        imageAIConfig: VideoImageAIConfig
        providers: VideoImageProviderStatus[]
      }>(api, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      setConfig(res.imageAIConfig)
      setProviders(res.providers)
      setHfTokenInput('')
      setGeminiKeyInput('')
      showSuccess('AI 生图策略与供应商配置已保存并即时对后台 Worker 生效')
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
      }>(api, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearKey: envKey, imageAIConfig: config }),
      })
      setProviders(res.providers)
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

      <section className="vw-card" aria-label="文案与分镜编导配置">
        <div className="vw-card__header"><h2>文案与分镜编导 · Gemini 4 Hydrogen</h2></div>
        <article className="vw-model-provider-card is-default">
          <h3>Gemini 4 Hydrogen（gemini-4-hydrogen）</h3>
          <p>负责看素材关键帧、拆分镜头、选片与安排 AI 场景。初步口播文案与分镜编导均由 Gemini 4 Hydrogen 完成，文案可在制作前编辑确认。</p>
          <p>{loading ? '正在读取本公司密钥状态…' : providers.find((p) => p.id === 'gemini_nano_banana')?.connected
            ? '已配置本公司 Gemini API Key，与本公司生图共用；配音密钥独立。'
            : '未配置本公司 Gemini API Key，请点击右上角「配置 API Key」填写。'}</p>
          <p>普通任务至少安排一个 AI 场景镜头；纯实拍模式不生图。分镜审核确认后才生成图片与视频。新任务及重新规划分镜时生效。</p>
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

      {/* 二、API Key 与详细策略配置表单（默认折叠隐藏，点击右上角「配置 API Key」展开） */}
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
          </div>

          <div className="vw-field-grid">
            <div className="vw-field">
              <label>
                配置 HF_TOKEN（免费 HuggingFace 访问令牌，升级至每日 5 分钟独立 ZeroGPU 免费额度）
              </label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="password"
                  style={{ flex: 1 }}
                  value={hfTokenInput}
                  onChange={(e) => setHfTokenInput(e.target.value)}
                  placeholder="输入 hf_xxx 覆盖保存（留空保持不变）"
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
              <label>
                配置本公司 GEMINI_API_KEY（Gemini 4 Hydrogen 文案、编导与 Nano Banana 3 生图共用）
              </label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="password"
                  style={{ flex: 1 }}
                  value={geminiKeyInput}
                  onChange={(e) => setGeminiKeyInput(e.target.value)}
                  placeholder="输入 AIza... 覆盖保存（留空保持不变）"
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
          </div>

          <div className="vw-switch-grid">
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={config.allowPaidFallback}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, allowPaidFallback: e.target.checked }))
                }
              />
              <span>
                当默认免费 FLUX 额度耗尽时，允许自动回退到已配置的 Nano Banana 3（单任务生图预算上限 ¥
                <input
                  type="number"
                  step="0.2"
                  min="0"
                  max="20"
                  value={config.maxImageBudgetCny}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      maxImageBudgetCny: Number(e.target.value || 0),
                    }))
                  }
                  style={{
                    width: 64,
                    margin: '0 4px',
                    padding: '2px 6px',
                    border: '1px solid #cbd5e1',
                    borderRadius: 5,
                  }}
                />
                元）
              </span>
            </label>
          </div>
        </form>
      )}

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
