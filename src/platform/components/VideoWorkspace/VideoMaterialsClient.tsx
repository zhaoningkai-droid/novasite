'use client'

import { videoCompanyBudgetCny, videoBudgetLabel } from '@/platform/video/budget-policy'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { ArrowLeft, Film, FolderCheck, Save, Search, Trash2, Upload, X } from 'lucide-react'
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
import { NetworkMediaPicker } from './NetworkMediaPicker'
import './video-workspace.css'

type UploadedFootageItem = {
  name: string
  path: string
  sizeMb: number
  updatedAt: string
  thumbnailUrl?: string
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
  const defaultMaxBudgetCny = videoCompanyBudgetCny(company.slug)
  const [allowPaidImageFallback, setAllowPaidImageFallback] = useState(false)
  const [defaultStyleSpec, setDefaultStyleSpec] = useState<VideoStyleSpec>(getDefaultStyleSpec)
  const [defaultAudioSpec, setDefaultAudioSpec] = useState<VideoAudioSpec>(getDefaultAudioSpec)
  const [catalogSearch, setCatalogSearch] = useState('')
  const [catalogCategory, setCatalogCategory] = useState('all')
  const [catalogLimit, setCatalogLimit] = useState(36)
  const [onlyUsable, setOnlyUsable] = useState(true)
  const [catalogSyncBusy, setCatalogSyncBusy] = useState<'' | 'sync' | 'classify'>('')
  const [showAllUploaded, setShowAllUploaded] = useState(false)
  const [uploadCategory, setUploadCategory] = useState('auto')
  const [customUploadCategory, setCustomUploadCategory] = useState('')
  const [updatingAsset, setUpdatingAsset] = useState(false)
  const [selectedAsset, setSelectedAsset] = useState<VideoCatalogItemSummary | null>(null)
  const [selectedKfIdx, setSelectedKfIdx] = useState(0)

  // 全网素材搜集（抖音 / B站）状态
  const collectApi = `/api/workspace/${encodeURIComponent(company.slug)}/video/materials/collect`

  const fileInputRef = useRef<HTMLInputElement>(null)

  const loadSettings = useCallback(async () => {
    const res = await fetchVideoJSON<SettingsResponse>(settingsApi)
    setSettings(res.settings)
    setBgmTracks(res.bgmTracks || [])
    setUploadedFootage(res.uploadedFootage)
    setSourceDir(res.settings.sourceDir || '')
    setVerifiedFactsText((res.settings.verifiedFacts || []).join('\n'))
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
    const chosenCat =
      uploadCategory === '__custom__' ? customUploadCategory.trim() || 'auto' : uploadCategory
    try {
      for (const file of Array.from(files)) {
        const form = new FormData()
        form.append('file', file)
        if (chosenCat && chosenCat !== 'auto') {
          form.append('category', chosenCat)
        }
        const res = await fetchVideoJSON<{ uploadedFootage: UploadedFootageItem[] }>(settingsApi, {
          method: 'POST',
          body: form,
        })
        setUploadedFootage(res.uploadedFootage)
      }
      showSuccess(
        chosenCat && chosenCat !== 'auto'
          ? `成功上传 ${files.length} 个素材并锁定归入「${chosenCat}」分类`
          : `成功上传 ${files.length} 个实拍素材（入库时将自动按产品视觉归类）`,
      )
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '上传实拍素材失败')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleUpdateAssetMeta = async (patch: { categoryDir?: string; usable?: boolean }) => {
    if (!selectedAsset) return
    setUpdatingAsset(true)
    try {
      const res = await fetchVideoJSON<{ ok: boolean; settings: VideoTenantSettings }>(settingsApi, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_catalog_asset',
          assetId: selectedAsset.asset_id,
          ...patch,
        }),
      })
      setSettings(res.settings)
      const refreshed = res.settings.catalogSummary?.items?.find(
        (x) => x.asset_id === selectedAsset.asset_id,
      )
      if (refreshed) setSelectedAsset(refreshed)
      showSuccess('已更新该素材的产品分类与启用状态')
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '更新素材分类失败')
    } finally {
      setUpdatingAsset(false)
    }
  }

  const handleCatalogSyncNow = async () => {
    setCatalogSyncBusy('sync')
    try {
      const res = await fetchVideoJSON<{
        settings: VideoTenantSettings
        result?: { added?: unknown[]; total_usable?: number }
      }>(settingsApi, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync_catalog_now' }),
      })
      setSettings(res.settings)
      const addedCount = Array.isArray(res.result?.added) ? res.result!.added!.length : 0
      showSuccess(
        addedCount > 0
          ? `增量扫描完成，新入库 ${addedCount} 条实拍素材`
          : '素材库已是最新状态（零新增耗时扫描）',
      )
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '扫描素材入库失败')
    } finally {
      setCatalogSyncBusy('')
    }
  }

  const handleClassifyUncategorized = async () => {
    setCatalogSyncBusy('classify')
    try {
      const res = await fetchVideoJSON<{
        settings: VideoTenantSettings
        result?: { classified?: number }
      }>(settingsApi, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'classify_uncategorized' }),
      })
      setSettings(res.settings)
      const cnt = Number(res.result?.classified || 0)
      showSuccess(cnt > 0 ? `AI 已自动归类 ${cnt} 条未分类素材` : '当前暂无待归类的素材')
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : 'AI 自动归类失败')
    } finally {
      setCatalogSyncBusy('')
    }
  }

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(false)
    void handleUploadFiles(e.dataTransfer.files)
  }

  const catalogItems: VideoCatalogItemSummary[] = settings?.catalogSummary?.items || []
  const categories = Array.from(new Set(catalogItems.map((i) => i.category_dir).filter(Boolean)))
  const filteredCatalog = catalogItems.filter((item) => {
    if (onlyUsable && item.usable === false) return false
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
  const visibleUploadedFootage = showAllUploaded ? uploadedFootage : uploadedFootage.slice(0, 30)
  const visibleCatalog = filteredCatalog.slice(0, catalogLimit)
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

              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: '#334155' }}>上传归入产品分类：</span>
                <select
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value)}
                  style={{
                    border: '1px solid #cbd5e1',
                    borderRadius: 7,
                    padding: '5px 10px',
                    fontSize: 12,
                    background: '#fff',
                  }}
                >
                  <option value="auto">AI 自动识别产品分类（默认推荐）</option>
                  {categories
                    .filter((c) => c !== 'footage' && c !== '低质或无关废片')
                    .map((cat) => (
                      <option key={cat} value={cat}>
                        直接归入：{cat}
                      </option>
                    ))}
                  <option value="__custom__">+ 新建自定义产品分类…</option>
                </select>
                {uploadCategory === '__custom__' && (
                  <input
                    type="text"
                    value={customUploadCategory}
                    onChange={(e) => setCustomUploadCategory(e.target.value)}
                    placeholder="输入分类名，如：青砖影壁…"
                    style={{
                      border: '1px solid #cbd5e1',
                      borderRadius: 7,
                      padding: '5px 10px',
                      fontSize: 12,
                      width: 170,
                    }}
                  />
                )}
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
                  accept="video/*,image/*,.heic,.heif"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleUploadFiles(e.target.files)}
                />
                <Upload size={26} color="#2860ed" style={{ marginBottom: 8 }} />
                <p style={{ fontWeight: 700, fontSize: 14 }}>
                  {uploading
                    ? '正在上传实拍素材…'
                    : '点击选择或拖拽实拍 .MOV / .MP4 / .HEIC / .JPG 文件到此处'}
                </p>
                <p style={{ fontSize: 12, color: '#687385', marginTop: 4 }}>
                  支持 iPhone HDR 原片与 HEIC/HEIF 照片（自动转 JPG）；首次加入任务时自动增量识别，已有素材毫秒级复用。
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
                        {visibleUploadedFootage.map((f) => (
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
                    {uploadedFootage.length > 30 && (
                      <div style={{ padding: '8px 12px', textAlign: 'center', borderTop: '1px solid #eef2f6' }}>
                        <button
                          type="button"
                          className="vw-btn vw-btn--sm"
                          onClick={() => setShowAllUploaded((v) => !v)}
                        >
                          {showAllUploaded
                            ? '收起原片列表（仅展示最近 30 条）'
                            : `展开全部已上传原片（共 ${uploadedFootage.length} 条）`}
                        </button>
                      </div>
                    )}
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
                  <label htmlFor="vw-def-budget">当前公司单条任务费用规则</label>
                  <input id="vw-def-budget" readOnly value={videoBudgetLabel(defaultMaxBudgetCny)} />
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
            <NetworkMediaPicker api={collectApi} topic="" picks={[]} onChange={()=>{}}
              onBusy={()=>{}} onImported={setUploadedFootage} />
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

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="vw-btn vw-btn--sm"
                  disabled={catalogSyncBusy !== ''}
                  onClick={() => void handleCatalogSyncNow()}
                >
                  {catalogSyncBusy === 'sync' ? '扫描中…' : '扫描新上传素材入库'}
                </button>
                <button
                  type="button"
                  className="vw-btn vw-btn--sm"
                  disabled={catalogSyncBusy !== ''}
                  onClick={() => void handleClassifyUncategorized()}
                >
                  {catalogSyncBusy === 'classify' ? 'AI 归类中…' : 'AI 自动归类未分类素材'}
                </button>
                <button
                  type="button"
                  className={`vw-btn vw-btn--sm ${onlyUsable ? 'vw-btn--primary' : ''}`}
                  onClick={() => setOnlyUsable((v) => !v)}
                >
                  {onlyUsable ? '仅看可用素材' : '显示全部素材'}
                </button>
                <label className="vw-search">
                  <Search size={15} color="#7a8392" />
                  <input
                    type="search"
                    value={catalogSearch}
                    onChange={(e) => {
                      setCatalogSearch(e.target.value)
                      setCatalogLimit(36)
                    }}
                    placeholder="按分类、产品类型、纹样描述筛选…"
                  />
                </label>
              </div>
            </div>

            {categories.length > 1 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                <button
                  type="button"
                  className={`vw-btn vw-btn--sm ${catalogCategory === 'all' ? 'vw-btn--primary' : ''}`}
                  onClick={() => {
                    setCatalogCategory('all')
                    setCatalogLimit(36)
                  }}
                >
                  全部分类 ({catalogItems.length})
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`vw-btn vw-btn--sm ${catalogCategory === cat ? 'vw-btn--primary' : ''}`}
                    onClick={() => {
                      setCatalogCategory(cat)
                      setCatalogLimit(36)
                    }}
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
              <>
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
                {visibleCatalog.map((item) => (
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
              {filteredCatalog.length > catalogLimit && (
                <div style={{ marginTop: 12, textAlign: 'center' }}>
                  <button
                    type="button"
                    className="vw-btn vw-btn--sm"
                    onClick={() => setCatalogLimit((prev) => prev + 48)}
                  >
                    加载更多视觉素材（当前已展示 {visibleCatalog.length} / {filteredCatalog.length} 条）
                  </button>
                </div>
              )}
              </>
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
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong>产品分类：</strong>
                      <select
                        disabled={updatingAsset}
                        value={selectedAsset.category_dir}
                        onChange={(e) => void handleUpdateAssetMeta({ categoryDir: e.target.value })}
                        style={{
                          border: '1px solid #cbd5e1',
                          borderRadius: 6,
                          padding: '3px 8px',
                          fontSize: 12,
                          background: '#fff',
                        }}
                      >
                        {Array.from(
                          new Set([
                            selectedAsset.category_dir,
                            ...categories,
                            '砖雕壁画与挂件',
                            '镂空花窗与漏窗',
                            '青砖与仿古地砖',
                            '古建青瓦与琉璃瓦',
                            '建筑落地实景案例',
                            '工厂车间与打包发货',
                          ]),
                        )
                          .filter(Boolean)
                          .map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span>
                        <strong>状态：</strong>
                        {selectedAsset.usable !== false ? '✅ 允许参与选片' : '🚫 已停用（不进视频）'}
                      </span>
                      <button
                        type="button"
                        disabled={updatingAsset}
                        className="vw-btn vw-btn--sm"
                        onClick={() => void handleUpdateAssetMeta({ usable: selectedAsset.usable === false })}
                      >
                        {selectedAsset.usable !== false ? '停用此素材' : '恢复启用'}
                      </button>
                    </div>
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
