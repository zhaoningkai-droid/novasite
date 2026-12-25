/* eslint-disable @next/next/no-img-element */
import Link from 'next/link'
import { templatePayload as getPayload } from '@/platform/commercial/demo-data'
import config from '@payload-config'
import { ArrowDownToLine, ArrowLeft, ArrowRight, Mail, MapPin, Phone } from 'lucide-react'
import type { Tenant, User } from '@/payload-types'
import type { SiteLocale } from '@/platform/site'
import { sortedNavigation } from '@/platform/navigation-model'
import { templateCopy } from '@/platform/new-templates/copy'
import { templateHref } from '@/platform/new-templates/links'
import { Inquiry } from '@/platform/new-templates/Inquiry'
import { ProductGallery } from '@/platform/new-templates/ProductGallery'
import { loadIndustryTenantPage, industryMediaURL } from '@/platform/industry-templates/tenant'
import { safeDate, type IndustryCard, type IndustryLink, type IndustryPageModel } from '@/platform/industry-templates/model'
import { Metric, Reveal } from './Primitives'
import {
  TrinaTenantCaseCarousel,
  TrinaTenantFooter,
  TrinaTenantHeader,
  TrinaTenantHero,
  TrinaTenantNewsSpotlight,
} from './TenantClient'
import './demo.css'

type RenderOptions = {
  site: Tenant
  locale: SiteLocale
  base: string
  path?: string[]
  search?: { category?: string | string[]; page?: string | string[] }
  preview?: boolean
  user?: User
}

function localizeUnit(unit: string | null | undefined, locale: SiteLocale): string {
  if (!unit) return ''
  if (locale === 'zh') return unit
  return unit
    .replace(/年/g, '')
    .replace(/亿件/g, '00M+')
    .replace(/万件/g, '0k+')
    .replace(/个/g, '+')
}

function mergeFallbackCards(primary: IndustryCard[] = [], fallback: IndustryCard[] = []): IndustryCard[] {
  const byId = new Map(fallback.map((item) => [String(item.id), item]))
  return primary
    .map((item) => {
      if (item.title && item.title.trim()) return item
      const fb = byId.get(String(item.id))
      return fb ? { ...item, title: fb.title, summary: item.summary || fb.summary, image: item.image || fb.image } : item
    })
    .filter((item) => Boolean(item.title && item.title.trim()))
}

