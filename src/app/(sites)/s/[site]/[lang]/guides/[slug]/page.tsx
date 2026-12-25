import { zhPage, zhMeta } from '@/platform/antique-tile/Zh'
import { editedGuide, readEdits } from '@/platform/antique-tile/edits'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getBaseURL, getSite } from '@/platform/site'
import { isSinoTile } from '@/platform/antique-tile/content'
import { guides } from '@/platform/antique-tile/guides'
import { GuideDetail } from '@/platform/antique-tile/GuidePages'
type Props = { params: Promise<{ site: string; lang: string; slug: string }> }
export const dynamic = 'force-dynamic'
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site: slug, lang, slug: guideSlug } = await params
  if (lang === 'zh') { const localized = await zhMeta(await params, 'guides'); if (localized) return localized }

  const site = lang === 'en' ? await getSite(slug, 'en') : null
  const original = guides.find((item) => item.slug === guideSlug)
  const guide =
    site && original && isSinoTile(site, lang)
      ? editedGuide(original, await readEdits(site.id))
      : undefined
  return site && isSinoTile(site, lang) && guide
    ? {
        title: { absolute: `${guide.title} | SinoTile Sourcing` },
        description: guide.description,
        openGraph: { url: `${getBaseURL(site, slug)}/en/guides/${guide.slug}` },
        alternates: { canonical: `${getBaseURL(site, slug)}/en/guides/${guide.slug}` },
      }
    : {}
}
export default async function Page({ params }: Props) {
  const { site: slug, lang, slug: guideSlug } = await params
  if (lang === 'zh') { const localized = await zhPage(await params, 'guides'); if (localized) return localized }

  const site = lang === 'en' ? await getSite(slug, 'en') : null
  const original = guides.find((item) => item.slug === guideSlug)
  const guide =
    site && original && isSinoTile(site, lang)
      ? editedGuide(original, await readEdits(site.id))
      : undefined
  if (!site || !isSinoTile(site, lang) || !guide) notFound()
  return <GuideDetail site={site} guide={guide} />
}
