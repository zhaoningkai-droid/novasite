'use client'
import { useState } from 'react'
import Link from 'next/link'
export function PreviewFrame({
  title,
  src,
  code,
  contactText,
}: {
  title: string
  src: string
  code?: string
  contactText?: string
}) {
  const [width, setWidth] = useState('100%')
  const [copied, setCopied] = useState(false)
  const copyCode = async () => {
    if (!code || !navigator.clipboard) return
    await navigator.clipboard.writeText(code)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }
  return (
    <main className="preview-frame">
      <header>
        <Link href="/showcase">返回模板列表</Link>
        <strong>
          {code ? `#${code} · ` : ''}
          {title}
        </strong>
        {contactText ? <span className="preview-contact">{contactText}</span> : null}
        {['100%', '768px', '375px'].map((w, i) => (
          <button key={w} aria-pressed={width === w} onClick={() => setWidth(w)}>
            {['电脑', '平板', '手机'][i]}
          </button>
        ))}
        {code ? (
          <button className="preview-select-btn" onClick={copyCode} type="button">
            {copied ? `已复制 #${code}` : `复制编号 #${code} 选这套`}
          </button>
        ) : null}
      </header>
      <iframe title={title} src={src} style={{ width, maxWidth: '100%' }} />
    </main>
  )
}
