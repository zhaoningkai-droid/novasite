import { NextResponse } from 'next/server'

import { getSite, isSiteLocale, siteHref } from '@/platform/site'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ site: string }> }) {
  const { site: slug } = await params
  const site = await getSite(slug, 'zh')
  if (!site) return new Response('Not found', { status: 404 })

  const enabled = (site.enabledLocales || []).filter(isSiteLocale)
  const locale = enabled.includes(site.defaultLocale) ? site.defaultLocale : enabled[0]
  if (!locale) return new Response('Not found', { status: 404 })

  return NextResponse.redirect(new URL(siteHref(slug, locale), request.url))
}
