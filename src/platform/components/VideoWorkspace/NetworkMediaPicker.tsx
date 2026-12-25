'use client'

import { useState } from 'react'
import { Globe, Search } from 'lucide-react'
import { fetchVideoJSON } from './status-helpers'

type Result = {
  id: string
  platform: string
  pageUrl: string
  title: string
  coverUrl?: string
  downloadUrls?: string[]
  license?: string
  canImport?: boolean
  durationSec?: number
}
type Upload = {
  name: string
  path: string
  sizeMb: number
  updatedAt: string
  thumbnailUrl?: string
}
export type NetworkPick = { key: string; title: string; fileName: string }

export function NetworkMediaPicker({
  api,
  topic,
  picks,
  onChange,
  onBusy,
  onImported,
}: {
  onImported?: (items: Upload[]) => void
  api: string
  topic: string
  picks: NetworkPick[]
  onChange: (items: NetworkPick[]) => void
  onBusy: (busy: boolean) => void
}) {
  const [platform, setPlatform] = useState('commons_video')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Result[]>([])
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [authorized, setAuthorized] = useState('')
  const [saved, setSaved] = useState<Record<string, NetworkPick>>({})
  const request = (body: object) =>
    fetchVideoJSON<{
      ok: boolean
      message?: string
      items?: Result[]
      fileName?: string
      uploadedFootage?: Upload[]
    }>(api, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

  async function search() {
    const keyword = (query.trim() || topic.trim()).slice(0, 80)
    if (!keyword || busy) return
    setBusy('search')
    setNotice('')
    setResults([])
    setAuthorized('')
    try {
      const data = await request({ action: 'search', platform, keyword, limit: 8 })
      if (!data.ok || !data.items?.length) {
        setNotice(data.message || '未找到结果，试试更短的关键词或切换来源。')
        return
      }
      setResults(data.items)
    } catch {
      setNotice('当前来源暂不可用，请换个来源或稍后再试。')
    } finally {
      setBusy('')
    }
  }

  async function choose(item: Result, key: string) {
    if (busy) return
    if (picks.some((p) => p.key === key)) {
      onChange(picks.filter((p) => p.key !== key))
      return
    }
    if (saved[key]) {
      onChange([...picks, saved[key]])
      return
    }
    if (!item.platform.startsWith('commons') && authorized !== key) {
      setAuthorized(key)
      return
    }
    setBusy(key)
    onBusy(true)
    setNotice('')
    try {
      const data = await request({
        action: 'import',
        platform: item.platform,
        id: item.id,
        title: item.title,
        pageUrl: item.pageUrl,
        downloadUrls: item.downloadUrls,
        maxSec: 20,
      })
      if (!data.ok || !data.fileName) {
        setNotice(data.message || '素材导入失败，请换一个结果。')
        return
      }
      const entry = { key, title: item.title, fileName: data.fileName }
      if (data.uploadedFootage) onImported?.(data.uploadedFootage)
      setSaved((prev) => ({ ...prev, [key]: entry }))
      onChange([...picks, entry])
      setAuthorized('')
    } catch {
      setNotice('无法导入这条素材，请检查来源是否允许下载。')
    } finally {
      setBusy('')
      onBusy(false)
    }
  }

  return (
    <details open={onImported ? true : undefined} style={{ margin: '12px 0 18px' }}>
      <summary style={{ cursor: 'pointer', color: '#2757cf', fontSize: 14, fontWeight: 600 }}>
        <Globe size={15} style={{ verticalAlign: 'middle' }} /> 搜索网络素材
        {picks.length ? ' · 已选 ' + picks.length : ''}
      </summary>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '12px 0' }}>
        <select
          aria-label="素材来源"
          value={platform}
          disabled={!!busy}
          className="vw-btn"
          onChange={(e) => {
            setPlatform(e.target.value)
            setResults([])
            setNotice('')
            setAuthorized('')
          }}
        >
          <option value="commons_video">公共视频</option>
          <option value="commons">公共图片</option>
          <option value="youtube">YouTube</option>
          <option value="bilibili">B 站</option>
          <option value="douyin">抖音</option>
        </select>
        <input
          type="search"
          aria-label="网络素材关键词"
          placeholder={topic.trim().slice(0, 80) || '输入素材关键词'}
          style={{
            flex: '1 1 180px',
            minWidth: 0,
            border: '1px solid #ced7e7',
            borderRadius: 8,
            padding: '8px 12px',
          }}
          maxLength={80}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void search()
            }
          }}
        />
        <button
          className="vw-btn vw-btn--primary"
          type="button"
          disabled={!!busy || !(query.trim() || topic.trim())}
          onClick={() => void search()}
        >
          <Search size={15} />
          {busy === 'search' ? '搜索中…' : '搜索素材'}
        </button>
      </div>
      {picks.map((p) => (
        <button
          type="button"
          className="vw-btn vw-btn--sm"
          key={p.key}
          disabled={!!busy}
          title="取消本次优先选用，保留企业库文件"
          onClick={() => onChange(picks.filter((x) => x.key !== p.key))}
        >
          {p.title.slice(0, 20)} ×
        </button>
      ))}
      {!onImported && (picks.length > 0 || results.length > 0) && (
        <p style={{ fontSize: 12, color: '#586981' }}>
          加入后保存到本企业素材库，编导将优先考虑已选素材。取消选择会保留入库文件。
        </p>
      )}
      <div role="status">{notice}</div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(min(210px,100%),1fr))',
          gap: 12,
          maxHeight: 455,
          overflowY: 'auto',
        }}
      >
        {results.map((item) => {
          const key = item.platform + '-' + item.id
          const selected = onImported ? !!saved[key] : picks.some((p) => p.key === key)
          const image = item.platform === 'commons'
          return (
            <article
              key={key}
              style={{
                padding: 10,
                borderRadius: 10,
                border: '1px solid ' + (selected ? '#285cff' : '#dbe1ed'),
                background: 'white',
              }}
            >
              <a
                href={item.pageUrl}
                target="_blank"
                rel="noreferrer"
                style={{ color: '#22324b', fontSize: 13, overflowWrap: 'anywhere' }}
              >
                {item.coverUrl?.startsWith('https://') && (
                  <img
                    src={item.coverUrl}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    alt=""
                    onError={(e) => {
                      e.currentTarget.style.display = 'none'
                    }}
                    style={{ width: '100%', height: 118, objectFit: 'cover', borderRadius: 6 }}
                  />
                )}
                {item.title || '查看来源'} ↗
              </a>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginTop: 8,
                  gap: 6,
                }}
              >
                <small>
                  {!image && item.license ? item.license + ' · ' : ''}
                  {image
                    ? item.license || '许可未知'
                    : item.durationSec
                      ? item.durationSec + ' 秒'
                      : '视频'}
                </small>
                {image && !item.canImport ? (
                  <small>仅供参考</small>
                ) : (
                  <button
                    type="button"
                    className="vw-btn vw-btn--sm"
                    disabled={
                      !!busy || (!!onImported && selected) || (!selected && picks.length >= 6)
                    }
                    onClick={() => void choose(item, key)}
                  >
                    {busy === key
                      ? '入库中…'
                      : selected
                        ? onImported
                          ? '已入库'
                          : '已选用 ✓'
                        : authorized === key
                          ? '确认已有授权并导入'
                          : onImported
                            ? '导入'
                            : '加入本次'}
                  </button>
                )}
              </div>
            </article>
          )
        })}
      </div>
      {picks.length >= 6 && <small>已选满 6 条，取消一条后可继续添加。</small>}
    </details>
  )
}
