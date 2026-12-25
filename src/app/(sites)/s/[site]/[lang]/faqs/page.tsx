import { sectionMetadata } from '@/platform/commercial/section-seo'
import { translator, localize } from '@/platform/antique-tile/translate'
import { zhSite, zhMeta } from '@/platform/antique-tile/Zh'
import { headers } from 'next/headers'
import { isSinoTile, SINO_TILE_SLUG } from '@/platform/antique-tile/content'
import { renderSelectedTemplate } from '@/platform/new-templates/selected'
import { notFound } from 'next/navigation'
import { getPayload, type Where } from 'payload'
import config from '@payload-config'

import RichText from '@/components/RichText'
import { ExecutiveTenantFAQPage } from '@/platform/legacy-templates/ExecutiveTenantPages'
import { copy, getBaseURL, getSite, isSiteLocale, jsonLD } from '@/platform/site'
import { richTextToPlainText } from '@/platform/rich-text'

type Props = {
  params: Promise<{ lang: string; site: string }>
  searchParams: Promise<{ page?: string | string[] }>
}

const plain = (value: unknown): string => {
  if (!value || typeof value !== 'object') return ''
  if (Array.isArray(value)) return value.map(plain).join(' ')
  const record = value as { text?: unknown; root?: unknown; children?: unknown }
  return `${typeof record.text === 'string' ? record.text : ''} ${plain(record.root)} ${plain(record.children)}`.trim()
}

export async function generateMetadata({ params }: Props) {
  const { site: slug, lang } = await params
  if (lang === 'zh') { const localized = await zhMeta(await params, 'faqs'); if (localized) return localized }

  if (slug !== SINO_TILE_SLUG || lang !== 'en') return sectionMetadata(slug, lang, '/faqs', 'about')
  const site = await getSite(slug, lang)
  if (!site || !isSinoTile(site, lang)) return {}
  const canonical = `${getBaseURL(site, slug)}/en/faqs`
  const title = 'Roof Tile and Brick Procurement FAQs'
  const description = 'Find answers about Chinese roof tile sizing, sample approval, batch inspection, transport protection and ordering replacement pieces for overseas projects.'
  return { title, description, alternates: { canonical }, openGraph: { title, description, url: canonical } }
}

export default async function FAQPage({ params, searchParams }: Props) {
  const { lang, site: slug } = await params
  const chineseSite = await zhSite(await params)
  const tr=translator(!!chineseSite)

  if (!isSiteLocale(lang)) notFound()
  const site = chineseSite || await getSite(slug, lang)
  if (!site) notFound()
  const newPage = chineseSite ? null : await renderSelectedTemplate(site, lang, ['faqs'])
  if (newPage) return newPage

  const payload = await getPayload({ config })
  const selectedTemplateKey =
    site.selectedTemplate && typeof site.selectedTemplate === 'object'
      ? site.selectedTemplate.key
      : ''
  if (chineseSite || isSinoTile(site, lang) || selectedTemplateKey === 'executive-industrial-pro-v1') {
    const query = await searchParams
    const rawPage = Array.isArray(query.page) ? query.page[0] : query.page
    const requestedPage = Math.max(1, Number.parseInt(rawPage || '1', 10) || 1)
    const where: Where = {
      and: [{ tenant: { equals: site.id } }, { enabled: { equals: true } }],
    }
    const pageSize = 10
    const count = await payload.find({
      collection: 'faqs',
      locale: lang,
      depth: 0,
      limit: pageSize,
      select: { id: true } as never,
      overrideAccess: true,
      where,
    })
    const totalPages = count.totalPages || 0
    const page = totalPages ? Math.min(requestedPage, totalPages) : 1
    const result = totalPages
      ? await payload.find({
          collection: 'faqs',
          locale: lang,
          depth: 0,
          limit: pageSize,
          page,
          sort: 'sortOrder',
          overrideAccess: true,
          where,
        })
      : { docs: [] }
    const items = result.docs.map((item) => ({
      id: item.id,
      question: tr(item.question),
      answer: <RichText data={localize(item.answer,!!chineseSite)} enableGutter={false} />,
    }))
    const faqPlain = result.docs.map((item) => ({
      question: tr(item.question),
      answer: tr(richTextToPlainText(item.answer) || plain(item.answer)),
    }))
    return (
      <>
        <ExecutiveTenantFAQPage
          cleanSitePaths={(!!chineseSite || isSinoTile(site, lang)) && (await headers()).get('x-novasite-site-slug') === slug}
          items={items}
          locale={lang}
          page={page}
          siteSlug={slug}
          totalPages={totalPages}
        />
        {faqPlain.length ? (
          <script
            dangerouslySetInnerHTML={{
              __html: jsonLD({
                '@context': 'https://schema.org',
                '@type': 'FAQPage',
                mainEntity: faqPlain.map((item) => ({
                  '@type': 'Question',
                  name: item.question,
                  acceptedAnswer: { '@type': 'Answer', text: item.answer },
                })),
              }),
            }}
            type="application/ld+json"
          />
        ) : null}
      </>
    )
  }

  const result = await payload.find({
    collection: 'faqs',
    locale: lang,
    depth: 0,
    limit: 100,
    sort: 'sortOrder',
    overrideAccess: true,
    where: { and: [{ tenant: { equals: site.id } }, { enabled: { equals: true } }] },
  })
  const faqs = result.docs.map((item) => ({ question: item.question, answer: plain(item.answer) }))
  const title = lang === 'zh' ? '常见问题' : 'Frequently asked questions'
  return (
    <main>
      <section className="site-page-hero">
        <div className="site-wrap">
          <span className="site-eyebrow">{copy[lang].about}</span>
          <h1>{title}</h1>
        </div>
      </section>
      <section className="site-section site-section--white">
        <div className="site-wrap site-grid" data-site-faqs>
          {faqs.map((item) => (
            <article className="site-card" key={item.question}>
              <div className="site-card__body">
                <h2>{item.question}</h2>
                <p>{item.answer}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
      {faqs.length ? (
        <script
          dangerouslySetInnerHTML={{
            __html: jsonLD({
              '@context': 'https://schema.org',
              '@type': 'FAQPage',
              mainEntity: faqs.map((item) => ({
                '@type': 'Question',
                name: item.question,
                acceptedAnswer: { '@type': 'Answer', text: item.answer },
              })),
            }),
          }}
          type="application/ld+json"
        />
      ) : null}
    </main>
  )
}
