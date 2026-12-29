'use client'

import Image from 'next/image'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { readWorkspaceResponse, workspaceErrorMessage } from '../WorkspaceEditor/workspaceResponse'
import { isWorkspaceImage, type WorkspaceMediaImage } from './WorkspaceMediaBrowser'
import './workspace-image-library.scss'

type Result = { docs?: WorkspaceMediaImage[]; page?: number; totalPages?: number; message?: string }
export function WorkspaceImageLibrary({ companySlug, canUpload }: { companySlug: string; canUpload: boolean }) {
  const [images, setImages] = useState<WorkspaceMediaImage[]>([])
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [file, setFile] = useState<File | null>(null)
  const [alt, setAlt] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [uploading, setUploading] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const endpoint = '/api/workspace/' + encodeURIComponent(companySlug) + '/media'
  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response = await fetch(endpoint + '?' + new URLSearchParams({ query: search, page: String(page) }), { cache: 'no-store' })
      const result = await readWorkspaceResponse<Result>(response)
      if (!response.ok) throw new Error(result.message || '图片读取失败。')
      setImages((result.docs || []).filter(isWorkspaceImage))
      setPages(Math.max(1, result.totalPages || 1))
    } catch (error) { setMessage(workspaceErrorMessage(error, '图片读取失败，请重试。')) }
    finally { setLoading(false) }
  }, [endpoint, page, search])
  useEffect(() => { void load() }, [load])
  const upload = async (event: FormEvent) => {
    event.preventDefault()
    if (uploading) return
    if (!file || !alt.trim()) { setMessage('请选择图片并填写图片说明。'); return }
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || !file.size || file.size > 500 * 1024) {
      setMessage('请选择不超过 500KB 的 JPG、PNG 或 WebP 图片。'); return
    }
    setUploading(true)
    try {
      const form = new FormData()
      form.set('file',file); form.set('alt',alt.trim()); form.set('productImage','true')
      const response = await fetch(endpoint, { method: 'POST', body: form })
      const result = await readWorkspaceResponse<Result>(response)
      if (!response.ok) throw new Error(result.message || '上传失败。')
      setFile(null); setAlt(''); if (input.current) input.current.value = ''
      setQuery(''); setSearch(''); setPage(1); setMessage('图片已上传，可在产品和首页编辑中选择。')
      await load()
    } catch (error) { setMessage(workspaceErrorMessage(error, '上传失败，请重试。')) }
    finally { setUploading(false) }
  }
  return <section className="workspace-image-library">
    <h1>企业图片</h1><p>查看和上传当前企业的图片。移除页面中的图片不会删除图库原文件。</p>
    {canUpload && <form onSubmit={upload}>
      <label>选择图片 <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] || null)} /></label>
      <label>图片说明 <input value={alt} maxLength={200} onChange={e => setAlt(e.target.value)} placeholder="例如产品名称" /></label>
      <button disabled={uploading} type="submit">{uploading ? '上传中…' : '上传图片'}</button>
      <small>支持 JPG、PNG、WebP，单张不超过 500KB。产品图建议正方形。</small>
    </form>}
    {message && <p role="status">{message}</p>}
    <form onSubmit={e => { e.preventDefault(); setPage(1); setSearch(query.trim()) }}>
      <label>搜索图片 <input value={query} onChange={e => setQuery(e.target.value)} placeholder="名称或图片说明" /></label>
      <button type="submit">搜索</button>
    </form>
    {loading ? <p>正在加载图片…</p> : images.length ? <div className="workspace-image-library__grid">
      {images.map(item => <article key={item.id}>
        {item.thumbnailURL || item.url ? <Image unoptimized width={240} height={160} alt={item.alt || ''} src={(item.thumbnailURL || item.url)!} /> : null}
        <strong>{item.alt || item.filename || '企业图片'}</strong><small>{item.filename}</small>
      </article>)}
    </div> : <p>暂无符合条件的图片。</p>}
    <div className="workspace-image-library__pages">
      <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>上一页</button>
      <span>第 {page} / {pages} 页</span>
      <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>下一页</button>
    </div>
  </section>
}
