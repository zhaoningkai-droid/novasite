import { NextResponse } from 'next/server'

import { getSite, isSiteLocale, siteHref } from '@/platform/site'
import { resolveVisitorLocale } from '@/platform/visitor-locale'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ site: string }> }) {
  const { site: slug } = await params
  const site = await getSite(slug, 'zh')
  if (!site) return new Response('Not found', { status: 404 })

  const enabled = (site.enabledLocales || []).filter(isSiteLocale)
  if (!enabled.length) return new Response('Not found', { status: 404 })
  const locale = resolveVisitorLocale(request, enabled, site.defaultLocale)

  return NextResponse.redirect(new URL(siteHref(slug, locale), request.url), {
    headers: { 'Cache-Control': 'no-store', Vary: 'CF-IPCountry, Cookie' },
  })
}
