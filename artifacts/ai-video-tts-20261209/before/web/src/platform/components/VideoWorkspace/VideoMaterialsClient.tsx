'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { ArrowLeft, Download, Film, FolderCheck, Globe, Save, Search, Trash2, Upload, X } from 'lucide-react'
import type { WorkspaceCompany } from '@/platform/workspace'
import { getDefaultAudioSpec, getDefaultStyleSpec } from '@/platform/video/presets'
import type {
  VideoAudioSpec,
  VideoBgmTrack,
  VideoCatalogItemSummary,
  VideoStyleSpec,
  VideoTenantSettings,
} from '@/platform/video/types'
import { showWorkspaceError } from '../TransientNotice/WorkspaceFeedback'
import { VideoAudioConfigPanel, VideoStyleConfigPanel } from './StyleAndAudioControls'
import { fetchVideoJSON, formatDateTime, useVideoNotice } from './status-helpers'
import './video-workspace.css'

type UploadedFootageItem = {
  name: string
  path: string
  sizeMb: number
  updatedAt: string
  thumbnailUrl?: string
}

type NetCandidateItem = {
  platform: 'douyin' | 'bilibili'
  id: string
  title: string
  durationSec: number
  coverUrl: string
  pageUrl: string
  downloadUrls: string[]
  author: string
}

type SettingsResponse = {
  settings: VideoTenantSettings
  bgmTracks: VideoBgmTrack[]
  uploadedFootage: UploadedFootageItem[]
}

