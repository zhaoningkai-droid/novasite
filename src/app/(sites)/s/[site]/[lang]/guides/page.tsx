import { zhPage, zhMeta } from '@/platform/antique-tile/Zh'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getBaseURL, getSite } from '@/platform/site'
import { isSinoTile } from '@/platform/antique-tile/content'
import { GuideIndex } from '@/platform/antique-tile/GuidePages'
type Props = { params: Promise<{ site: string; lang: string }> }
export const dynamic = 'force-dynamic'
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site: slug, lang } = await params
  if (lang === 'zh') {
    const localized = await zhMeta(await params, 'guides')
    if (localized) return localized
  }
  const site = lang === 'en' ? await getSite(slug, 'en') : null
  return site && isSinoTile(site, lang)
    ? {
        title: { absolute: 'Engineering Guides | SinoTile Sourcing' },
        description:
          'Engineering guides to Chinese roof tiles, brickwork, quality control and export packing.',
        openGraph: { url: `${getBaseURL(site, slug)}/en/guides` },
        alternates: { canonical: `${getBaseURL(site, slug)}/en/guides` },
      }
    : {}
}
export default async function Page({ params }: Props) {
  const { site: slug, lang } = await params
  if (lang === 'zh') {
    const localized = await zhPage(await params, 'guides')
    if (localized) return localized
  }
  const site = lang === 'en' ? await getSite(slug, 'en') : null
  if (!site || !isSinoTile(site, lang)) notFound()
  return <GuideIndex site={site} />
}
