'use client'

import { Globe, RotateCcw } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { localeOptions } from '@/platform/site-locales'

const LOCALE_LABELS: Record<string, string> = Object.fromEntries(
  localeOptions.map((item) => [item.code, item.label]),
)

export function WorkspaceLocaleSwitcher({
  companySlug,
  managingLocale,
}: {
  companySlug: string
  managingLocale: string | null
}) {
  const router = useRouter()
  const [resetting, setResetting] = useState(false)

  if (!managingLocale) return null

  const label = LOCALE_LABELS[managingLocale] || managingLocale

  const handleBackToZh = async () => {
    if (resetting) return
    setResetting(true)
    document.cookie =
      'payload-workspace-locale=; Max-Age=0; Path=/; SameSite=Lax' +
      (location.protocol === 'https:' ? '; Secure' : '')
    try {
      await fetch(`/api/workspace/${encodeURIComponent(companySlug)}/active-locale`, {
        method: 'DELETE',
      })
      router.refresh()
    } finally {
      setResetting(false)
    }
  }

  return (
    <div className="workspace-managing-site" role="status">
      <Globe size={14} aria-hidden="true" />
      <span>当前正在管理：{label}站</span>
      <button
        disabled={resetting}
        onClick={() => void handleBackToZh()}
        type="button"
      >
        <RotateCcw size={12} aria-hidden="true" />
        {resetting ? '正在返回…' : '返回中文后台'}
      </button>
    </div>
  )
}
