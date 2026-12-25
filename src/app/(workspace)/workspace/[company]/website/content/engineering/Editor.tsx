'use client'
import { useState, useEffect } from 'react'
import { ContentCoverUploader } from '@/platform/components/ContentCoverUploader/ContentCoverUploader'
import './editor.css'
type Entry = { slug: string; title: string; dimension: string }
type Patch = Record<string, string>
const names: Patch = {
  media: '图片说明',
  products: '产品',
  materials: '材质',
  solutions: '解决方案',
  specs: '规格',
  guides: '指南',
  page: '基础资料',
  guide: '指南正文',
  engineering: '施工与对比',
  faq: '采购问答',
  seo: '搜索展示',
  table: '速查表与清单',
  example: '工程算例',
  notes: '现场说明',
  decisions: '采购决策',
  title: '标题',
  summary: '摘要',
  dimensions: '尺寸',
  absorption: '吸水率',
  freezeThaw: '冻融',
  standard: '参照标准',
  imageAlt: '图片说明',
  detail: '工程定义',
  sections: '章节',
  paragraphs: '段落',
  heading: '小标题',
  description: '搜索摘要',
  checks: '施工检查',
  rows: '行',
  q: '问题',
  a: '回答',
  h1: '页面主标题',
  assumptions: '计算条件',
  steps: '步骤',
  interpretation: '解读',
  headers: '表头',
  checklist: '清单',
  mistakes: '常见误区',
}
export default function Editor({
  image,
  fallback,
  entry,
  entries,
  original,
  initial,
  revision,
  publish,
}: {
  image?: string
  fallback: string
  entry: Entry
  entries: Entry[]
  original: Patch
  initial: Patch
  revision: number
  publish: (data: Patch, rev: number) => Promise<{ revision?: number; error?: string }>
}) {
  const [saved, setSaved] = useState(initial),
    [patch, setPatch] = useState(initial),
    [rev, setRev] = useState(revision),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('')
  const [preview, setPreview] = useState(image)
  const [uploading, setUploading] = useState(false)
  const keys = Object.keys(original)
  const dirty = [...keys, 'media.id'].some((k) => saved[k] !== patch[k])
  useEffect(() => {
    if (!dirty && !uploading) return
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, uploading])
  async function save() {
    setBusy(true)
    try {
      const res = await publish(patch, rev)
      if (res.revision) {
        setRev(res.revision)
        setSaved(patch)
        setMessage('已发布，可打开前台核对。')
      } else setMessage(res.error || '未保存')
    } catch {
      setMessage('未能确认保存结果，请刷新核对。')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="st-editor"
      onSubmit={(e) => {
        e.preventDefault()
        if (!busy && !uploading && dirty) void save()
      }}
    >
      <header>
        <strong>工程资料 · EN</strong>
        <select
          aria-label="选择页面"
          disabled={busy || uploading}
          value={entry.slug}
          onChange={(e) => {
            location.assign('?item=' + encodeURIComponent(e.target.value))
          }}
        >
          {Object.keys(names)
            .slice(1, 6)
            .map((d) => (
              <optgroup key={d} label={names[d]}>
                {entries
                  .filter((i) => i.dimension === d)
                  .map((i) => (
                    <option key={i.slug} value={i.slug}>
                      {i.title}
                    </option>
                  ))}
              </optgroup>
            ))}
        </select>
        <a
          href={'/s/sinotile-sourcing/en/' + entry.dimension + '/' + entry.slug}
          target="_blank"
          rel="noreferrer"
        >
          前台查看 ↗
        </a>
        <button
          type="button"
          disabled={busy || uploading}
          onClick={() => {
            if (confirm('将本页全部字段恢复为原稿？点击保存后才生效。')) {
              setPreview(undefined)
              setPatch({})
              setMessage('')
            }
          }}
        >
          恢复原稿
        </button>
        <button type="submit" disabled={busy || uploading || !dirty}>
          {busy ? '保存中…' : '保存并发布'}
        </button>
      </header>
      <p role="status">
        {message ||
          (dirty ? '有未保存的修改' : '第 ' + rev + ' 版 · 仅本页生效，保留原始网址及内部链接。')}
      </p>
      <fieldset disabled={busy}>
        <section className="st-cover">
          <h2>页面主图</h2>
          <p>建议横图 16:10，JPG、PNG 或 WebP，最大 500 KB。移除后恢复原图。</p>
          {!preview && (
            <img width="240" style={{ maxWidth: '100%' }} src={fallback} alt="默认封面" />
          )}
          <ContentCoverUploader
            companySlug="sinotile-sourcing"
            label="页面主图"
            disabled={busy}
            onBusyChange={setUploading}
            value={patch['media.id'] ? { id: Number(patch['media.id']), url: preview } : undefined}
            onChange={(v) => {
              setPreview(v?.url || v?.thumbnailURL || undefined)
              setMessage('')
              setPatch((prev) => {
                const next = { ...prev }
                if (v) next['media.id'] = String(v.id)
                else delete next['media.id']
                return next
              })
            }}
          />
        </section>
        {Array.from(new Set(keys.map((k) => k.split('.')[0]))).map((group) => (
          <section key={group}>
            <h2>{names[group]}</h2>
            {keys
              .filter((k) => k.startsWith(group + '.'))
              .map((k) => (
                <label key={k}>
                  {k
                    .split('.')
                    .slice(1)
                    .map((t) => names[t] || String(Number(t) + 1))
                    .join(' / ')}
                  {patch[k] !== undefined ? ' · 已调整' : ''}
                  <textarea
                    value={patch[k] ?? original[k]}
                    required
                    maxLength={5000}
                    rows={Math.min(10, Math.ceil(original[k].length / 95) + 1)}
                    onChange={(e) => {
                      const next = { ...patch }
                      if (e.target.value === original[k]) delete next[k]
                      else next[k] = e.target.value
                      setPatch(next)
                      setMessage('')
                    }}
                  />
                </label>
              ))}
          </section>
        ))}
      </fieldset>
    </form>
  )
}
