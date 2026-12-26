'use client'

import { ExternalLink, Globe } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { localeOptions } from '@/platform/site-locales'

const LOCALE_LABELS: Record<string, string> = Object.fromEntries(
  localeOptions.map((item) => [item.code, item.label]),
)

export function WorkspaceLocaleSwitcher({
  companySlug,
  activeLocale,
  siteDefaultLocale,
  enabledLocales,
  primaryDomain,
}: {
  companySlug: string
  activeLocale: string
  siteDefaultLocale: string
  enabledLocales: string[]
  primaryDomain?: string | null
}) {
  const router = useRouter()
  const [switching, setSwitching] = useState(false)

  if (!enabledLocales.length) return null

  const cleanDomain = (primaryDomain || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '')
  const previewHref = cleanDomain
    ? `https://${cleanDomain}/${activeLocale}`
    : `/s/${companySlug}/${activeLocale}`

  const handleChange = async (nextLocale: string) => {
    if (switching || !nextLocale || nextLocale === activeLocale) return
    setSwitching(true)
    document.cookie =
      'payload-workspace-locale=' +
      encodeURIComponent(nextLocale) +
      '; Max-Age=31536000; Path=/; SameSite=Lax' +
      (location.protocol === 'https:' ? '; Secure' : '')
    try {
      await fetch(`/api/workspace/${encodeURIComponent(companySlug)}/active-locale`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ locale: nextLocale }),
      })
      router.refresh()
    } finally {
      setSwitching(false)
    }
  }

  return (
    <div className="workspace-locale-switcher">
      <label className="workspace-locale-switcher__select">
        <Globe size={14} aria-hidden="true" />
        <span>当前管理</span>
        <select
          aria-label="切换当前管理的语言站"
          disabled={switching}
          onChange={(e) => void handleChange(e.target.value)}
          value={activeLocale}
        >
          {enabledLocales.map((code) => (
            <option key={code} value={code}>
              {LOCALE_LABELS[code] || code}站{code === siteDefaultLocale ? ' (默认)' : ''}
            </option>
          ))}
        </select>
      </label>
      <a
        className="workspace-locale-switcher__preview"
        href={previewHref}
        rel="noopener noreferrer"
        target="_blank"
      >
        预览当前语言站
        <ExternalLink size={12} aria-hidden="true" />
      </a>
    </div>
  )
}
