'use client'
import { useState } from 'react'
export function CopyButton({ value, absolute = false }: { value: string; absolute?: boolean }) {
  const [fallback, setFallback] = useState('')
  const [done, setDone] = useState(false)
  return <><button type="button" onClick={async () => {
    const text = absolute ? new URL(value, location.origin).href : value
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1800) }
    catch { setFallback(text) }
  }}>{done ? '已复制' : absolute ? '复制链接' : '复制编号'}</button>
  {fallback && <input aria-label="手动复制" value={fallback} readOnly onFocus={e => e.target.select()} />}</>
}
