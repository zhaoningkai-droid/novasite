import {editedMatrix,readEdits} from '@/platform/antique-tile/edits'
import { selectedNewTemplate } from '@/platform/new-templates/selected'
import { TemplateShell } from '@/platform/new-templates/Shell'
import '@/platform/new-templates/templates.css'
import Image from 'next/image'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'
import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { copy, getBaseURL, getSite, isSiteLocale, isSiteSuspended, jsonLD, locales, siteHref } from '@/platform/site'
import {
  ExecutiveTenantHeader,
  type ExecutiveNavigationGroup,
} from '@/platform/legacy-templates/ExecutiveTenantHeader'
import { ExecutiveTenantQuoteDialog } from '@/platform/legacy-templates/ExecutiveTenantQuoteDialog'
import { CustomerBrand } from '@/platform/components/CustomerBrand/CustomerBrand'
import { ContactQRCodes } from '@/platform/components/ContactQRCodes/ContactQRCodes'
import { sortedNavigation } from '@/platform/navigation-model'
import { GeistSans } from 'geist/font/sans'
import { headers } from 'next/headers'
import { platformDomainsEnabled } from '@/platform/platform-hosts'
import { Ga4Collector } from '@/platform/analytics/Ga4Collector'
import { CookieConsent } from '@/platform/components/CookieConsent/CookieConsent'
import { ga4TrackingTarget } from '@/platform/analytics/ga4-config'
import { ga4RealtimeEvent } from '@/platform/analytics/ga4-realtime-key.server'
import { SupplyFooter, SupplyBrand } from '@/platform/antique-tile/SupplyFrame'
import '@/platform/antique-tile/supply.css'
import { FloatingChat, QuoteButton } from '@/platform/antique-tile/RFQForm'
import { isSinoTile, matrixByDimension, type Dimension } from '@/platform/antique-tile/content'

import '../../../../(frontend)/globals.css'
import './site.css'
import './atelier.css'
import '@/app/(sites)/template-demo/[key]/[lang]/executive-demo.css'
import '@/platform/antique-tile/antique-tile.css'

type Props = { children: React.ReactNode; params: Promise<{ lang: string; site: string }> }

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, site: siteSlug } = await params
  if (!isSiteLocale(lang)) return {}
  const site = await getSite(siteSlug, lang)
  if (!site) return {}
  const enabledLocales = [...(site.enabledLocales?.length ? site.enabledLocales : locales)]
  if (!enabledLocales.includes(lang)) return {}
  const baseURL = getBaseURL(site, siteSlug)
  const title = site.branding.companyName
  const description = site.seo?.defaultDescription || site.branding.tagline || title
  const favicon = typeof site.branding.favicon === 'object' ? site.branding.favicon?.url : undefined

  return {
    metadataBase: new URL(baseURL),
    title: { default: title, template: `%s · ${site.seo?.titleSuffix || title}` },
    description,
    alternates: {
      canonical: `${baseURL}/${lang}`,
      languages: Object.fromEntries(
        (isSinoTile(site, lang) ? [lang] : enabledLocales).map((locale) => [locale, `${baseURL}/${locale}`]),
      ),
    },
    robots: site.seo?.indexingEnabled && (!platformDomainsEnabled() || (await headers()).get('x-novasite-site-slug') === siteSlug) && (!isSinoTile(site, lang) && !(lang==='zh'&&isSinoTile(site,'en')) ||
      (site.status === 'published' && (await headers()).get('x-novasite-site-slug') === siteSlug))
      ? { index: true, follow: true }
      : { index: false, follow: false },
    openGraph: { title, description, type: 'website', url: `${baseURL}/${lang}` },
    icons: favicon ? { icon: favicon } : undefined,
    verification: site.seo?.googleSiteVerification
      ? { google: site.seo.googleSiteVerification }
      : undefined,
  }
}

