'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import type { SiteLocale } from '@/platform/site-locales'
import { productWhatsAppURL } from './product-whatsapp'

export function ProductWhatsApp({ phone, product, locale, className, disabled = false }: {
  phone?: string | null
  product: string
  locale: SiteLocale
  className?: string
  disabled?: boolean
}) {
  const pathname = usePathname()
  const [page, setPage] = useState<string>()
  useEffect(() => {
    const url = new URL(window.location.href)
    url.hash = ''
    // Do not disclose advertising identifiers or other query parameters to WhatsApp.
    url.search = ''
    setPage(url.href)
  }, [pathname, locale, product])
  const href = productWhatsAppURL(phone, product, locale, page)
  if (!href || disabled) return null
  return <a className={className} href={href} target="_blank" rel="noopener noreferrer">WhatsApp</a>
}