export function VideoMaterialsClient({ company }: { company: WorkspaceCompany }) {
  const { notice, showSuccess } = useVideoNotice()
  const settingsApi = `/api/workspace/${encodeURIComponent(company.slug)}/video/settings`
  const listRoute = `/workspace/${encodeURIComponent(company.slug)}/video`

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [activeTab, setActiveTab] = useState<'materials' | 'defaults'>('materials')

  const [settings, setSettings] = useState<VideoTenantSettings | null>(null)
  const [bgmTracks, setBgmTracks] = useState<VideoBgmTrack[]>([])
  const [uploadedFootage, setUploadedFootage] = useState<UploadedFootageItem[]>([])

  const [sourceDir, setSourceDir] = useState('')
  const [verifiedFactsText, setVerifiedFactsText] = useState('')
  const [defaultMaxBudgetCny, setDefaultMaxBudgetCny] = useState('2.0')
  const [allowPaidImageFallback, setAllowPaidImageFallback] = useState(false)
  const [defaultStyleSpec, setDefaultStyleSpec] = useState<VideoStyleSpec>(getDefaultStyleSpec)
  const [defaultAudioSpec, setDefaultAudioSpec] = useState<VideoAudioSpec>(getDefaultAudioSpec)
  const [catalogSearch, setCatalogSearch] = useState('')
  const [catalogCategory, setCatalogCategory] = useState('all')
  const [selectedAsset, setSelectedAsset] = useState<VideoCatalogItemSummary | null>(null)
  const [selectedKfIdx, setSelectedKfIdx] = useState(0)

  // 全网素材搜集（抖音 / B站）状态
  const [netPlatform, setNetPlatform] = useState<'douyin' | 'bilibili'>('douyin')
  const [netKeyword, setNetKeyword] = useState('')
  const [netSearching, setNetSearching] = useState(false)
  const [netResults, setNetResults] = useState<NetCandidateItem[]>([])
  const [netImportingId, setNetImportingId] = useState<string | null>(null)
  const [netImportedIds, setNetImportedIds] = useState<Record<string, boolean>>({})
  const collectApi = `/api/workspace/${encodeURIComponent(company.slug)}/video/materials/collect`

  const fileInputRef = useRef<HTMLInputElement>(null)

  const loadSettings = useCallback(async () => {
    const res = await fetchVideoJSON<SettingsResponse>(settingsApi)
    setSettings(res.settings)
    setBgmTracks(res.bgmTracks || [])
    setUploadedFootage(res.uploadedFootage)
    setSourceDir(res.settings.sourceDir || '')
    setVerifiedFactsText((res.settings.verifiedFacts || []).join('\n'))
    setDefaultMaxBudgetCny(String(res.settings.defaultMaxBudgetCny ?? 2.0))
    setAllowPaidImageFallback(Boolean(res.settings.allowPaidImageFallback))
    setDefaultStyleSpec(res.settings.defaultStyleSpec || getDefaultStyleSpec())
    setDefaultAudioSpec(res.settings.defaultAudioSpec || getDefaultAudioSpec())
    setLoading(false)
  }, [settingsApi])

  useEffect(() => {
    void loadSettings().catch((err: Error) => {
      showWorkspaceError(err.message)
      setLoading(false)
    })
  }, [loadSettings])

  const handleSaveSettings = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setSaving(true)
    try {
      const facts = verifiedFactsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
      const res = await fetchVideoJSON<{
        settings: VideoTenantSettings
        bgmTracks: VideoBgmTrack[]
      }>(settingsApi, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceDir: sourceDir.trim(),
          verifiedFacts: facts,
          defaultMaxBudgetCny: Number(defaultMaxBudgetCny || 0),
          allowPaidImageFallback,
          defaultStyleSpec,
          defaultAudioSpec,
        }),
      })
      setSettings(res.settings)
      if (res.bgmTracks) setBgmTracks(res.bgmTracks)
      showSuccess('企业素材目录、真实资料约束与默认剪辑/配音配乐配置已保存')
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '保存配置失败')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteSavedPreset = async (presetId: string) => {
    if (!settings) return
    const nextPresets = settings.savedPresets.filter((p) => p.id !== presetId)
    const res = await fetchVideoJSON<{ settings: VideoTenantSettings }>(settingsApi, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ savedPresets: nextPresets }),
    })
    setSettings(res.settings)
    showSuccess('已删除该常用创作模板')
  }

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setUploading(true)
    try {
      for (const file of Array.from(files)) {
        const form = new FormData()
        form.append('file', file)
        const res = await fetchVideoJSON<{ uploadedFootage: UploadedFootageItem[] }>(settingsApi, {
          method: 'POST',
          body: form,
        })
        setUploadedFootage(res.uploadedFootage)
      }
      showSuccess(`成功上传 ${files.length} 个实拍素材至本企业私有隔离库`)
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '上传实拍素材失败')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(false)
    void handleUploadFiles(e.dataTransfer.files)
  }

  const handleNetSearch = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!netKeyword.trim()) {
      showWorkspaceError('请输入搜集关键词，例如：砖雕安装、小青瓦装车')
      return
    }
    setNetSearching(true)
    try {
      const res = await fetchVideoJSON<{
        ok: boolean
        items?: NetCandidateItem[]
        message?: string
      }>(collectApi, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'search',
          platform: netPlatform,
          keyword: netKeyword.trim(),
          limit: 8,
        }),
      })
      if (!res.ok) {
        showWorkspaceError(res.message || '网络素材检索失败，请稍后重试')
      }
      setNetResults(res.items || [])
      if (res.ok && (!res.items || res.items.length === 0)) {
        showWorkspaceError(res.message || '未找到匹配视频，请换个关键词试试')
      }
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '搜索网络素材失败')
    } finally {
      setNetSearching(false)
    }
  }

  const handleNetImport = async (item: NetCandidateItem) => {
    setNetImportingId(item.id)
    try {
      const res = await fetchVideoJSON<{
        ok: boolean
        fileName?: string
        uploadedFootage?: UploadedFootageItem[]
      }>(collectApi, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'import',
          platform: item.platform,
          id: item.id,
          title: item.title,
          pageUrl: item.pageUrl,
          downloadUrls: item.downloadUrls,
          maxSec: 20,
        }),
      })
      if (res.uploadedFootage) setUploadedFootage(res.uploadedFootage)
      setNetImportedIds((prev) => ({ ...prev, [item.id]: true }))
      showSuccess(`已无水印导入「${item.title.slice(0, 18)}…」至本企业素材库，新建视频将自动参与三源混剪`)
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '导入视频素材失败')
    } finally {
      setNetImportingId(null)
    }
  }

  const catalogItems: VideoCatalogItemSummary[] = settings?.catalogSummary?.items || []
  const categories = Array.from(new Set(catalogItems.map((i) => i.category_dir).filter(Boolean)))
  const filteredCatalog = catalogItems.filter((item) => {
    if (catalogCategory !== 'all' && item.category_dir !== catalogCategory) return false
    if (!catalogSearch.trim()) return true
    const q = catalogSearch.trim().toLowerCase()
    return (
      item.asset_id.toLowerCase().includes(q) ||
      item.rel_path.toLowerCase().includes(q) ||
      item.category_dir.toLowerCase().includes(q) ||
      item.product_type.toLowerCase().includes(q) ||
      item.motif_summary.toLowerCase().includes(q)
    )
  })
  const thumbBase = `/api/workspace/${encodeURIComponent(company.slug)}/video/materials/thumbnail`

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
          <h1>实拍素材库与企业默认风格配置 · {company.name}</h1>
          <p>
            管理本企业隔离的实拍素材库（tenant_{company.id}）、已核实企业事实，以及新建视频时自动带出的默认剪辑风格与配音背景音乐。
          </p>
        </div>

        <div className="video-workspace__actions">
          <div className="vw-tabs">
            <button
              type="button"
              className={`vw-tab ${activeTab === 'materials' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('materials')}
            >
              实拍素材与视觉索引 ({catalogItems.length + uploadedFootage.length})
            </button>
            <button
              type="button"
              className={`vw-tab ${activeTab === 'defaults' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('defaults')}
            >
              企业默认剪辑风格、配音与常用模板
            </button>
          </div>
          <button
            type="button"
            className="vw-btn vw-btn--primary"
            disabled={saving || loading}
            onClick={() => void handleSaveSettings()}
          >
            <Save size={15} />
            {saving ? '保存中…' : '保存全部企业配置'}
          </button>
        </div>
      </div>

      {activeTab === 'defaults' ? (
        <div>
          <div className="vw-card">
            <div className="vw-card__header">
              <h2>企业默认剪辑风格（新建视频任务时自动预填，单任务可独立修改）</h2>
            </div>
            <VideoStyleConfigPanel value={defaultStyleSpec} onChange={setDefaultStyleSpec} />
          </div>

          <div className="vw-card">
            <div className="vw-card__header">
              <h2>企业默认配音与背景音乐设置</h2>
            </div>
            <VideoAudioConfigPanel
              companySlug={company.slug}
              value={defaultAudioSpec}
              bgmTracks={bgmTracks}
              onBgmTracksChange={setBgmTracks}
              onChange={setDefaultAudioSpec}
            />
          </div>

          <div className="vw-card">
            <div className="vw-card__header">
              <h2>已保存的企业常用创作模板 ({settings?.savedPresets?.length || 0})</h2>
            </div>
            {!settings?.savedPresets?.length ? (
              <p style={{ fontSize: 13, color: '#687385' }}>
                暂无已保存模板。在新建视频任务向导中配置好满意的文案方向、风格与音乐后，点击「存为常用模板」即可在此管理。
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 8 }}>
                {settings.savedPresets.map((pr) => (
                  <div key={pr.id} className="vw-bgm-row">
                    <div>
                      <strong>{pr.name}</strong>
                      <div style={{ fontSize: 12, color: '#687385', marginTop: 2 }}>
                        方向：{pr.creativeBrief.creationDirection} · 剪辑预设：
                        {pr.styleSpec.presetId} · 音色：{pr.audioSpec.ttsVoice} · 创建于{' '}
                        {formatDateTime(pr.createdAt)}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="vw-btn vw-btn--sm vw-btn--danger"
                      onClick={() => void handleDeleteSavedPreset(pr.id)}
                    >
                      <Trash2 size={13} />
                      删除
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="vw-field-grid" style={{ alignItems: 'start' }}>
            <div className="vw-card">
              <div className="vw-card__header">
                <h2>上传企业实拍视频 / 产品素材</h2>
                <span className="vw-badge vw-badge--neutral">单文件上限 1GB · 私有隔离</span>
              </div>

              <div
                className={`vw-dropzone ${dragging ? 'is-dragging' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="video/*,image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleUploadFiles(e.target.files)}
                />
                <Upload size={26} color="#2860ed" style={{ marginBottom: 8 }} />
                <p style={{ fontWeight: 700, fontSize: 14 }}>
                  {uploading
                    ? '正在上传实拍素材…'
                    : '点击选择或拖拽实拍 .MOV / .MP4 / 图片文件到此处'}
                </p>
                <p style={{ fontSize: 12, color: '#687385', marginTop: 4 }}>
                  支持 iPhone HDR 原片；首次加入任务时自动增量识别，已有素材毫秒级复用。
                </p>
              </div>

              <div style={{ marginTop: 16 }}>
                <h3 style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                  网页已上传私有原片 ({uploadedFootage.length})
                </h3>
                {uploadedFootage.length === 0 ? (
                  <p style={{ fontSize: 12, color: '#687385' }}>
                    暂未通过网页上传单独原片（右侧绑定目录的索引素材可直接选用）。
                  </p>
                ) : (
                  <div className="vw-table-wrap" style={{ maxHeight: 260, overflowY: 'auto' }}>
                    <table className="vw-table">
                      <thead>
                        <tr>
                          <th style={{ width: 82 }}>缩略图</th>
                          <th>文件名</th>
                          <th>大小</th>
                          <th>上传时间</th>
                        </tr>
                      </thead>
                      <tbody>
                        {uploadedFootage.map((f) => (
                          <tr key={f.name}>
                            <td>
                              {f.thumbnailUrl ? (
                                <img
                                  src={f.thumbnailUrl}
                                  alt={f.name}
                                  loading="lazy"
                                  style={{
                                    width: 68,
                                    height: 42,
                                    objectFit: 'cover',
                                    borderRadius: 6,
                                    display: 'block',
                                    background: '#0f172a',
                                  }}
                                />
                              ) : (
                                <div
                                  style={{
                                    width: 68,
                                    height: 42,
                                    borderRadius: 6,
                                    background: '#f1f5f9',
                                    color: '#94a3b8',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                  }}
                                >
                                  <Film size={15} />
                                </div>
                              )}
                            </td>
                            <td style={{ fontWeight: 600 }}>{f.name}</td>
                            <td>{f.sizeMb} MB</td>
                            <td style={{ color: '#687385' }}>{formatDateTime(f.updatedAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <form className="vw-card" onSubmit={(e) => void handleSaveSettings(e)}>
              <div className="vw-card__header">
                <h2>本机只读素材目录与企业核实事实约束</h2>
                <button
                  type="submit"
                  className="vw-btn vw-btn--primary vw-btn--sm"
                  disabled={saving || loading}
                >
                  <Save size={14} />
                  保存
                </button>
              </div>

              <div className="vw-field">
                <label htmlFor="vw-source-dir">本机只读实拍素材库目录（可选）</label>
                <input
                  id="vw-source-dir"
                  type="text"
                  value={sourceDir}
                  onChange={(e) => setSourceDir(e.target.value)}
                  placeholder="留空则仅使用网页上传素材"
                />
              </div>

              <div className="vw-field">
                <label htmlFor="vw-facts">
                  已核实企业事实清单（每行一条，严禁脚本编造未证实的尺寸、参数或奖项）
                </label>
                <textarea
                  id="vw-facts"
                  style={{ minHeight: 120 }}
                  value={verifiedFactsText}
                  onChange={(e) => setVerifiedFactsText(e.target.value)}
                />
              </div>

              <div className="vw-field-grid">
                <div className="vw-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="vw-def-budget">默认单条任务预算上限（元）</label>
                  <input
                    id="vw-def-budget"
                    type="number"
                    step="0.1"
                    min="0"
                    max="50"
                    value={defaultMaxBudgetCny}
                    onChange={(e) => setDefaultMaxBudgetCny(e.target.value)}
                  />
                </div>
                <div className="vw-field" style={{ justifyContent: 'flex-end', marginBottom: 0 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={allowPaidImageFallback}
                      onChange={(e) => setAllowPaidImageFallback(e.target.checked)}
                    />
                    默认允许商业生图 API 兜底
                  </label>
                </div>
              </div>
            </form>
          </div>

          <div className="vw-card">
            <div className="vw-card__header">
              <div>
                <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Globe size={18} />
                  全网实景素材搜集（抖音 / B站无水印入库 · 三源混剪）
                </h2>
                <p style={{ fontSize: 12, color: '#687385', marginTop: 3 }}>
                  按关键词搜索行业施工、发货、庭院实景，人工挑选后一键无水印导入本企业库；生成视频时自动与「厂里实拍 + AI 补图」智能混剪。
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => void handleNetSearch(e)}
              style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
            >
              <select
                value={netPlatform}
                onChange={(e) => setNetPlatform(e.target.value as 'douyin' | 'bilibili')}
                style={{
                  border: '1px solid #cbd5e1',
                  borderRadius: 8,
                  padding: '8px 10px',
                  fontSize: 13,
                  background: '#fff',
                }}
              >
                <option value="douyin">抖音（无水印原画）</option>
                <option value="bilibili">B站（免登录公开片源）</option>
              </select>
              <input
                type="text"
                value={netKeyword}
                onChange={(e) => setNetKeyword(e.target.value)}
                placeholder="输入关键词，如：砖雕安装、小青瓦装车、影壁墙施工…"
                style={{
                  flex: 1,
                  minWidth: 240,
                  border: '1px solid #cbd5e1',
                  borderRadius: 8,
                  padding: '8px 12px',
                  fontSize: 13,
                }}
              />
              <button
                type="submit"
                className="vw-btn vw-btn--primary"
                disabled={netSearching}
              >
                <Search size={14} />
                {netSearching ? '正在搜索…' : '搜索候选视频'}
              </button>
            </form>

            {netResults.length > 0 && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                  gap: 12,
                  marginTop: 14,
                }}
              >
                {netResults.map((item) => {
                  const imported = Boolean(netImportedIds[item.id])
                  const importing = netImportingId === item.id
                  return (
                    <div
                      key={`${item.platform}-${item.id}`}
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: 10,
                        padding: 12,
                        background: '#f8fafc',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, marginBottom: 6 }}>
                          <span className="vw-badge vw-badge--neutral">
                            {item.platform === 'douyin' ? '抖音' : 'B站'}
                          </span>
                          <span style={{ fontSize: 12, color: '#64748b' }}>
                            {item.durationSec}s {item.author ? `· ${item.author.slice(0, 10)}` : ''}
                          </span>
                        </div>
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            color: '#0f172a',
                            lineHeight: 1.45,
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }}
                        >
                          {item.title || '无标题视频'}
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <a
                          href={item.pageUrl}
                          target="_blank"
                          rel="noreferrer"
                          style={{ fontSize: 12, color: '#2563eb', textDecoration: 'none' }}
                        >
                          打开原片查看 ↗
                        </a>
                        <button
                          type="button"
                          className={`vw-btn vw-btn--sm ${imported ? '' : 'vw-btn--primary'}`}
                          disabled={importing || imported}
                          onClick={() => void handleNetImport(item)}
                        >
                          <Download size={13} />
                          {imported ? '已入库' : importing ? '导入中…' : '无水印导入'}
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="vw-card">
            <div className="vw-card__header">
              <div>
                <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <FolderCheck size={18} />
                  本企业智能视觉素材索引库（共{' '}
                  {settings?.catalogSummary?.totalAssets || catalogItems.length} 条，可用{' '}
                  {settings?.catalogSummary?.usableAssets ||
                    catalogItems.filter((i) => i.usable !== false).length}{' '}
                  条）
                </h2>
              </div>

              <label className="vw-search">
                <Search size={15} color="#7a8392" />
                <input
                  type="search"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="按分类、产品类型、纹样描述筛选…"
                />
              </label>
            </div>

            {categories.length > 1 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                <button
                  type="button"
                  className={`vw-btn vw-btn--sm ${catalogCategory === 'all' ? 'vw-btn--primary' : ''}`}
                  onClick={() => setCatalogCategory('all')}
                >
                  全部分类 ({catalogItems.length})
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`vw-btn vw-btn--sm ${catalogCategory === cat ? 'vw-btn--primary' : ''}`}
                    onClick={() => setCatalogCategory(cat)}
                  >
                    {cat} ({catalogItems.filter((i) => i.category_dir === cat).length})
                  </button>
                ))}
              </div>
            )}

            {filteredCatalog.length === 0 ? (
              <p style={{ fontSize: 13, color: '#687385', padding: '20px 0', textAlign: 'center' }}>
                当前企业暂无匹配的视觉索引记录。
              </p>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                  gap: 14,
                  maxHeight: 620,
                  overflowY: 'auto',
                  paddingRight: 4,
                }}
              >
                {filteredCatalog.map((item) => (
                  <button
                    key={item.asset_id}
                    type="button"
                    onClick={() => {
                      setSelectedAsset(item)
                      setSelectedKfIdx(0)
                    }}
                    style={{
                      textAlign: 'left',
                      border: '1px solid #e2e8f0',
                      borderRadius: 10,
                      overflow: 'hidden',
                      background: '#fff',
                      padding: 0,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    <div
                      style={{
                        position: 'relative',
                        width: '100%',
                        aspectRatio: '16 / 10',
                        background: '#0f172a',
                        overflow: 'hidden',
                      }}
                    >
                      {item.thumbnail_url ? (
                        <img
                          src={item.thumbnail_url}
                          alt={item.motif_summary || item.asset_id}
                          loading="lazy"
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      ) : (
                        <div
                          style={{
                            width: '100%',
                            height: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#94a3b8',
                            fontSize: 12,
                            gap: 6,
                          }}
                        >
                          <Film size={16} /> 暂无关键帧
                        </div>
                      )}
                      <span
                        style={{
                          position: 'absolute',
                          right: 6,
                          bottom: 6,
                          background: 'rgba(15, 23, 42, 0.78)',
                          color: '#fff',
                          fontSize: 11,
                          padding: '2px 6px',
                          borderRadius: 4,
                        }}
                      >
                        {item.duration_sec.toFixed(1)}s
                      </span>
                      {item.resolution && (
                        <span
                          style={{
                            position: 'absolute',
                            left: 6,
                            bottom: 6,
                            background: 'rgba(15, 23, 42, 0.72)',
                            color: '#e2e8f0',
                            fontSize: 10,
                            padding: '2px 5px',
                            borderRadius: 4,
                          }}
                        >
                          {item.resolution}
                        </span>
                      )}
                      <span
                        style={{
                          position: 'absolute',
                          top: 6,
                          right: 6,
                          background: item.usable !== false ? '#16a34a' : '#dc2626',
                          color: '#fff',
                          fontSize: 10,
                          padding: '2px 6px',
                          borderRadius: 999,
                        }}
                      >
                        {item.quality_score}分
                      </span>
                    </div>
                    <div style={{ padding: '10px 10px 12px', display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span className="vw-badge vw-badge--neutral">{item.category_dir}</span>
                        <span style={{ fontSize: 12, fontWeight: 600, color: '#0f172a' }}>
                          {item.product_type}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: '#475569',
                          lineHeight: 1.45,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {item.motif_summary || item.rel_path}
                      </div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>
                        {item.orientation === 'portrait' ? '竖屏' : '横屏'} · 净片{' '}
                        {item.clean_window_sec?.[0]}s–{item.clean_window_sec?.[1]}s
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {selectedAsset && (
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
                onClick={() => setSelectedAsset(null)}
              >
                <div
                  className="vw-card"
                  style={{ maxWidth: 680, width: '100%', margin: 0, maxHeight: '90vh', overflowY: 'auto' }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="vw-card__header">
                    <div>
                      <h2 style={{ marginBottom: 2 }}>{selectedAsset.product_type} · {selectedAsset.asset_id}</h2>
                      <div style={{ fontSize: 12, color: '#64748b' }}>{selectedAsset.rel_path}</div>
                    </div>
                    <button
                      type="button"
                      className="vw-btn vw-btn--sm"
                      onClick={() => setSelectedAsset(null)}
                    >
                      <X size={14} /> 关闭
                    </button>
                  </div>

                  {selectedAsset.has_thumbnail && (
                    <div style={{ marginBottom: 14 }}>
                      <div
                        style={{
                          width: '100%',
                          maxHeight: 340,
                          background: '#0f172a',
                          borderRadius: 8,
                          overflow: 'hidden',
                          display: 'flex',
                          justifyContent: 'center',
                        }}
                      >
                        <img
                          src={`${thumbBase}?assetId=${encodeURIComponent(selectedAsset.asset_id)}&idx=${selectedKfIdx}`}
                          alt={selectedAsset.motif_summary}
                          style={{ maxHeight: 340, maxWidth: '100%', objectFit: 'contain' }}
                        />
                      </div>
                      {(selectedAsset.keyframe_count || 0) > 1 && (
                        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                          {Array.from({ length: selectedAsset.keyframe_count || 0 }).map((_, idx) => (
                            <button
                              key={idx}
                              type="button"
                              className={`vw-btn vw-btn--sm ${selectedKfIdx === idx ? 'vw-btn--primary' : ''}`}
                              onClick={() => setSelectedKfIdx(idx)}
                            >
                              关键帧 #{idx + 1}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                      gap: 10,
                      fontSize: 13,
                      background: '#f8fafc',
                      padding: 12,
                      borderRadius: 8,
                      marginBottom: 12,
                    }}
                  >
                    <div><strong>分类：</strong>{selectedAsset.category_dir}</div>
                    <div><strong>分辨率：</strong>{selectedAsset.resolution || '未知'} ({selectedAsset.orientation === 'portrait' ? '竖屏' : '横屏'})</div>
                    <div><strong>总时长：</strong>{selectedAsset.duration_sec.toFixed(2)}s</div>
                    <div><strong>推荐净片窗口：</strong>{selectedAsset.clean_window_sec?.[0]}s – {selectedAsset.clean_window_sec?.[1]}s ({selectedAsset.clean_duration_sec}s)</div>
                    <div><strong>文件体积 / 帧率：</strong>{selectedAsset.size_mb ? `${selectedAsset.size_mb} MB` : '—'} · {selectedAsset.fps_raw || '—'} {selectedAsset.is_hdr ? '· HDR' : ''}</div>
                    <div><strong>质量评分 / 运镜：</strong>{selectedAsset.quality_score} 分 · {selectedAsset.camera_motion}</div>
                  </div>

                  <div style={{ fontSize: 13, lineHeight: 1.6, color: '#334155' }}>
                    <strong>素材视觉描述：</strong>
                    {selectedAsset.motif_summary || '暂无描述'}
                    {selectedAsset.color_finish ? `（材质/色调：${selectedAsset.color_finish}）` : ''}
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
