'use client'

import { Globe } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { localeOptions, type SiteLocale } from '@/platform/site-locales'

export function WorkspaceLocaleSwitcher({ companySlug, managingLocale, enabledLocales }: {
  companySlug: string
  managingLocale: SiteLocale | null
  enabledLocales: SiteLocale[]
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const change = async (locale: string) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/workspace/${encodeURIComponent(companySlug)}/active-locale`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ locale }),
      })
      if (!response.ok) throw new Error('switch failed')
      router.refresh()
    } catch {
      setError('切换失败，请重试。')
    } finally {
      setBusy(false)
    }
  }
  return <div className="workspace-managing-site">
    <Globe size={15} aria-hidden="true" />
    <label>内容语言 <select aria-label="内容语言" disabled={busy} value={managingLocale || ''}
      onChange={(event) => void change(event.target.value)}>
      {localeOptions.filter(({ code }) => enabledLocales.includes(code)).map(({ code, label }) =>
        <option key={code} value={code}>{label}</option>)}
    </select></label>
    {error && <span role="alert">{error}</span>}
  </div>
}
