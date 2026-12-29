'use client'

import { useEffect, useState, type ChangeEvent } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  ImagePlus,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Rocket,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react'
import type {
  AiBuilderSession,
  AiSiteDraft,
  UploadedImageAsset,
} from '@/platform/ai-builder/schema'
import './ai-builder.scss'

type TemplateOption = { id: number; key: string; name: string }
type CompanyOption = { id: number; name: string; slug: string }

const LOCALE_OPTIONS = [
  { code: 'zh', label: '简体中文' },
  { code: 'en', label: '英语' },
  { code: 'es', label: '西班牙语' },
  { code: 'de', label: '德语' },
  { code: 'fr', label: '法语' },
  { code: 'pt', label: '葡萄牙语' },
  { code: 'ru', label: '俄语' },
  { code: 'ar', label: '阿拉伯语' },
  { code: 'ja', label: '日语' },
  { code: 'ko', label: '韩语' },
  { code: 'id', label: '印尼语' },
]

const STATUS_LABELS: Record<string, string> = {
  draft: '收料草稿',
  analyzed: 'AI 已分析',
  building: '建站生成中',
  preview: '待审核预览',
  confirmed: '客户已确认',
  delivered: '已发布交付',
}

export function AiBuilderClient({
  initialSessions,
  templates,
  companies,
}: {
  initialSessions: AiBuilderSession[]
  templates: TemplateOption[]
  companies: CompanyOption[]
}) {
  const [sessions, setSessions] = useState<AiBuilderSession[]>(initialSessions)
  const [activeId, setActiveId] = useState<string>(initialSessions[0]?.id || '')
  const [step, setStep] = useState<number>(() => {
    const first = initialSessions[0]
    if (!first) return 1
    if (first.status === 'delivered') return 5
    if (first.status === 'preview' || first.status === 'confirmed') return 4
    if (first.aiDraft) return 2
    return 1
  })

  const activeSession = sessions.find((s) => s.id === activeId) || null

  const [rawText, setRawText] = useState(activeSession?.rawText || '')
  const [uploadedImages, setUploadedImages] = useState<UploadedImageAsset[]>(
    activeSession?.uploadedImages || [],
  )
  const [draft, setDraft] = useState<AiSiteDraft | null>(activeSession?.aiDraft || null)
  const [selectedTemplateKey, setSelectedTemplateKey] = useState(
    activeSession?.selectedTemplateKey || templates[0]?.key || '',
  )
  const [targetLocales, setTargetLocales] = useState<string[]>(
    activeSession?.targetLocales || ['en'],
  )
  const [defaultLocale, setDefaultLocale] = useState(activeSession?.defaultLocale || 'en')
  const [existingTenantId, setExistingTenantId] = useState<string>('')
  const [submitTranslation, setSubmitTranslation] = useState(false)
  const [draftTab, setDraftTab] = useState<'company' | 'products' | 'cases' | 'contact'>('company')

  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [copiedMsg, setCopiedMsg] = useState('')
  const [progress, setProgress] = useState<{
    total: number
    completed: number
    running: number
    queued: number
    failed: number
  } | null>(null)

  const syncFromSession = (s: AiBuilderSession) => {
    setActiveId(s.id)
    setRawText(s.rawText || '')
    setUploadedImages(s.uploadedImages || [])
    setDraft(s.aiDraft || null)
    setSelectedTemplateKey(s.selectedTemplateKey || templates[0]?.key || '')
    setTargetLocales(s.targetLocales?.length ? s.targetLocales : ['en'])
    setDefaultLocale(s.defaultLocale || 'en')
    setExistingTenantId(s.tenantId ? String(s.tenantId) : '')
    if (s.status === 'delivered') setStep(5)
    else if (s.status === 'preview' || s.status === 'confirmed') setStep(4)
    else if (s.aiDraft) setStep(2)
    else setStep(1)
  }

  const upsertSession = (s: AiBuilderSession) => {
    setSessions((prev) => {
      const exists = prev.some((item) => item.id === s.id)
      return exists ? prev.map((item) => (item.id === s.id ? s : item)) : [s, ...prev]
    })
  }

  // 预览页自动轮询翻译队列进度
  useEffect(() => {
    if (step !== 4 || !activeSession?.tenantId) return
    let cancelled = false
    const poll = async () => {
      try {
        const res = await fetch('/api/platform/ai-builder/action', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'translation-progress', sessionId: activeSession.id }),
        })
        if (!res.ok) return
        const data = (await res.json()) as {
          total: number
          completed: number
          running: number
          queued: number
          failed: number
        }
        if (!cancelled) setProgress(data)
      } catch {
        // ignore poll errors
      }
    }
    void poll()
    const timer = setInterval(() => void poll(), 5000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [step, activeSession?.id, activeSession?.tenantId])

  const handleNewSession = async () => {
    setError('')
    setNotice('')
    setBusy('new')
    try {
      const res = await fetch('/api/platform/ai-builder/sessions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: '新建 AI 建站任务',
          targetLocales: ['en'],
          defaultLocale: 'en',
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || '创建失败')
      upsertSession(data.session)
      syncFromSession(data.session)
      setStep(1)
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建任务失败')
    } finally {
      setBusy('')
    }
  }

  const handleDeleteSession = async (id: string) => {
    if (!confirm('确认删除这条历史建站任务记录吗？（已创建的公司网站不会被删除）')) return
    try {
      const res = await fetch(`/api/platform/ai-builder/sessions?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
      if (!res.ok) return
      const rest = sessions.filter((s) => s.id !== id)
      setSessions(rest)
      if (activeId === id) {
        if (rest[0]) syncFromSession(rest[0])
        else {
          setActiveId('')
          setRawText('')
          setUploadedImages([])
          setDraft(null)
          setStep(1)
        }
      }
    } catch {
      // ignore
    }
  }

  const handleUploadFiles = async (e: ChangeEvent<HTMLInputElement>, kind: 'doc' | 'image') => {
    const files = e.target.files
    if (!files?.length) return
    setError('')
    setNotice('')
    setBusy(`upload-${kind}`)
    try {
      const form = new FormData()
      if (!activeId) throw new Error('请先点击“新建填站任务”，再上传企业资料或图片。')
      form.append('sessionId', activeId)
      form.append('kind', kind)
      Array.from(files).forEach((f) => form.append('files', f))
      const res = await fetch('/api/platform/ai-builder/upload', { method: 'POST', body: form })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || '上传失败')
      if (Array.isArray(data.images) && data.images.length) {
        setUploadedImages((prev) => [...prev, ...data.images])
        setNotice(`已上传 ${data.images.length} 张图片并保存到当前任务。AI 会尝试按文件名匹配，匹配不明确时请在产品审核页手工指定。`)
      }
      if (data.extractedText) {
        setRawText((prev) => (prev ? `${prev}\n\n${data.extractedText}` : data.extractedText))
        setNotice(data.warnings?.length ? `文档内容已提取。请检查提示：${data.warnings.join('；')}` : '文档内容已提取并合并到资料框，请核对后再提交分析。')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '文件解析失败')
    } finally {
      setBusy('')
      e.target.value = ''
    }
  }

  const applyLocalePreset = (preset: 'bilingual' | '4lang' | '8lang') => {
    const next = preset === 'bilingual' ? ['zh', 'en'] : preset === '4lang' ? ['zh', 'en', 'es', 'de'] : ['zh', 'en', 'es', 'de', 'fr', 'ru', 'ar', 'id']
    setTargetLocales(next)
    if (!next.includes(defaultLocale)) setDefaultLocale(next[0])
  }

  const toggleLocale = (code: string) => {
    setTargetLocales((prev) => {
      const next = prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
      if (!next.length) return prev
      if (!next.includes(defaultLocale)) setDefaultLocale(next[0])
      return next
    })
  }

  const handleAnalyze = async () => {
    setError('')
    setNotice('')
    setBusy('analyze')
    try {
      const res = await fetch('/api/platform/ai-builder/analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sessionId: activeId || undefined,
          rawText,
          uploadedImages,
          targetLocales,
          defaultLocale,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || 'AI 分析失败')
      upsertSession(data.session)
      syncFromSession(data.session)
      setStep(2)
      setNotice('AI 初稿已生成。请逐项核对企业资料、产品参数和配图，未匹配图片不会自动替代。')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI 分析失败')
    } finally {
      setBusy('')
    }
  }

  const handleSaveDraft = async () => {
    if (!activeSession || !draft) return
    setBusy('save')
    setError('')
    try {
      const res = await fetch('/api/platform/ai-builder/sessions', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          id: activeSession.id,
          title: draft.companyName,
          rawText,
          uploadedImages,
          aiDraft: draft,
          selectedTemplateKey,
          targetLocales,
          defaultLocale,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || '保存失败')
      upsertSession(data.session)
      setNotice('草稿已保存。')
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    } finally {
      setBusy('')
    }
  }

  const handleSaveMaterials = async () => {
    if (!activeSession) return
    setBusy('save-materials')
    setError('')
    setNotice('')
    try {
      const res = await fetch('/api/platform/ai-builder/sessions', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          id: activeSession.id,
          title: activeSession.title || '资料收集草稿',
          rawText,
          selectedTemplateKey,
          targetLocales,
          defaultLocale,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || '保存失败')
      upsertSession(data.session)
      setNotice('企业资料和公开语言已保存，可稍后返回继续。')
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    } finally {
      setBusy('')
    }
  }

  const handleBuild = async () => {
    if (!activeSession || !draft) return
    setError('')
    setNotice('')
    setBusy('build')
    try {
      const res = await fetch('/api/platform/ai-builder/build', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sessionId: activeSession.id,
          draft,
          selectedTemplateKey,
          targetLocales,
          defaultLocale,
          existingTenantId: existingTenantId ? Number(existingTenantId) : null,
          autoTranslate: submitTranslation,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || '建站生成失败')
      upsertSession(data.session)
      syncFromSession(data.session)
      setStep(4)
      setNotice(data.summary?.translationSubmitted ? '网站草稿已生成，翻译任务已提交。提交成功不代表翻译完成，请查看任务状态并审核译文。' : '网站草稿已生成。当前未启动模型翻译任务，请核对内容并按需安排翻译。')
    } catch (err) {
      setError(err instanceof Error ? err.message : '建站生成失败')
    } finally {
      setBusy('')
    }
  }

  const handleSwitchTemplate = async (key: string) => {
    if (!activeSession?.tenantId) return
    setBusy(`tpl-${key}`)
    setError('')
    try {
      const res = await fetch('/api/platform/ai-builder/action', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'switch-template',
          sessionId: activeSession.id,
          templateKey: key,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || '切换失败')
      upsertSession(data.session)
      setSelectedTemplateKey(key)
      setNotice(`已无损切换为「${data.templateName}」，刷新预览页面即可看到新风格效果。`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '切换模板失败')
    } finally {
      setBusy('')
    }
  }

  const handleConfirm = async () => {
    if (!activeSession) return
    setBusy('confirm')
    try {
      const res = await fetch('/api/platform/ai-builder/action', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'set-status',
          sessionId: activeSession.id,
          status: 'confirmed',
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || '更新失败')
      upsertSession(data.session)
      setStep(5)
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新状态失败')
    } finally {
      setBusy('')
    }
  }

  const handlePublish = async () => {
    if (!activeSession) return
    setBusy('publish')
    setError('')
    try {
      const res = await fetch('/api/platform/ai-builder/action', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'publish', sessionId: activeSession.id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || '发布失败')
      upsertSession(data.session)
      setNotice('网站已正式发布上线！')
    } catch (err) {
      setError(err instanceof Error ? err.message : '发布失败')
    } finally {
      setBusy('')
    }
  }

  const copyText = (text: string, label: string) => {
    void navigator.clipboard.writeText(text)
    setCopiedMsg(label)
    setTimeout(() => setCopiedMsg(''), 2000)
  }

  const previewUrl = activeSession?.buildSummary?.previewUrl
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}${activeSession.buildSummary.previewUrl}`
    : ''

  return (
    <main className="ai-builder">
      <header className="ai-builder__topbar">
        <div className="ai-builder__topbar-left">
          <Link className="ai-builder__back" href="/workspace/companies">
            <ArrowLeft size={16} />
            返回公司列表
          </Link>
          <div>
            <h1>
              <Sparkles size={19} />
              AI 智能填站工作台
            </h1>
            <p>先解析资料与生成标准数据包，再自由匹配或随时无损切换任意模板</p>
          </div>
        </div>
        <button
          className="ai-builder__btn ai-builder__btn--primary"
          disabled={Boolean(busy)}
          onClick={handleNewSession}
          type="button"
        >
          <Plus size={16} />
          新建填站任务
        </button>
      </header>

      <div className="ai-builder__body">
        <aside className="ai-builder__sidebar">
          <div className="ai-builder__sidebar-head">历史填站任务 ({sessions.length})</div>
          <div className="ai-builder__session-list">
            {sessions.map((s) => (
              <div
                className={`ai-builder__session-item ${s.id === activeId ? 'is-active' : ''}`}
                key={s.id}
              >
                <button
                  className="ai-builder__session-select"
                  onClick={() => syncFromSession(s)}
                  type="button"
                >
                  <strong>{s.title}</strong>
                  <span>{STATUS_LABELS[s.status] || s.status}</span>
                </button>
                <button
                  aria-label="删除任务"
                  className="ai-builder__session-del"
                  onClick={() => void handleDeleteSession(s.id)}
                  type="button"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {!sessions.length && (
              <p className="ai-builder__empty">暂无任务，直接右侧填资料即可开始。</p>
            )}
          </div>
        </aside>

        <section className="ai-builder__main">
          <nav aria-label="填站步骤" className="ai-builder__steps">
            {[
              [1, 'A. 提交企业资料'],
              [2, 'B/D. 核对 AI 文案与产品'],
              [3, 'C. 匹配网站模板'],
              [4, 'E/F/G. 预览与换模板确认'],
              [5, 'H. 上线与交付'],
            ].map(([idx, label]) => {
              const n = Number(idx)
              const disabled = (n >= 2 && !draft) || (n >= 4 && !activeSession?.buildSummary)
              return (
                <button
                  className={`ai-builder__step ${step === n ? 'is-active' : ''} ${step > n ? 'is-done' : ''}`}
                  disabled={disabled}
                  key={n}
                  onClick={() => setStep(n)}
                  type="button"
                >
                  <span>{step > n ? <Check size={14} /> : n}</span>
                  {label}
                </button>
              )
            })}
          </nav>

          {error && <div className="ai-builder__alert ai-builder__alert--error">{error}</div>}
          {notice && <div className="ai-builder__alert ai-builder__alert--ok">{notice}</div>}

          {step === 1 && (
            <div className="ai-builder__panel">
              <div className="ai-builder__grid-2">
                <div className="ai-builder__field">
                  <label>建站目标</label>
                  <select
                    value={existingTenantId}
                    onChange={(e) => setExistingTenantId(e.target.value)}
                  >
                    <option value="">自动创建一家新公司（推荐）</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        导入已有公司：{c.name} (/{c.slug})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="ai-builder__field">
                  <label>前台默认兜底语言（海外访客识别不到国家 IP 时展示）</label>
                  <select
                    aria-label="网站默认公开语言"
                    value={defaultLocale}
                    onChange={(e) => setDefaultLocale(e.target.value)}
                  >
                    {LOCALE_OPTIONS.filter((l) => targetLocales.includes(l.code)).map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label} ({l.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="ai-builder__field">
                <div className="ai-builder__label-row">
                  <label>网站公开语言（可不公开中文；后台操作界面仍为中文）</label>
                  <div className="ai-builder__presets">
                    <button onClick={() => applyLocalePreset('bilingual')} type="button">
                      中英双语
                    </button>
                    <button onClick={() => applyLocalePreset('4lang')} type="button">
                      4 国语言
                    </button>
                    <button onClick={() => applyLocalePreset('8lang')} type="button">
                      8 国语言
                    </button>
                  </div>
                </div>
                <div className="ai-builder__locales">
                  {LOCALE_OPTIONS.map((l) => (
                    <label className="ai-builder__chip" key={l.code}>
                      <input
                        checked={targetLocales.includes(l.code)}
                        onChange={() => toggleLocale(l.code)}
                        type="checkbox"
                      />
                      {l.label}
                    </label>
                  ))}
                </div>
              </div>

              {!activeId && <p className="ai-builder__tip">请先点“新建填站任务”，每个任务的图片会隔离保存，避免串到其他客户。</p>}
              <div className="ai-builder__upload-row">
                <label className="ai-builder__upload-box">
                  <Upload size={18} />
                  <span>
                    {busy === 'upload-doc'
                      ? '正在解析文档...'
                      : '上传客户资料表 / 文档（.xlsx / .docx / .txt）'}
                  </span>
                  <input
                    accept=".xlsx,.docx,.txt,.md,.csv"
                    hidden
                    multiple
                    onChange={(e) => void handleUploadFiles(e, 'doc')}
                    type="file"
                  />
                </label>
                <label className="ai-builder__upload-box">
                  <ImagePlus size={18} />
                  <span>
                    {busy === 'upload-image'
                      ? '正在上传图片...'
                      : `批量上传产品/企业图片（已传 ${uploadedImages.length} 张）`}
                  </span>
                  <input
                    accept="image/*"
                    hidden
                    multiple
                    onChange={(e) => void handleUploadFiles(e, 'image')}
                    type="file"
                  />
                </label>
              </div>

              {uploadedImages.length > 0 && (
                <div className="ai-builder__image-strip">
                  {uploadedImages.map((img) => (
                    <div className="ai-builder__thumb" key={img.id}>
                      <img alt={img.filename} src={img.url} />
                      <span title={img.filename}>{img.filename}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="ai-builder__field">
                <label>客户企业与产品原始资料（可直接粘贴微信聊天记录、简介、参数或由上方文档自动抽取）</label>
                <textarea
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="例如：公司名、主营产品清单、材质规格、联系方式、核心优势等..."
                  rows={11}
                  value={rawText}
                />
              </div>

              <div className="ai-builder__actions">
                <button
                  className="ai-builder__btn"
                  disabled={Boolean(busy) || !activeSession}
                  onClick={() => void handleSaveMaterials()}
                  type="button"
                >
                  <FileText size={16} />
                  保存收料草稿
                </button>
                <button
                  className="ai-builder__btn ai-builder__btn--primary"
                  disabled={Boolean(busy) || rawText.trim().length < 15}
                  onClick={() => void handleAnalyze()}
                  type="button"
                >
                  {busy === 'analyze' ? (
                    <>
                      <Loader2 className="spin" size={16} />
                      AI 正在分析行业、生成文案与匹配模板...
                    </>
                  ) : (
                    <>
                      <Sparkles size={16} />
                      AI 智能分析并生成整站草稿
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {step === 2 && draft && (
            <div className="ai-builder__panel">
              <div className="ai-builder__subtabs">
                {[
                  ['company', '企业与首页文案'],
                  ['products', `产品与参数 (${draft.products.length})`],
                  ['cases', `案例与 FAQ (${draft.cases.length}/${draft.faqs.length})`],
                  ['contact', '联系方式与 SEO'],
                ].map(([k, label]) => (
                  <button
                    className={draftTab === k ? 'is-active' : ''}
                    key={k}
                    onClick={() => setDraftTab(k as typeof draftTab)}
                    type="button"
                  >
                    {label}
                  </button>
                ))}
              </div>

              {draftTab === 'company' && (
                <div className="ai-builder__grid-2">
                  <div className="ai-builder__field">
                    <label>企业中文名</label>
                    <input
                      onChange={(e) => setDraft({ ...draft, companyName: e.target.value })}
                      value={draft.companyName}
                    />
                  </div>
                  <div className="ai-builder__field">
                    <label>英文名 / URL Slug 建议</label>
                    <input
                      onChange={(e) => setDraft({ ...draft, suggestedSlug: e.target.value })}
                      value={draft.suggestedSlug}
                    />
                  </div>
                  <div className="ai-builder__field">
                    <label>所属行业</label>
                    <input
                      onChange={(e) => setDraft({ ...draft, industry: e.target.value })}
                      value={draft.industry}
                    />
                  </div>
                  <div className="ai-builder__field">
                    <label>品牌标语 (Tagline)</label>
                    <input
                      onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
                      value={draft.tagline}
                    />
                  </div>
                  <div className="ai-builder__field ai-builder__field--full">
                    <label>主 Banner 标题</label>
                    <input
                      onChange={(e) => {
                        const banners = [...draft.homepage.banners]
                        if (banners[0]) banners[0] = { ...banners[0], title: e.target.value }
                        setDraft({ ...draft, homepage: { ...draft.homepage, banners } })
                      }}
                      value={draft.homepage.banners[0]?.title || ''}
                    />
                  </div>
                  <div className="ai-builder__field ai-builder__field--full">
                    <label>企业简介</label>
                    <textarea
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          homepage: { ...draft.homepage, companyIntro: e.target.value },
                        })
                      }
                      rows={4}
                      value={draft.homepage.companyIntro}
                    />
                  </div>
                </div>
              )}

              {draftTab === 'products' && (
                <div className="ai-builder__product-list">
                  {draft.products.map((p, idx) => (
                    <div className="ai-builder__product-card" key={`${p.title}-${idx}`}>
                      {p.imageUrl ? <img alt={p.title} src={p.imageUrl} /> : <div className="ai-builder__image-missing">暂无已匹配客户图片</div>}
                      <div className="ai-builder__product-body">
                        <div className="ai-builder__grid-2">
                          <label>产品名称<input aria-label={`产品名称 ${idx + 1}`} onChange={(e) => { const next = [...draft.products]; next[idx] = { ...next[idx], title: e.target.value }; setDraft({ ...draft, products: next }) }} value={p.title} /></label>
                          <label>产品分类<input aria-label={`产品分类 ${idx + 1}`} onChange={(e) => { const next = [...draft.products]; next[idx] = { ...next[idx], category: e.target.value }; setDraft({ ...draft, products: next }) }} value={p.category} /></label>
                          <label>产品型号<input aria-label={`产品型号 ${idx + 1}`} onChange={(e) => { const next = [...draft.products]; next[idx] = { ...next[idx], model: e.target.value }; setDraft({ ...draft, products: next }) }} value={p.model || ''} /></label>
                        </div>
                        <label>产品摘要<textarea onChange={(e) => { const next = [...draft.products]; next[idx] = { ...next[idx], summary: e.target.value }; setDraft({ ...draft, products: next }) }} rows={2} value={p.summary} /></label>
                        <label>产品详情<textarea aria-label={`产品详情 ${idx + 1}`} onChange={(e) => { const next = [...draft.products]; next[idx] = { ...next[idx], detailHtml: e.target.value }; setDraft({ ...draft, products: next }) }} rows={4} value={(p.detailHtml || '').replace(/<[^>]*>/g, ' ').trim()} /></label>
                        <fieldset className="ai-builder__image-match"><legend>为此产品指定图片，可多选，最多 5 张</legend>
                          {uploadedImages.length ? uploadedImages.map((image) => <label key={image.id}><input checked={(p.imageMediaIds || (p.imageMediaId ? [p.imageMediaId] : [])).includes(image.id)} disabled={!(p.imageMediaIds || (p.imageMediaId ? [p.imageMediaId] : [])).includes(image.id) && (p.imageMediaIds || (p.imageMediaId ? [p.imageMediaId] : [])).length >= 5} onChange={(e) => { const next=[...draft.products]; const selected=next[idx].imageMediaIds || (next[idx].imageMediaId ? [next[idx].imageMediaId] : []); const ids=e.target.checked ? [...selected,image.id] : selected.filter((id) => id !== image.id); next[idx]={...next[idx],imageMediaIds:ids,imageMediaId:ids[0],imageUrl:uploadedImages.find((item)=>item.id===ids[0])?.url || ''}; setDraft({...draft,products:next}) }} type="checkbox" />{image.filename}</label>) : <p>本任务尚未上传图片</p>}
                        </fieldset>
                        <div className="ai-builder__spec-review">
                          <strong>产品参数（保留原单位与数值，逐项核对）</strong>
                          {p.specs.map((spec, specIndex) => <div className="ai-builder__grid-2" key={specIndex}><input aria-label={`产品 ${idx + 1} 参数名称 ${specIndex + 1}`} onChange={(e) => {const products=[...draft.products];const specs=[...products[idx].specs];specs[specIndex]={...specs[specIndex],label:e.target.value};products[idx]={...products[idx],specs};setDraft({...draft,products})}} value={spec.label}/><input aria-label={`产品 ${idx + 1} 参数值 ${specIndex + 1}`} onChange={(e) => {const products=[...draft.products];const specs=[...products[idx].specs];specs[specIndex]={...specs[specIndex],value:e.target.value};products[idx]={...products[idx],specs};setDraft({...draft,products})}} value={spec.value}/><button onClick={() => {const products=[...draft.products];products[idx]={...products[idx],specs:products[idx].specs.filter((_,i)=>i!==specIndex)};setDraft({...draft,products})}} type="button">删除参数</button></div>)}
                          <button onClick={() => {const products=[...draft.products];products[idx]={...products[idx],specs:[...products[idx].specs,{group:'Technical data',label:'',value:''}]};setDraft({...draft,products})}} type="button">新增参数</button>
                        </div>
                        <small>
                          {p.imageMediaIds?.length || p.imageMediaId ? `已匹配 ${p.imageMediaIds?.length || 1} 张当前任务图片` : '没有匹配客户图片 · 需人工上传或指定，不会套用其他企业素材'} ·{' '}
                          {p.specs.length} 项已提取规格参数
                        </small>
                        <button className="ai-builder__btn" onClick={() => setDraft({...draft,products:draft.products.filter((_, productIndex)=>productIndex!==idx)})} type="button">移除这款产品</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {draftTab === 'cases' && (
                <div className="ai-builder__grid-2">
                  <div>
                    <h3>工程/合作案例 ({draft.cases.length})</h3>
                    {draft.cases.map((c, i) => (
                      <div className="ai-builder__mini-card" key={i}>
                        <strong>{c.title}</strong>
                        <p>{c.summary}</p>
                      </div>
                    ))}
                  </div>
                  <div>
                    <h3>买家常见问题 ({draft.faqs.length})</h3>
                    {draft.faqs.map((f, i) => (
                      <div className="ai-builder__mini-card" key={i}>
                        <strong>{f.question}</strong>
                        <p>{f.answer}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {draftTab === 'contact' && (
                <div className="ai-builder__grid-2">
                  <div className="ai-builder__field">
                    <label>联系邮箱</label>
                    <input
                      onChange={(e) =>
                        setDraft({ ...draft, contact: { ...draft.contact, email: e.target.value } })
                      }
                      value={draft.contact.email}
                    />
                  </div>
                  <div className="ai-builder__field">
                    <label>联系电话</label>
                    <input
                      onChange={(e) =>
                        setDraft({ ...draft, contact: { ...draft.contact, phone: e.target.value } })
                      }
                      value={draft.contact.phone}
                    />
                  </div>
                  <div className="ai-builder__field">
                    <label>WhatsApp</label>
                    <input
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          contact: { ...draft.contact, whatsapp: e.target.value },
                        })
                      }
                      value={draft.contact.whatsapp}
                    />
                  </div>
                  <div className="ai-builder__field">
                    <label>公司地址</label>
                    <input
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          contact: { ...draft.contact, address: e.target.value },
                        })
                      }
                      value={draft.contact.address}
                    />
                  </div>
                </div>
              )}

              <div className="ai-builder__actions">
                <button
                  className="ai-builder__btn"
                  disabled={Boolean(busy)}
                  onClick={() => void handleSaveDraft()}
                  type="button"
                >
                  <FileText size={16} />
                  保存草稿
                </button>
                <button
                  className="ai-builder__btn ai-builder__btn--primary"
                  onClick={() => setStep(3)}
                  type="button"
                >
                  下一步：选择/匹配网站模板
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          )}

          {step === 3 && draft && (
            <div className="ai-builder__panel">
              <div className="ai-builder__tip">
                <Layers size={18} />
                <div>
                  <strong>资料已与模板彻底解耦</strong>
                  <p>先用 AI 推荐模板建站，生成预览后您仍可在第 4 步一键切换平台任意模板，所有文案与产品零丢失。</p>
                </div>
              </div>

              {activeSession?.recommendedTemplates?.length ? (
                <>
                  <h3>AI 智能推荐模板（Top 3）</h3>
                  <div className="ai-builder__tpl-grid">
                    {activeSession.recommendedTemplates.map((rec) => (
                      <button
                        className={`ai-builder__tpl-card ${selectedTemplateKey === rec.key ? 'is-selected' : ''}`}
                        key={rec.key}
                        onClick={() => setSelectedTemplateKey(rec.key)}
                        type="button"
                      >
                        <div className="ai-builder__tpl-head">
                          <strong>{rec.name}</strong>
                          <span>匹配度 {rec.score}%</span>
                        </div>
                        <p>{rec.reason}</p>
                      </button>
                    ))}
                  </div>
                </>
              ) : null}

              <h3>全部可用模板（任选其一）</h3>
              <div className="ai-builder__tpl-chips">
                {templates.map((t) => (
                  <button
                    className={selectedTemplateKey === t.key ? 'is-selected' : ''}
                    key={t.key}
                    onClick={() => setSelectedTemplateKey(t.key)}
                    type="button"
                  >
                    {t.name}
                  </button>
                ))}
              </div>

              <label className="ai-builder__translation-opt-in">
                <input checked={submitTranslation} onChange={(event) => setSubmitTranslation(event.target.checked)} type="checkbox" />
                提交 AI 多语言翻译任务（可能产生模型用量；提交后仍需人工核对完成状态与译文）
              </label>
              {targetLocales.length > 1 && (
                <p className="ai-builder__translation-hint">
                  翻译来源为网站默认语言（{LOCALE_OPTIONS.find((item) => item.code === defaultLocale)?.label || defaultLocale}），目标语言为{' '}
                  {targetLocales.filter((locale) => locale !== defaultLocale).map((locale) => LOCALE_OPTIONS.find((item) => item.code === locale)?.label || locale).join('、') || '无'}。
                  {submitTranslation
                    ? '已勾选，建站后会提交全站和产品翻译任务。提交成功不等于翻译完成。'
                    : '当前未勾选，预览站只保证默认语言内容。正式交付前须完成其他语言翻译并核对。'}
                </p>
              )}
              <div className="ai-builder__actions">
                <button className="ai-builder__btn" onClick={() => setStep(2)} type="button">
                  返回修改资料
                </button>
                <button
                  className="ai-builder__btn ai-builder__btn--primary"
                  disabled={Boolean(busy)}
                  onClick={() => void handleBuild()}
                  type="button"
                >
                  {busy === 'build' ? (
                    <>
                      <Loader2 className="spin" size={16} />
                      正在创建隔离的预览草稿...
                    </>
                  ) : (
                    <>
                      <Rocket size={16} />
                      生成网站预览草稿
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {step === 4 && activeSession?.buildSummary && (
            <div className="ai-builder__panel">
              <div className="ai-builder__summary-banner">
                <CheckCircle2 size={22} />
                <div>
                  <strong>{activeSession.buildSummary.name} 已生成预览站！</strong>
                  <p>
                    已自动落库 {activeSession.buildSummary.createdCounts.categories} 个分类、
                    {activeSession.buildSummary.createdCounts.products} 个产品、
                    {activeSession.buildSummary.createdCounts.cases} 个案例、
                    {activeSession.buildSummary.createdCounts.faqs} 条 FAQ。
                  </p>
                </div>
                <div className="ai-builder__summary-links">
                  <a
                    className="ai-builder__btn ai-builder__btn--primary"
                    href={activeSession.buildSummary.previewUrl}
                    rel="noreferrer"
                    target="_blank"
                  >
                    打开默认预览站 <ExternalLink size={15} />
                  </a>
                  {targetLocales.includes('zh') && <a
                    className="ai-builder__btn"
                    href={activeSession.buildSummary.zhPreviewUrl}
                    rel="noreferrer"
                    target="_blank"
                  >
                    打开中文站 <ExternalLink size={15} />
                  </a>}
                </div>
              </div>

              {activeSession.buildSummary.warnings?.length > 0 && (
                <ul className="ai-builder__translation-hint" aria-label="建站和翻译提示">
                  {activeSession.buildSummary.warnings.map((warning, index) => <li key={`${index}-${warning}`}>{warning}</li>)}
                </ul>
              )}

              {targetLocales.length > 1 && (
                <div className="ai-builder__progress">
                  <div className="ai-builder__progress-head">
                    <span>
                      {!progress || progress.total === 0
                        ? activeSession.buildSummary.translationSubmitted > 0
                          ? `已提交 ${activeSession.buildSummary.translationSubmitted} 项整站翻译任务，等待任务状态写入。`
                          : '尚未提交整站翻译任务。'
                        : `整站翻译任务：已完成 ${progress.completed} / ${progress.total} 项，失败 ${progress.failed}${progress.running > 0 || progress.queued > 0
                          ? `（运行中 ${progress.running}，排队 ${progress.queued}）`
                          : progress.failed > 0 ? '（部分失败，需人工检查或重试）' : '（全部完成）'}`}
                    </span>
                    <RefreshCw
                      className={progress && (progress.running > 0 || progress.queued > 0) ? 'spin' : ''}
                      size={14}
                    />
                  </div>
                  {progress && progress.total > 0 && <div className="ai-builder__progress-bar">
                    <div
                      style={{
                        width: `${Math.round((progress.completed / Math.max(progress.total, 1)) * 100)}%`,
                      }}
                    />
                  </div>}
                </div>
              )}

              <div className="ai-builder__switch-box">
                <h3>
                  一键无损切换模板试看（文案与产品自动适配 · 当前生效模板：
                  {templates.find((t) => t.key === selectedTemplateKey)?.name || selectedTemplateKey || '默认模板'}）
                </h3>
                <div className="ai-builder__tpl-chips">
                  {templates.map((t) => (
                    <button
                      className={selectedTemplateKey === t.key ? 'is-selected' : ''}
                      disabled={Boolean(busy)}
                      key={t.key}
                      onClick={() => void handleSwitchTemplate(t.key)}
                      type="button"
                    >
                      {busy === `tpl-${t.key}` ? '切换中...' : t.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ai-builder__actions">
                <button
                  className="ai-builder__btn"
                  onClick={() =>
                    copyText(
                      `您好，您的企业独立站初版样站已搭建完成，请点击预览确认：\n默认海外站：${previewUrl}\n如需微调图文或更换整体风格模板，随时告诉我。`,
                      '已复制客户确认话术与链接',
                    )
                  }
                  type="button"
                >
                  <Copy size={16} />
                  {copiedMsg || '复制发给客户确认的链接'}
                </button>
                <Link
                  className="ai-builder__btn"
                  href={`/workspace/${activeSession.buildSummary.slug}/website/content`}
                  target="_blank"
                >
                  进入该公司后台微调 <ExternalLink size={15} />
                </Link>
                <button
                  className="ai-builder__btn ai-builder__btn--primary"
                  disabled={Boolean(busy)}
                  onClick={() => void handleConfirm()}
                  type="button"
                >
                  客户已确认，进入上线交付
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          )}

          {step === 5 && activeSession?.buildSummary && (
            <div className="ai-builder__panel">
              <h3>H. 部署上线与最终交付</h3>
              <div className="ai-builder__deliver-grid">
                <div className="ai-builder__deliver-card">
                  <strong>1. 正式发布上线</strong>
                  <p>将站点状态从「搭建中」切换为「已发布」，对外正式开放访问。</p>
                  <button
                    className="ai-builder__btn ai-builder__btn--primary"
                    disabled={Boolean(busy) || activeSession.status === 'delivered'}
                    onClick={() => void handlePublish()}
                    type="button"
                  >
                    {activeSession.status === 'delivered' ? '已正式发布上线' : '一键发布上线'}
                  </button>
                </div>

                <div className="ai-builder__deliver-card">
                  <strong>2. 导出客户网站源码包</strong>
                  <p>一键打包该客户的静态前端独立站源码交付给客户。</p>
                  <a
                    className="ai-builder__btn"
                    href={`/api/platform/commercial/export-source?tenant=${activeSession.buildSummary.tenantId}`}
                  >
                    下载网站源码包 (.zip)
                  </a>
                </div>

                <div className="ai-builder__deliver-card">
                  <strong>3. 绑定域名 / 账号密码 / 收录</strong>
                  <p>前往超级管理员控制台绑定客户正式域名、设置客户账号密码或核对套餐。</p>
                  <Link className="ai-builder__btn" href="/showcase-admin" target="_blank">
                    前往超级管理员设置 <ExternalLink size={15} />
                  </Link>
                </div>
              </div>

              <div className="ai-builder__actions">
                <button className="ai-builder__btn" onClick={() => setStep(4)} type="button">
                  ← 返回上一步换模板
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
