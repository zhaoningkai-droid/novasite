'use client'
import { useState } from 'react'
import Link from 'next/link'
export function PreviewFrame({ title, src }: { title: string; src: string }) {
  const [width, setWidth] = useState('100%')
  return <main className="preview-frame"><header><Link href="/showcase">返回模板列表</Link><strong>{title}</strong>
    {['100%','768px','375px'].map((w,i) => <button key={w} aria-pressed={width===w} onClick={() => setWidth(w)}>{['电脑','平板','手机'][i]}</button>)}</header>
    <iframe title={title} src={src} style={{ width, maxWidth:'100%' }} /></main>
}
