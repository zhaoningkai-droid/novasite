import { renderExecutiveHome } from '@/platform/legacy-templates/renderExecutiveHome'
import { zhPage, zhMeta } from '@/platform/antique-tile/Zh'
import { renderSelectedTemplate } from '@/platform/new-templates/selected'
import configPromise from '@payload-config'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'

import { getSite, isSiteLocale, siteHref } from '@/platform/site'
import { richTextToPlainText } from '@/platform/rich-text'
import { productCoverURL } from '@/platform/productImages'
import { ExecutiveTenantHome } from '@/platform/legacy-templates/ExecutiveTenantHome'
import type { ExecutiveImageItem, ExecutiveHomeCard, ExecutiveHomeSettings, ExecutiveTenantHomeData } from '@/platform/legacy-templates/executive-home-model'
import { SitePageBlocks } from './SitePageBlocks'
import type { Page } from '@/payload-types'
import { isSinoTile } from '@/platform/antique-tile/content'
import { SinoTileHome } from '@/platform/antique-tile/Pages'

type Props = { params: Promise<{ lang: string; site: string }> }

export const dynamic = 'force-dynamic'

export default async function SiteHome({ params }: Props) {
  const { lang, site: siteSlug } = await params
  if (lang === 'zh') { const localized = await zhPage(await params, ''); if (localized) return localized }

  if (!isSiteLocale(lang)) notFound()
  const site = await getSite(siteSlug, lang)
  if (!site) notFound()
  if (isSinoTile(site, lang)) return <SinoTileHome site={site} />
  const newPage = await renderSelectedTemplate(site, lang, [])
  if (newPage) return newPage

  const payload = await getPayload({ config: configPromise })
  const homepage = site.fixedPages?.homepage as (NonNullable<typeof site.fixedPages>['homepage'] & {
    banners?: Array<{ desktopImage?: string; description?: string; linkType?: 'external' | 'internal' | 'none'; linkURL?: string; mobileImage?: string; sortOrder?: number; title?: string }> | null
    companyIntro?: string | null
    companyIntroTitle?: string | null
    executiveHome?: ExecutiveHomeSettings | null
    inquiryDescription?: string | null
    inquiryRequiredFields?: Record<string, boolean> | null
    inquiryTitle?: string | null
    introImage?: { alt?: string | null; thumbnailURL?: string | null; url?: string | null } | number | null
    strengthItems?: Array<{ image?: { alt?: string | null; thumbnailURL?: string | null; url?: string | null } | number | null; label?: string | null; sortOrder?: number | null; unit?: string | null; value?: string | null }> | null
    videoMedia?: { url?: string | null } | number | null
    videoURL?: string | null
  }) | undefined
  const configuredNewsCategory = homepage?.featuredNewsCategory as number | { id: number } | null | undefined
  const featuredNewsCategoryID = typeof configuredNewsCategory === 'number' ? configuredNewsCategory : configuredNewsCategory?.id
  const selectedTemplateKey = site.selectedTemplate && typeof site.selectedTemplate === 'object' ? site.selectedTemplate.key : ''
  const isExecutive = selectedTemplateKey === 'executive-industrial-pro-v1'
  if (isExecutive) return renderExecutiveHome(site, lang)
  const executiveSettings = homepage?.executiveHome || {}
  const faqLimit = Math.max(1, Math.min(12, Number(executiveSettings.faqLimit) || 6))
  const [products, posts, news, cases, pages, productCategories, faqs] = await Promise.all([
    payload.find({ collection: 'products', locale: lang, depth: 1, limit: isExecutive ? 12 : 8, overrideAccess: true, sort: ['sortOrder', '-publishedAt', 'id'], where: { and: [{ tenant: { equals: site.id } }, { _status: { equals: 'published' } }, { featured: { equals: true } }] } }),
    payload.find({ collection: 'posts', locale: lang, depth: 1, limit: 3, sort: '-publishedAt', overrideAccess: true, where: { and: [{ tenant: { equals: site.id } }, { _status: { equals: 'published' } }] } }),
    payload.find({ collection: 'news', locale: lang, depth: 1, limit: isExecutive ? 6 : 3, sort: ['sortOrder', '-publishedAt', 'id'], overrideAccess: true, where: { and: [{ tenant: { equals: site.id } }, { _status: { equals: 'published' } }, { featured: { equals: true } }, ...(featuredNewsCategoryID ? [{ category: { equals: featuredNewsCategoryID } }] : [])] } }),
    payload.find({ collection: 'cases', locale: lang, depth: 1, limit: isExecutive ? 8 : 4, sort: ['sortOrder', '-publishedAt', 'id'], overrideAccess: true, where: { and: [{ tenant: { equals: site.id } }, { _status: { equals: 'published' } }, { featured: { equals: true } }] } }),
    payload.find({ collection: 'pages', locale: lang, depth: 2, limit: 1, sort: '-updatedAt', overrideAccess: true, where: { and: [{ tenant: { equals: site.id } }, { _status: { equals: 'published' } }] } }),
    payload.find({ collection: 'product-categories', locale: lang, depth: 1, limit: 8, sort: 'sortOrder', overrideAccess: true, where: { tenant: { equals: site.id } } }),
    isExecutive && executiveSettings.faqEnabled ? payload.find({ collection: 'faqs', locale: lang, depth: 0, limit: faqLimit, sort: 'sortOrder', overrideAccess: true, where: { and: [{ tenant: { equals: site.id } }, { enabled: { equals: true } }] } }) : Promise.resolve({ docs: [] }),
  ])


  const homePageDocument = pages.docs[0] || ({
    createdAt: site.createdAt,
    hero: { links: [], type: 'lowImpact' },
    id: 0,
    layout: [],
    slug: 'home',
    title: site.branding.companyName,
    updatedAt: site.updatedAt,
  } satisfies Partial<Page> as Page)

  return (
    <SitePageBlocks
      cases={cases.docs}
      locale={lang}
      news={news.docs}
      page={homePageDocument}
      posts={posts.docs}
      productCategories={productCategories.docs}
      products={products.docs}
      site={site}
      siteSlug={siteSlug}
    />
  )
}

export async function generateMetadata({params}: Props){return (await zhMeta(await params,'')) ?? {}}