export default async function SiteLayout({ children, params }: Props) {
  const { lang, site: siteSlug } = await params
  if (!isSiteLocale(lang)) notFound()
  const site = await getSite(siteSlug, lang)
  if (!site) {
    if (await isSiteSuspended(siteSlug)) {
      return (
        <html lang={lang === 'zh' ? 'zh-CN' : lang} data-theme="light">
          <body style={{ margin: 0, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif', background: '#f8fafc', color: '#0f172a', display: 'grid', placeItems: 'center', minHeight: '100dvh', padding: 24 }}>
            <main style={{ maxWidth: 460, width: '100%', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 32, textAlign: 'center', boxShadow: '0 8px 30px rgba(15, 23, 42, 0.06)' }}>
              <h1 style={{ fontSize: 20, margin: '0 0 12px' }}>网站服务已暂停 · Service Suspended</h1>
              <p style={{ fontSize: 14, color: '#475569', lineHeight: 1.7, margin: 0 }}>
                该站点当前已暂停公开访问。如果您是站点管理员，请登录管理后台核对服务期限并联系客服续费恢复。
              </p>
            </main>
          </body>
        </html>
      )
    }
    notFound()
  }
  const enabledLocales = [...(site.enabledLocales?.length ? site.enabledLocales : locales)]
  if (!enabledLocales.includes(lang)) notFound()
  const ga4 = ga4TrackingTarget(site, (await headers()).get('host'))
  // Only public tracking configuration reaches the browser; the report property and key stay server-side.
  const tracking = ga4 ? { slug: ga4.slug, measurementId: ga4.measurementId, origin: ga4.origin, mode: ga4.mode, pathPrefix: ga4.pathPrefix, realtimeEventName: ga4RealtimeEvent(ga4) } : null
  if (lang === 'zh' && isSinoTile(site,'en')) {
    const {ZhFrame}=await import('@/platform/antique-tile/Zh')
    return <html lang="zh-CN" data-theme="light"><body>
    {tracking && <Ga4Collector target={tracking} locale={lang}/>}
    <ZhFrame clean={(await headers()).get('x-novasite-site-slug')===siteSlug} english={enabledLocales.includes('en')}>{children}</ZhFrame>
    </body></html>
  }
  const newTemplate = selectedNewTemplate(site)
  if (newTemplate && !isSinoTile(site, lang))
    return (
      <html
        className={GeistSans.variable}
        data-theme="light"
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        lang={lang}
        suppressHydrationWarning
      >
        <body>
          {tracking && <Ga4Collector target={tracking} locale={lang} />}
          <TemplateShell
            site={site}
            locale={lang}
            template={newTemplate}
            base={`/s/${siteSlug}/${lang}`}
          >
            {children}
          </TemplateShell>
          <CookieConsent locale={lang} />
        </body>
      </html>
    )
  const primary = site.branding.primaryColor || '#0B3B60'
  const accent = site.branding.accentColor || '#F97316'
  const t = copy[lang]
  const logo = typeof site.branding.logo === 'object' ? site.branding.logo : null
  const selectedTemplate =
    site.selectedTemplate && typeof site.selectedTemplate === 'object'
      ? site.selectedTemplate
      : null
  const templateKey = selectedTemplate?.key || 'power-engineering-v1'
  const templateClass =
    templateKey === 'atelier-industry-v1'
      ? 'site-shell--atelier'
      : templateKey === 'executive-industrial-pro-v1' || isSinoTile(site, lang)
        ? 'site-shell--executive'
        : templateKey === 'precision-light-v1'
          ? 'site-shell--technical'
          : 'site-shell--industrial'
  const payload = await getPayload({ config: configPromise })
  const navigationDocument = await payload.find({
    collection: 'site-navigation',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: { and: [{ tenant: { equals: site.id } }, { localeCode: { equals: lang } }] },
  })
  const storedNavigation = navigationDocument.docs[0]?.items?.length
    ? sortedNavigation(navigationDocument.docs[0].items)
    : [
        { label: t.products, href: '/products' },
        { label: t.news, href: '/news' },
        { label: t.cases, href: '/cases' },
        { label: t.blog, href: '/blog' },
        { label: t.about, href: '/about' },
        { label: t.contact, href: '/contact' },
      ]
  const faqLabel =
    lang === 'zh'
      ? '常见问题'
      : lang === 'ru'
        ? 'Частые вопросы'
        : lang === 'id'
          ? 'Pertanyaan umum'
          : lang === 'ar'
            ? 'الأسئلة الشائعة'
            : lang === 'es'
              ? 'Preguntas frecuentes'
              : lang === 'de'
                ? 'Häufige Fragen'
                : 'FAQ'
  const menuLabel =
    lang === 'zh'
      ? '菜单'
      : lang === 'ru'
        ? 'Меню'
        : lang === 'ar'
          ? 'القائمة'
          : lang === 'es'
            ? 'Menú'
            : lang === 'de'
              ? 'Menü'
              : 'Menu'
  // Old workspaces used `/faq`; normalize it on output so it stays a single working FAQ entry.
  const sinotile = isSinoTile(site, lang)
  const cleanSinoTileLinks = sinotile && (await headers()).get('x-novasite-site-slug') === siteSlug
  const sinoTileNavigation = sinotile ? [
    { href: '/', label: 'Home' }, { href: '/products', label: 'Products' },
    { href: '/materials', label: 'Materials' }, { href: '/solutions', label: 'Solutions' },
    { href: '/specs', label: 'Specs & SKUs' }, { href: '/guides', label: 'Guides' }, { href: '/about', label: 'About' },
    { href: '/contact', label: 'Contact' },
  ] : storedNavigation
  const navigation = [...sinoTileNavigation, { href: '/faqs', label: faqLabel }].reduce<
    typeof storedNavigation
  >((items, item) => {
    const href = item.href === '/faq' ? '/faqs' : item.href
    return href && items.some((existing) => existing.href === href) ? items : [...items, { ...item, href }]
  }, [])
  const footer = navigationDocument.docs[0]
  const isExecutive = sinotile || templateKey === 'executive-industrial-pro-v1'
  const inquiryRequiredFields =
    (site.fixedPages?.homepage as { inquiryRequiredFields?: Record<string, boolean> } | undefined)
      ?.inquiryRequiredFields || {}
  const defaultExecutiveNavigation = [
    { href: '/', label: lang === 'zh' ? '主页' : 'Home' },
    { href: '/products', label: lang === 'zh' ? '产品' : 'Products' },
    { href: '/news', label: lang === 'zh' ? '新闻' : 'News' },
    { href: '/cases', label: lang === 'zh' ? '案例' : 'Cases' },
    { href: '/about', label: lang === 'zh' ? '关于我们' : 'About us' },
    { href: '/faqs', label: faqLabel },
    { href: '/contact', label: lang === 'zh' ? '联系我们' : 'Contact' },
  ]
  const canonicalNavigation = isExecutive ? (sinotile || storedNavigation.length ? navigation : defaultExecutiveNavigation)
    .map((item, index) => ({ ...item, key: ({ '/products': 'products', '/materials': 'materials', '/solutions': 'solutions', '/specs': 'specs', '/news': 'news', '/cases': 'cases', '/faqs': 'faq', '/': 'home' } as Record<string, string>)[item.href] || `custom-${index}` })) : []
  let executiveGroups: ExecutiveNavigationGroup[] = []
  if (isExecutive) {
    const [productCategoryResult, newsCategoryResult, caseResult] = await Promise.all([
      payload.find({
        collection: 'product-categories',
        depth: 0,
        limit: 80,
        locale: lang,
        overrideAccess: true,
        sort: 'sortOrder',
        where: { tenant: { equals: site.id } },
      }),
      payload.find({
        collection: 'news-categories',
        depth: 0,
        limit: 80,
        locale: lang,
        overrideAccess: true,
        sort: 'sortOrder',
        where: { tenant: { equals: site.id } },
      }),
      payload.find({
        collection: 'cases',
        depth: 0,
        limit: 100,
        locale: lang,
        overrideAccess: true,
        where: { and: [{ tenant: { equals: site.id } }, { _status: { equals: 'published' } }] },
      }),
    ])
    const productChildren = productCategoryResult.docs
      .filter((item) => item.slug && item.name)
      .map((item) => ({
        href: `/products?category=${encodeURIComponent(item.slug)}`,
        label: item.name,
      }))
    const newsChildren = newsCategoryResult.docs
      .filter((item) => item.slug && item.name)
      .map((item) => ({
        href: `/news?category=${encodeURIComponent(item.slug)}`,
        label: item.name,
      }))
    const caseLabels = [
      ...new Set(
        caseResult.docs
          .map((item) => item.industry?.trim())
          .filter((value): value is string => Boolean(value)),
      ),
    ].sort()
    executiveGroups = [
      {
        key: 'products',
        label: canonicalNavigation.find((item) => item.key === 'products')?.label || defaultExecutiveNavigation[1].label,
        href: '/products',
        children: productChildren,
      },
      { key: 'news', label: canonicalNavigation.find((item) => item.key === 'news')?.label || defaultExecutiveNavigation[2].label, href: '/news', children: newsChildren },
      {
        key: 'cases',
        label: canonicalNavigation.find((item) => item.key === 'cases')?.label || defaultExecutiveNavigation[3].label,
        href: '/cases',
        children: caseLabels.map((label) => ({
          href: `/cases?industry=${encodeURIComponent(label)}`,
          label,
        })),
      },
    ]
    for (const item of canonicalNavigation) {
      if (!item.href || !('children' in item) || !Array.isArray(item.children) || executiveGroups.some((group) => group.key === item.key)) continue
      const childLinks = item.children.flatMap((child: { href?: string | null; label: string }) =>
        child.href ? [{ href: child.href, label: child.label }] : [],
      )
      if (childLinks.length) executiveGroups.push({
        key: item.key,
        label: item.label,
        href: item.href,
        children: [{ href: item.href, label: lang === 'zh' ? '查看全部' : 'View all' }, ...childLinks],
      })
    }
  }
  if (sinotile) {
    const revisions=await readEdits(site.id)
    const menuDimensions: Dimension[] = ['products', 'materials', 'solutions', 'specs']
    executiveGroups = menuDimensions.map((dimension) => ({
      key: dimension,
      label: canonicalNavigation.find((item) => item.key === dimension)?.label || dimension,
      href: `/${dimension}`,
      children: matrixByDimension(dimension).map(p=>editedMatrix(p,revisions)).map((page) => ({
        href: `/${dimension}/${page.slug}`, label: page.title, summary: page.summary,
      })),
    }))
  }
  const homepageFooter = site.fixedPages?.footer
  const executiveFooter = homepageFooter as
    | (typeof homepageFooter & {
        backgroundImage?: { url?: string | null } | number | null
        backgroundOverlay?: number | null
      })
    | undefined
  const footerBackground =
    typeof executiveFooter?.backgroundImage === 'object'
      ? executiveFooter.backgroundImage?.url || ''
      : ''
  const footerOverlay = Math.max(
    0,
    Math.min(0.85, Number(executiveFooter?.backgroundOverlay ?? 0.65)),
  )
  const socialLinks = (homepageFooter?.socialLinks || {}) as Record<string, string>
  const activeSocialLinks = Object.entries(socialLinks).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string' && Boolean(entry[1]),
  )
  const toSiteHref = (href: string) => siteHref(siteSlug, lang, href === '/' ? '' : href, cleanSinoTileLinks)

  const organization = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: site.branding.companyName,
    url: `${getBaseURL(site, siteSlug)}/${lang}`,
    email: site.contact?.email,
    sameAs: site.contact?.linkedin ? [site.contact.linkedin] : [],
  }

  return (
    <html
      className={GeistSans.variable}
      data-theme="light"
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      lang={lang}
      suppressHydrationWarning
    >
      <body>
        <div
          className={`site-shell ${templateClass}${sinotile ? ' sts-supply' : ''}`}
          data-template={templateKey}
          style={{ '--site-primary': primary, '--site-accent': accent } as React.CSSProperties}
        >
          {isExecutive ? (
            <ExecutiveTenantHeader
              brandSlot={sinotile ? <SupplyBrand href={siteHref(siteSlug, lang, '', cleanSinoTileLinks)} /> : undefined}
              actionSlot={sinotile ? <QuoteButton compact subject="Traditional Chinese architectural materials" label="Request a quote" /> : undefined}
              companyName={site.branding.companyName}
              headerText={site.branding.headerText || ''}
              enabledLocales={sinotile ? enabledLocales.filter(l=>l==='zh'||l==='en') : enabledLocales}
              groups={executiveGroups}
              locale={lang}
              logo={logo?.url || undefined}
              navigation={canonicalNavigation}
              siteSlug={siteSlug}
              variant={sinotile ? 'sinotile' : undefined}
              cleanSitePaths={cleanSinoTileLinks}
            />
          ) : (
            <header className="site-header">
              <div className="site-wrap site-header__inner">
                <CustomerBrand className="site-logo" href={siteHref(siteSlug, lang)} companyName={site.branding.companyName} headerText={site.branding.headerText} logo={logo?.url} />
                <nav className="site-nav" aria-label="Primary navigation">
                  {navigation.map((item) =>
                    item.children?.length ? (
                      <details className="site-nav-menu" key={item.id || item.href}>
                        <summary>{item.label}</summary>
                        <div className="site-nav-menu__panel">
                          <Link href={toSiteHref(item.href)}>{item.label}</Link>
                          {item.children.map((child) => (
                            <Link href={toSiteHref(child.href)} key={child.id || child.href}>
                              {child.label}
                            </Link>
                          ))}
                        </div>
                      </details>
                    ) : (
                      <Link href={toSiteHref(item.href)} key={item.id || item.href}>
                        {item.label}
                      </Link>
                    ),
                  )}
                  <div className="site-languages">
                    {enabledLocales.map((locale) => (
                      <Link href={siteHref(siteSlug, locale)} key={locale}>
                        {locale}
                      </Link>
                    ))}
                  </div>
                  <Link className="site-quote" href={siteHref(siteSlug, lang, '/contact')}>
                    {t.quote}
                  </Link>
                </nav>
                <details className="site-mobile-menu">
                  <summary aria-label={menuLabel}>{menuLabel}</summary>
                  <div>
                    {navigation.map((item) => (
                      <Link href={toSiteHref(item.href)} key={`mobile-${item.id || item.href}`}>
                        {item.label}
                      </Link>
                    ))}
                    {enabledLocales.map((locale) => (
                      <Link href={siteHref(siteSlug, locale)} key={`mobile-${locale}`}>
                        {locale.toUpperCase()}
                      </Link>
                    ))}
                    <Link className="site-quote" href={siteHref(siteSlug, lang, '/contact')}>
                      {t.quote}
                    </Link>
                  </div>
                </details>
              </div>
            </header>
          )}
          {isExecutive ? (
            <ExecutiveTenantQuoteDialog
              locale={lang}
              requiredFields={inquiryRequiredFields}
              site={siteSlug}
            />
          ) : null}
          {children}
          {sinotile ? <SupplyFooter edits={await readEdits(site.id)} slug={siteSlug} clean={cleanSinoTileLinks}/> : isExecutive ? (
            <footer className="ed-footer">
              <div
                className="ed-footer__background"
                style={
                  footerBackground ? { backgroundImage: `url(${footerBackground})` } : undefined
                }
              />
              <div
                className="ed-footer__shade"
                style={{ background: `rgba(14, 21, 20, ${footerOverlay})` }}
              />
              <div className="ed-container ed-footer__content">
                <div className="ed-footer__brand">
                  <a
                    aria-label={site.branding?.companyName || site.name || ''}
                    className="ed-brand"
                    href={siteHref(siteSlug, lang, '', cleanSinoTileLinks)}
                  >
                    {logo?.url ? (
                      <Image
                        alt=""
                        className="ed-brand__logo"
                        height={54}
                        src={logo.url}
                        unoptimized
                        width={170}
                      />
                    ) : (
                      <span aria-hidden="true" className="ed-brand__mark">
                        {(site.branding?.companyName || site.name || 'N').slice(0, 1)}
                      </span>
                    )}
                    <span className="ed-brand__wordmark">
                      <strong>{site.branding?.companyName || site.name || ''}</strong>
                    </span>
                  </a>
                  {homepageFooter?.intro || site.branding.tagline ? (
                    <p>{homepageFooter?.intro || site.branding.tagline}</p>
                  ) : null}
                  {site.contact?.email ? (
                    <a className="ed-footer__email" href={`mailto:${site.contact.email}`}>
                      {site.contact.email}
                    </a>
                  ) : null}
                </div>
                <div className="ed-footer__links">
                  <strong>{lang === 'zh' ? '快速导航' : 'Quick navigation'}</strong>
                  {canonicalNavigation.map((item) => (
                    <Link href={toSiteHref(item.href)} key={`footer-${item.key}`}>
                      {item.label}
                    </Link>
                  ))}
                </div>
                {executiveGroups
                  .filter((group) => group.key === 'products')
                  .map((group) => (
                    <div className="ed-footer__links" key="footer-products">
                      <strong>{group.label}</strong>
                      {group.children.slice(0, 8).map((item) => (
                        <Link href={toSiteHref(item.href)} key={item.href}>
                          {item.label}
                        </Link>
                      ))}
                    </div>
                  ))}
                <div className="ed-footer__contact">
                  <strong>{lang === 'zh' ? '联系方式' : 'Contact'}</strong>
                  {site.contact?.phone ? <p>{site.contact.phone}</p> : null}
                  {site.contact?.whatsapp ? <p>WhatsApp: {site.contact.whatsapp}</p> : null}
                  {site.contact?.address ? <p>{site.contact.address}</p> : null}
                  {activeSocialLinks.map(([platform, href]) => (
                    <a href={href} key={platform} rel="noopener noreferrer" target="_blank">
                      {platform}
                    </a>
                  ))}
                  <ContactQRCodes
                    items={([
                      ['WhatsApp', site.contact?.whatsappQRCode],
                      ['WeChat', site.contact?.wechatInternationalQRCode],
                      [lang === 'zh' ? '微信' : 'WeChat', site.contact?.wechatQRCode],
                    ] as const).flatMap(([label, image]) =>
                      typeof image === 'object' && image?.url
                        ? [{ label, src: image.url }]
                        : [],
                    )}
                    locale={lang}
                  />
                </div>

              </div>
              <div className="ed-container ed-footer__bottom">
                <span>
                  © {new Date().getFullYear()} {site.branding.companyName}
                </span>
                {site.contact?.address ? <span>{site.contact.address}</span> : null}
              </div>
            </footer>
          ) : (
            <footer className="site-footer">
              <div className="site-wrap site-footer__grid">
                <div>
                  <strong>{site.branding.companyName}</strong>
                  {homepageFooter?.intro || footer?.footerIntro || site.contact?.address ? (
                    <p>{homepageFooter?.intro || footer?.footerIntro || site.contact?.address}</p>
                  ) : null}
                </div>
                <div>
                  <strong>{lang === 'zh' ? '快速导航' : 'Quick links'}</strong>
                  {footer?.quickLinks?.map((link) => (
                    <Link href={toSiteHref(link.href)} key={link.id || link.href}>
                      {link.label}
                    </Link>
                  ))}
                </div>
                <div>
                  <strong>{lang === 'zh' ? '联系方式' : 'Contact'}</strong>
                  {site.contact?.email ? <span>{site.contact.email}</span> : null}
                  {site.contact?.phone ? <span>{site.contact.phone}</span> : null}
                  {site.contact?.whatsapp ? <span>{site.contact.whatsapp}</span> : null}
                  {activeSocialLinks.map(([platform, href]) => (
                    <a href={href} key={platform} rel="noopener noreferrer" target="_blank">
                      {platform}
                    </a>
                  ))}
                </div>
              </div>
              <div className="site-wrap site-footer__copyright">
                © {new Date().getFullYear()} {site.branding.companyName}
              </div>
            </footer>
          )}
          {isSinoTile(site, lang) ? <FloatingChat /> : null}
        </div>
        {tracking && <Ga4Collector target={tracking} locale={lang} />}
        <CookieConsent locale={lang} />
        <script
          dangerouslySetInnerHTML={{ __html: jsonLD(organization) }}
          type="application/ld+json"
        />
      </body>
    </html>
  )
}