function TrinaTenantBody({
  model,
  locale,
}: {
  model: IndustryPageModel
  locale: SiteLocale
}) {
  const t = templateCopy(locale)
  const base = model.base

  if (model.kind === 'home') {
    return (
      <>
        <TrinaTenantHero
          banners={model.banners || []}
          company={model.company}
          base={base}
          moreLabel={t.more}
        />

        {(model.intro || (model.stats && model.stats.length > 0)) && (
          <Reveal className="home-section home-about">
            <div className="home-wrap home-about-grid">
              {model.intro && (
                <div className="home-about-copy">
                  <h2 className="home-heading">{model.intro.title}</h2>
                  <p>{model.intro.text}</p>
                  <Link className="action" href={`${base}/about`}>
                    {t.more} <ArrowRight size={17} />
                  </Link>
                </div>
              )}
              {model.stats && model.stats.length > 0 && (
                <div className="home-metrics">
                  {model.stats.map((item, i) => (
                    <Metric
                      key={i}
                      value={`${item.value || ''}${localizeUnit(item.unit, locale)}`}
                      label={item.label || ''}
                    />
                  ))}
                </div>
              )}
            </div>
          </Reveal>
        )}

        {model.products && model.products.length > 0 && (
          <Reveal className="home-section home-products">
            <div className="home-wrap trina-section-header">
              <h2 className="home-heading">{t.products}</h2>
              <Link className="action" href={`${base}/products`}>
                {t.more} <ArrowRight size={17} />
              </Link>
            </div>
            <div className="home-wrap">
              <div className="home-product-grid trina-tenant-product-grid">
                {model.products.map((p) => (
                  <Link className="home-product trina-tenant-product-card" key={p.id} href={p.href}>
                    {p.image && <img src={p.image} alt={p.title} loading="lazy" />}
                    <div className="home-product-copy">
                      <h3>
                        {p.title} <ArrowRight size={16} />
                      </h3>
                      {p.summary && <p>{p.summary}</p>}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </Reveal>
        )}

        {model.cases && model.cases.length > 0 && (
          <Reveal className="home-section home-stories">
            <div className="home-wrap">
              <div className="trina-section-header">
                <h2 className="home-heading">{t.cases}</h2>
                <Link className="action" href={`${base}/cases`}>
                  {t.more} <ArrowRight size={17} />
                </Link>
              </div>
              <div className="trina-tenant-carousel-wrap">
                <TrinaTenantCaseCarousel items={model.cases} detailLabel={t.detail} />
              </div>
            </div>
          </Reveal>
        )}

        {model.video && (
          <Reveal className="home-section home-service">
            <div className="home-wrap">
              <h2 className="home-heading">{model.video.title}</h2>
              <div className="trina-tenant-film">
                {model.video.embed ? (
                  <iframe
                    src={model.video.src}
                    title={model.video.title}
                    sandbox="allow-scripts allow-same-origin allow-presentation"
                    allowFullScreen
                  />
                ) : (
                  <video controls playsInline preload="metadata" src={model.video.src} />
                )}
              </div>
            </div>
          </Reveal>
        )}

        {model.news && model.news.length > 0 && (
          <Reveal className="home-section home-news">
            <div className="home-wrap">
              <h2 className="home-heading">{t.news}</h2>
              <TrinaTenantNewsSpotlight
                items={model.news}
                moreHref={`${base}/news`}
                moreLabel={t.more}
              />
            </div>
          </Reveal>
        )}

        {model.showInquiry && (
          <section className="home-section trina-tenant-inquiry-band">
            <div className="home-wrap trina-tenant-inquiry-grid">
              <div className="trina-tenant-inquiry-copy">
                <p className="section-kicker">{locale === 'zh' ? '在线询盘' : 'INQUIRY'}</p>
                <h2 className="home-heading">{model.inquiryTitle || t.quote}</h2>
                {model.inquiryDescription && <p>{model.inquiryDescription}</p>}
                {model.contact?.phone && (
                  <p className="trina-inquiry-contact-item">
                    <Phone size={16} /> <a href={`tel:${model.contact.phone}`}>{model.contact.phone}</a>
                  </p>
                )}
                {model.contact?.email && (
                  <p className="trina-inquiry-contact-item">
                    <Mail size={16} /> <a href={`mailto:${model.contact.email}`}>{model.contact.email}</a>
                  </p>
                )}
                {model.contact?.address && (
                  <p className="trina-inquiry-contact-item">
                    <MapPin size={16} /> <span>{model.contact.address}</span>
                  </p>
                )}
              </div>
              <div className="trina-tenant-inquiry-form">
                <Inquiry
                  site={model.site}
                  locale={model.locale}
                  preview={model.preview}
                  requiredFields={model.requiredFields}
                />
              </div>
            </div>
          </section>
        )}
      </>
    )
  }

  const defaultTemplateBanner =
    model.kind === 'about'
      ? '/sites/trinasolar/3bfd5fb3a4-touzibanner.jpg'
      : '/sites/trinasolar/4fac32cbf1-press-releases_banner.jpg'

  const heroImage =
    model.image ||
    model.images?.[0] ||
    defaultTemplateBanner

  if (model.kind === 'product') {
    return (
      <div className="interior-page">
        <section className="detail-hero">
          <div className="site-container detail-hero-grid">
            <div className="detail-hero-media trina-tenant-gallery-box">
              <ProductGallery images={model.images || []} title={model.title} />
            </div>
            <div className="detail-hero-copy">
              <p className="section-kicker">{model.model || t.products}</p>
              <h1>{model.title}</h1>
              {model.summary && <p>{model.summary}</p>}
              <div className="hero-actions">
                <a className="action trina-btn-solid" href="#product-inquiry">
                  {t.quote} <ArrowRight size={17} />
                </a>
                {model.datasheet && (
                  <a
                    className="action"
                    href={model.datasheet}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ArrowDownToLine size={17} /> {t.download}
                  </a>
                )}
              </div>
            </div>
          </div>
          {model.parameters && model.parameters.length > 0 && (
            <div className="site-container metric-grid detail-specs">
              {model.parameters.slice(0, 4).map((param, idx) => (
                <div className="metric" key={idx}>
                  <strong>{param.value}</strong>
                  <span>{param.label}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {model.content && (
          <section className="section">
            <div className="site-container">
              <p className="section-kicker">{t.description}</p>
              <h2>{t.description}</h2>
              <div className="trina-rich-content">{model.content}</div>
            </div>
          </section>
        )}

        {model.parameters && model.parameters.length > 0 && (
          <section className="section soft-panel">
            <div className="site-container">
              <p className="section-kicker">Specifications</p>
              <h2>{t.specs}</h2>
              <div className="trina-specs-table-wrap">
                <table className="trina-specs-table">
                  <tbody>
                    {model.parameters.map((row, i) => (
                      <tr key={i}>
                        <th scope="row">{row.label}</th>
                        <td>{row.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {model.products && model.products.length > 0 && (
          <section className="section card-section">
            <div className="site-container">
              <p className="section-kicker">{t.more}</p>
              <h2>{t.products}</h2>
              <div className="tile-grid interior-card-grid">
                {model.products.map((item) => (
                  <article className="tile interior-card" key={item.id}>
                    <Link
                      className={item.image ? 'tile-media' : 'tile-media trina-card-placeholder'}
                      href={item.href}
                    >
                      {item.image ? (
                        <img src={item.image} alt={item.title} loading="lazy" />
                      ) : (
                        <span>{model.company}</span>
                      )}
                    </Link>
                    <div className="tile-pad">
                      <h3>
                        <Link href={item.href}>{item.title}</Link>
                      </h3>
                      {item.summary && <p className="interior-card-description">{item.summary}</p>}
                      <Link className="action" href={item.href}>
                        {t.detail} <ArrowRight size={16} />
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}

        <section className="section trina-tenant-inquiry-band" id="product-inquiry">
          <div className="site-container trina-tenant-inquiry-grid">
            <div className="trina-tenant-inquiry-copy">
              <p className="section-kicker">{locale === 'zh' ? '产品咨询' : 'PRODUCT INQUIRY'}</p>
              <h2>{model.title}</h2>
              <p>{model.inquiryDescription || model.summary}</p>
            </div>
            <div className="trina-tenant-inquiry-form">
              <Inquiry
                site={model.site}
                locale={model.locale}
                preview={model.preview}
                product={model.title}
                productId={model.productId}
                requiredFields={model.requiredFields}
              />
            </div>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="interior-page">
      <section className="hero">
        <div className="site-container hero-copy">
          <p className="eyebrow">{model.company}</p>
          <h1>{model.title}</h1>
          {model.summary && <p className="hero-detail">{model.summary}</p>}
        </div>
        <div className="hero-media">
          <img src={heroImage} alt={model.title} />
        </div>
      </section>

      {model.kind === 'catalog' && (
        <section className="section card-section">
          <div className="site-container">
            {model.categories && model.categories.length > 0 && (
              <div className="download-filters" style={{ marginBottom: '2rem' }}>
                <div className="chip-list" aria-label={t.all}>
                  <Link
                    className={!model.activeCategory ? 'trina-chip is-active' : 'trina-chip'}
                    href={`${base}/${model.section}`}
                  >
                    {t.all}
                  </Link>
                  {model.categories.map((cat) => {
                    const isActive =
                      model.activeCategory &&
                      cat.href.endsWith(`category=${encodeURIComponent(model.activeCategory)}`)
                    return (
                      <Link
                        key={cat.href}
                        className={isActive ? 'trina-chip is-active' : 'trina-chip'}
                        href={cat.href}
                      >
                        {cat.label}
                      </Link>
                    )
                  })}
                </div>
              </div>
            )}

            {model.cards && model.cards.length > 0 ? (
              <div className="tile-grid interior-card-grid">
                {model.cards.map((item) => (
                  <article className="tile interior-card" key={item.id}>
                    <Link
                      className={item.image ? 'tile-media' : 'tile-media trina-card-placeholder'}
                      href={item.href}
                    >
                      {item.image ? (
                        <img src={item.image} alt={item.title} loading="lazy" />
                      ) : (
                        <span>{model.company}</span>
                      )}
                    </Link>
                    <div className="tile-pad">
                      {item.date && <p className="article-date">{safeDate(item.date)}</p>}
                      <h3>
                        <Link href={item.href}>{item.title}</Link>
                      </h3>
                      {item.summary && <p className="interior-card-description">{item.summary}</p>}
                      <Link className="action" href={item.href}>
                        {t.detail} <ArrowRight size={16} />
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="empty">{t.empty}</p>
            )}

            {model.pagination && model.pagination.totalPages > 1 && (
              <nav className="pager" aria-label="Pagination">
                {Array.from({ length: model.pagination.totalPages }, (_, i) => {
                  const p = i + 1
                  const dest = `${base}/${model.section}?${new URLSearchParams({
                    ...(model.activeCategory ? { category: model.activeCategory } : {}),
                    page: String(p),
                  })}`
                  return (
                    <Link
                      key={p}
                      href={dest}
                      className="trina-page-btn"
                      aria-current={p === model.pagination?.page ? 'page' : undefined}
                    >
                      {p}
                    </Link>
                  )
                })}
              </nav>
            )}
          </div>
        </section>
      )}

      {model.kind === 'article' && (
        <>
          <article className="section">
            <div className="article-content site-container">
              <Link className="back-link" href={`${base}/${model.section}`}>
                <ArrowLeft size={17} /> {t.more}
              </Link>
              {model.model && <p className="article-date">{safeDate(model.model)}</p>}
              {model.summary && <p className="article-lead">{model.summary}</p>}
              {model.images?.[0] && (
                <div className="trina-article-cover">
                  <img src={model.images[0]} alt={model.title} />
                </div>
              )}
              <div className="trina-rich-content">{model.content}</div>
            </div>
          </article>
          {model.cards && model.cards.length > 0 && (
            <section className="section soft-panel">
              <div className="site-container">
                <h2>{t.more}</h2>
                <div className="news-list">
                  {model.cards.map((item) => (
                    <Link className="list-entry" key={item.id} href={item.href}>
                      <div className="tile-pad">
                        {item.date && <p className="article-date">{safeDate(item.date)}</p>}
                        <h3>{item.title}</h3>
                      </div>
                      <ArrowRight size={20} />
                    </Link>
                  ))}
                </div>
              </div>
            </section>
          )}
        </>
      )}

      {model.kind === 'about' && (
        <>
          {model.intro && (
            <section className="section">
              <div className="site-container">
                <p className="section-kicker">{model.company}</p>
                <h2>{model.intro.title}</h2>
                <p className="reading-width" style={{ fontSize: '1.08rem', lineHeight: 1.8 }}>
                  {model.intro.text}
                </p>
              </div>
            </section>
          )}
          {model.modules?.map((mod, i) => (
            <Reveal
              key={i}
              className={`section split-section split-${i % 2 ? 'reverse' : 'forward'}`}
            >
              <div className={`site-container block-content ${mod.image ? 'with-media' : ''}`}>
                <div className="block-copy">
                  <p className="section-kicker">{String(i + 1).padStart(2, '0')}</p>
                  <h2>{mod.title}</h2>
                  {mod.text && <p>{mod.text}</p>}
                </div>
                {mod.image && (
                  <div className="block-media">
                    <img src={mod.image} alt={mod.title} loading="lazy" />
                  </div>
                )}
              </div>
            </Reveal>
          ))}
          {model.certificates && (
            <section className="section soft-panel">
              <div className="site-container">
                <p className="section-kicker">Recognition</p>
                <h2>{t.certificate}</h2>
                <p className="reading-width">{model.certificates}</p>
              </div>
            </section>
          )}
        </>
      )}

      {model.kind === 'faqs' && (
        <section className="section">
          <div className="site-container">
            <p className="section-kicker">FAQ</p>
            <h2>{model.title}</h2>
            <div className="trina-faq-list">
              {model.faqs && model.faqs.length > 0 ? (
                model.faqs.map((f, idx) => (
                  <details key={f.id} className="trina-faq-item" open={idx === 0}>
                    <summary>
                      <span>{String(idx + 1).padStart(2, '0')}</span>
                      <strong>{f.question}</strong>
                    </summary>
                    <div className="trina-faq-answer">{f.answer}</div>
                  </details>
                ))
              ) : (
                <p className="empty">{t.empty}</p>
              )}
            </div>
          </div>
        </section>
      )}

      {model.kind === 'contact' && (
        <section className="section trina-tenant-inquiry-band">
          <div className="site-container trina-tenant-inquiry-grid">
            <div className="trina-tenant-inquiry-copy">
              <p className="section-kicker">{t.contact}</p>
              <h2>{model.company}</h2>
              {model.summary && <p>{model.summary}</p>}
              {model.contact?.address && (
                <p className="trina-inquiry-contact-item">
                  <MapPin size={17} /> <span>{model.contact.address}</span>
                </p>
              )}
              {model.contact?.phone && (
                <p className="trina-inquiry-contact-item">
                  <Phone size={17} /> <a href={`tel:${model.contact.phone}`}>{model.contact.phone}</a>
                </p>
              )}
              {model.contact?.email && (
                <p className="trina-inquiry-contact-item">
                  <Mail size={17} /> <a href={`mailto:${model.contact.email}`}>{model.contact.email}</a>
                </p>
              )}
              {model.contact?.qr && model.contact.qr.length > 0 && (
                <div className="trina-qr-grid">
                  {model.contact.qr.map((qr) => (
                    <figure key={qr.label}>
                      <img src={qr.image} alt={qr.label} width={120} height={120} />
                      <figcaption>{qr.label}</figcaption>
                    </figure>
                  ))}
                </div>
              )}
            </div>
            {model.showInquiry && (
              <div className="trina-tenant-inquiry-form">
                <Inquiry
                  site={model.site}
                  locale={model.locale}
                  preview={model.preview}
                  requiredFields={model.requiredFields}
                />
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  )
}

export async function renderTrinaTenantPage(options: RenderOptions) {
  const { site, locale, base, preview, user } = options
  const model = await loadIndustryTenantPage({
    ...options,
    template: { key: 'trinasolar-energy-v1' },
  })

  // 如果当前是非中文站点且存在未翻译的空壳条目（如案例/新闻标题为空），自动从默认中文语言回退补齐
  if (locale !== 'zh') {
    const fallbackModel = await loadIndustryTenantPage({
      ...options,
      locale: 'zh',
      template: { key: 'trinasolar-energy-v1' },
    })
    if (model.kind === 'home') {
      model.cases = mergeFallbackCards(model.cases, fallbackModel.cases)
      model.news = mergeFallbackCards(model.news, fallbackModel.news)
      model.products = mergeFallbackCards(model.products, fallbackModel.products)
    } else if (model.kind === 'catalog') {
      model.cards = mergeFallbackCards(model.cards, fallbackModel.cards)
    }
  }

  const payload = await getPayload({ config })
  const access = { overrideAccess: !user, user, locale, depth: 0 }
  const where = { tenant: { equals: site.id } }
  const [nav, products, news, cases] = await Promise.all([
    payload.find({
      ...access,
      collection: 'site-navigation',
      limit: 1,
      where: { and: [where, { localeCode: { equals: locale } }] },
    }),
    payload.find({
      ...access,
      collection: 'product-categories',
      pagination: false,
      sort: 'sortOrder',
      where,
    }),
    payload.find({
      ...access,
      collection: 'news-categories',
      pagination: false,
      sort: 'sortOrder',
      where,
    }),
    payload.find({
      ...access,
      collection: 'case-categories',
      pagination: false,
      sort: 'sortOrder',
      where,
    }),
  ])

  const t = templateCopy(locale)
  const href = (value: string) => templateHref(base, value)
  const group = (docs: typeof products.docs | typeof news.docs, section: string) =>
    docs
      .filter((item) => item.name && item.slug)
      .map((item) => ({
        label: item.name,
        href: `${base}/${section}?category=${encodeURIComponent(item.slug || '')}`,
      }))
  const groups: Record<string, IndustryLink[]> = {
    products: group(products.docs, 'products'),
    news: group(news.docs, 'news'),
    cases: group(cases.docs, 'cases'),
  }
  const document = nav.docs[0]
  const defaults = ['home', 'products', 'cases', 'news', 'about', 'faqs', 'contact'] as const
  const rawLinks: IndustryLink[] = document?.items?.length
    ? sortedNavigation(document.items).flatMap((item) => {
        const normalizedHref = item.href === '/faq' ? '/faqs' : item.href
        const destination = normalizedHref ? href(normalizedHref || '') : ''
        if (destination === null) return []
        const section = ['products', 'news', 'cases'].find(
          (value) => destination.split('?')[0] === `${base}/${value}`,
        )
        const sectionGroup = section ? groups[section] : []
        const children = item.children?.length
          ? item.children.flatMap((child, childIdx) => {
              const matched =
                sectionGroup.find((g) => g.label === child.label) ||
                (!child.href?.includes('?') ? sectionGroup[childIdx] : undefined)
              if (matched) return [{ label: child.label || matched.label, href: matched.href }]
              const childDest = href(child.href || '')
              return childDest ? [{ label: child.label, href: childDest }] : []
            })
          : sectionGroup
        return [{ label: item.label, href: destination, children }]
      })
    : defaults.map((key) => ({
        label: t[key],
        href: key === 'home' ? base : `${base}/${key}`,
        children: groups[key],
      }))

  const faqHref = `${base}/faqs`
  const hasFaq = rawLinks.some((item) => item.href === faqHref)
  const links: IndustryLink[] = hasFaq
    ? rawLinks
    : (() => {
        const faqItem: IndustryLink = { label: t.faqs, href: faqHref, children: [] }
        const contactIdx = rawLinks.findIndex((item) => item.href === `${base}/contact`)
        if (contactIdx === -1) return [...rawLinks, faqItem]
        return [...rawLinks.slice(0, contactIdx), faqItem, ...rawLinks.slice(contactIdx)]
      })()

  const footer = site.fixedPages?.footer
  const quickLinks = (
    document?.quickLinks?.length ? document.quickLinks : footer?.quickLinks || []
  ).flatMap((item) => {
    if (!item.label) return []
    const destination = href(item.href || '')
    return destination ? [{ label: item.label, href: destination }] : []
  })
  const social = Object.entries(footer?.socialLinks || {}).filter(
    (entry): entry is [string, string] =>
      typeof entry[1] === 'string' && /^https?:\/\//i.test(entry[1]),
  )

  const isHome = model.kind === 'home'
  const logo = industryMediaURL(site.branding.logo) || undefined
  const languages = site.enabledLocales?.length ? [...site.enabledLocales] : [locale]

  return (
    <div className="trina-demo">
      <div id="top" className={isHome ? 'trina-site trina-home' : 'trina-site trina-interior'}>
        {preview && (
          <div className="trina-preview-banner">
            智慧能源 · 天合风格 · {t.preview}
          </div>
        )}
        <TrinaTenantHeader
          company={site.branding.companyName}
          headerText={site.branding.headerText || ''}
          logo={logo}
          base={base}
          locale={locale}
          languages={languages}
          links={links}
          quoteLabel={t.quote}
          isHome={isHome}
        />
        <main id="nt-main">
          <TrinaTenantBody model={model} locale={locale} />
        </main>
        <Link className="home-contact" href={`${base}/contact`}>
          <Mail size={16} /> {t.contact}
        </Link>
        <TrinaTenantFooter
          company={site.branding.companyName}
          logo={logo}
          tagline={footer?.intro || document?.footerIntro || site.branding.tagline}
          base={base}
          locale={locale}
          links={links}
          quickLinks={quickLinks}
          contact={model.contact}
          social={social}
        />
      </div>
    </div>
  )
}
