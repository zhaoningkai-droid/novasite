'use client'
/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  Globe2,
  Mail,
  MapPin,
  Menu,
  Phone,
  X,
} from 'lucide-react'
import type { Banner } from '@/platform/new-templates/Carousel'
import type { IndustryCard, IndustryContact, IndustryLink } from '@/platform/industry-templates/model'
import { templateLocaleHref } from '@/platform/new-templates/links'
import type { SiteLocale } from '@/platform/site-locales'

const LOCALE_LABELS: Record<string, string> = {
  zh: '简体中文 (ZH)',
  en: 'English (EN)',
  ru: 'Русский (RU)',
  id: 'Bahasa Indonesia (ID)',
  es: 'Español (ES)',
  ar: 'العربية (AR)',
  de: 'Deutsch (DE)',
}

export function TrinaTenantHeader({
  company,
  headerText,
  logo,
  base,
  locale,
  languages,
  links,
  quoteLabel,
  isHome,
}: {
  company: string
  headerText?: string
  logo?: string
  base: string
  locale: SiteLocale
  languages: SiteLocale[]
  links: IndustryLink[]
  quoteLabel: string
  isHome: boolean
}) {
  const [nav, setNav] = useState<number | null>(null)
  const [mobile, setMobile] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const pathname = usePathname() || ''
  const modal = useRef<HTMLDialogElement>(null)
  const header = useRef<HTMLElement>(null)

  useEffect(() => {
    if (langOpen && !modal.current?.open) modal.current?.showModal()
    if (!langOpen && modal.current?.open) modal.current.close()
  }, [langOpen])

  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!header.current?.contains(event.target as Node)) {
        setNav(null)
        setMobile(false)
      }
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNav(null)
        setMobile(false)
        setLangOpen(false)
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [])

  useEffect(() => {
    const element = header.current
    if (!element) return
    let lastY = Math.max(0, window.scrollY)
    let idle: ReturnType<typeof setTimeout>
    element.dataset.scrolled = String(!isHome || lastY > 12)
    function update() {
      if (!element) return
      const y = Math.max(0, window.scrollY)
      element.dataset.scrolled = String(!isHome || y > 12)
      if (Math.abs(y - lastY) < 2 && y > 12) return
      element.dataset.scrollHidden = String(y > 60 && y > lastY)
      lastY = y
      clearTimeout(idle)
      idle = setTimeout(() => {
        element.dataset.scrollHidden = 'false'
      }, 260)
    }
    window.addEventListener('scroll', update, { passive: true })
    return () => {
      window.removeEventListener('scroll', update)
      clearTimeout(idle)
    }
  }, [isHome])

  return (
    <header
      className="masthead trina-tenant-masthead"
      ref={header}
      data-scrolled={String(!isHome)}
      data-menu-active={mobile || nav !== null || langOpen}
    >
      <div className="masthead-inner site-container">
        <button
          className="icon-button mobile-menu-button"
          aria-expanded={mobile}
          aria-label="Menu"
          type="button"
          onClick={() => {
            setMobile(!mobile)
            setNav(null)
          }}
        >
          {mobile ? <X size={23} /> : <Menu size={23} />}
        </button>

        <Link className="brand trina-tenant-brand" href={base}>
          {logo ? (
            <img className="trina-tenant-logo" src={logo} alt={company} />
          ) : (
            <span className="trina-tenant-mark">{company.slice(0, 1)}</span>
          )}
          <strong className="trina-tenant-name">{headerText || company}</strong>
        </Link>

        <nav
          aria-label="Primary navigation"
          className={mobile ? 'primary-nav open' : 'primary-nav'}
        >
          {links.map((item, i) => {
            const hasChildren = Boolean(item.children?.length)
            const itemPath = item.href.split('?')[0].replace(/\/$/, '')
            const currentPath = pathname.replace(/\/$/, '')
            const basePath = base.replace(/\/$/, '')
            const isActive =
              itemPath === basePath
                ? currentPath === basePath
                : currentPath === itemPath || currentPath.startsWith(`${itemPath}/`)
            return (
              <div
                key={item.href + i}
                className={isActive ? 'nav-section is-active' : 'nav-section'}
                onMouseEnter={() => {
                  if (hasChildren && window.matchMedia('(min-width: 950px)').matches) setNav(i)
                }}
                onMouseLeave={() => {
                  if (hasChildren && window.matchMedia('(min-width: 950px)').matches) setNav(null)
                }}
              >
                <div className="nav-link-row">
                  <Link
                    href={item.href}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => setMobile(false)}
                  >
                    {item.label}
                  </Link>
                  {hasChildren && (
                    <button
                      type="button"
                      aria-label={`Open ${item.label} menu`}
                      aria-expanded={nav === i}
                      onClick={() => setNav(nav === i ? null : i)}
                    >
                      <ChevronDown size={15} />
                    </button>
                  )}
                </div>
                {hasChildren && nav === i && (
                  <div className="nav-menu">
                    <Link href={item.href} onClick={() => setMobile(false)}>
                      {locale === 'zh' ? `全部${item.label}` : `All ${item.label}`}
                    </Link>
                    {item.children?.map((child, childIdx) => (
                      <Link
                        key={`${child.href}-${child.label}-${childIdx}`}
                        href={child.href}
                        onClick={() => {
                          setNav(null)
                          setMobile(false)
                        }}
                      >
                        {child.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </nav>

        <div className="header-tools">
          {languages.length > 1 && (
            <button
              className="icon-button trina-lang-trigger"
              type="button"
              aria-label="Select language"
              onClick={() => setLangOpen(true)}
            >
              <Globe2 size={19} />
              <span>{locale.toUpperCase()}</span>
            </button>
          )}
          <Link className="action trina-header-cta" href={`${base}/contact`}>
            {quoteLabel}
          </Link>
        </div>
      </div>

      <dialog
        ref={modal}
        className="site-dialog"
        onClose={() => setLangOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setLangOpen(false)
        }}
      >
        {langOpen && (
          <div className="dialog-content">
            <div className="section-heading">
              <h2>{locale === 'zh' ? '选择语言 / Language' : 'Select Language'}</h2>
              <button
                className="icon-button"
                aria-label="Close dialog"
                type="button"
                onClick={() => setLangOpen(false)}
              >
                <X />
              </button>
            </div>
            <ul className="region-list">
              {languages.map((code) => (
                <li key={code}>
                  <Link
                    href={templateLocaleHref(base, code)}
                    aria-current={code === locale ? 'page' : undefined}
                    onClick={() => setLangOpen(false)}
                  >
                    {LOCALE_LABELS[code] || code.toUpperCase()}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </dialog>
    </header>
  )
}

export function TrinaTenantHero({
  banners,
  company,
  base,
  moreLabel,
}: {
  banners: Banner[]
  company: string
  base: string
  moreLabel: string
}) {
  const [index, setIndex] = useState(0)
  const slides = banners.length
    ? banners
    : [{ title: company, description: '', desktopImage: '/sites/trinasolar/4fac32cbf1-press-releases_banner.jpg' }]
  const current = slides[index] || slides[0]

  useEffect(() => {
    if (slides.length < 2) return
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % slides.length)
    }, 6500)
    return () => clearInterval(timer)
  }, [slides.length])

  const image = current.desktopImage || current.mobileImage || '/sites/trinasolar/4fac32cbf1-press-releases_banner.jpg'

  return (
    <section className="home-hero trina-tenant-hero" aria-label={company}>
      <div className="home-hero-media trina-tenant-hero-media">
        <picture>
          {current.mobileImage && (
            <source media="(max-width: 739px)" srcSet={current.mobileImage} />
          )}
          <img src={image} alt={current.title || company} />
        </picture>
      </div>
      <div className="home-wrap home-hero-copy trina-tenant-hero-copy">
        <h1>{current.title || company}</h1>
        {current.description && <p className="trina-tenant-hero-desc">{current.description}</p>}
        <div className="trina-tenant-hero-actions">
          <Link className="action trina-hero-btn-primary" href={current.href || `${base}/products`}>
            {moreLabel} <ArrowRight size={17} />
          </Link>
        </div>
      </div>
      {slides.length > 1 && (
        <div className="trina-hero-controls home-wrap" aria-label="Slide controls">
          <button
            type="button"
            aria-label="Previous slide"
            onClick={() => setIndex((i) => (i - 1 + slides.length) % slides.length)}
          >
            <ArrowLeft size={18} />
          </button>
          <div className="trina-hero-dots">
            {slides.map((slide, i) => (
              <button
                key={i}
                type="button"
                aria-current={i === index}
                aria-label={`Slide ${i + 1}: ${slide.title || ''}`}
                onClick={() => setIndex(i)}
              >
                {String(i + 1).padStart(2, '0')}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label="Next slide"
            onClick={() => setIndex((i) => (i + 1) % slides.length)}
          >
            <ArrowRight size={18} />
          </button>
        </div>
      )}
    </section>
  )
}

export function TrinaTenantCaseCarousel({
  items,
  detailLabel,
}: {
  items: IndustryCard[]
  detailLabel: string
}) {
  const [index, setIndex] = useState(0)
  if (!items.length) return null
  const current = items[index] ?? items[0]
  const move = (dir: number) => setIndex((i) => (i + dir + items.length) % items.length)

  return (
    <div className="carousel" role="region" aria-roledescription="carousel">
      <div key={current.id} className={`slide ${current.image ? '' : 'slide-copy-only'}`}>
        {current.image && (
          <div className="slide-media">
            <img src={current.image} alt={current.title} loading="lazy" />
          </div>
        )}
        <div className="slide-copy">
          <h3>{current.title}</h3>
          {current.summary && <p>{current.summary}</p>}
          <Link className="action" href={current.href}>
            {detailLabel} <ArrowRight size={17} />
          </Link>
        </div>
      </div>
      {items.length > 1 && (
        <div className="carousel-controls">
          <button
            className="icon-button"
            type="button"
            onClick={() => move(-1)}
            aria-label="Previous slide"
          >
            <ArrowLeft size={20} />
          </button>
          <div className="carousel-dots">
            {items.map((item, i) => (
              <button
                key={item.id}
                type="button"
                className={i === index ? 'current' : ''}
                aria-current={i === index}
                aria-label={`Show slide ${i + 1}: ${item.title}`}
                title={item.title}
                onClick={() => setIndex(i)}
              />
            ))}
          </div>
          <button
            className="icon-button"
            type="button"
            onClick={() => move(1)}
            aria-label="Next slide"
          >
            <ArrowRight size={20} />
          </button>
        </div>
      )}
    </div>
  )
}

export function TrinaTenantNewsSpotlight({
  items,
  moreHref,
  moreLabel,
}: {
  items: IndustryCard[]
  moreHref: string
  moreLabel: string
}) {
  const [selected, setSelected] = useState(0)
  const current = items[selected] ?? items[0]
  if (!current) return null

  return (
    <div className="news-spotlight">
      <Link className="news-image" href={current.href}>
        {current.image ? (
          <img src={current.image} alt={current.title} loading="lazy" />
        ) : (
          <div className="trina-placeholder-media" />
        )}
      </Link>
      <div className="home-news-list">
        {items.map((entry, i) => (
          <article
            key={entry.id}
            className={i === selected ? 'active' : ''}
            onMouseEnter={() => setSelected(i)}
          >
            <h3>
              <Link href={entry.href} onFocus={() => setSelected(i)}>
                {entry.title}
              </Link>
            </h3>
            {entry.summary && <p className="excerpt">{entry.summary}</p>}
            {entry.date && (
              <button
                type="button"
                className="home-news-date"
                aria-pressed={i === selected}
                onClick={() => setSelected(i)}
              >
                {entry.date.slice(0, 10)}
              </button>
            )}
          </article>
        ))}
        <Link className="action" href={moreHref}>
          {moreLabel} <ArrowRight size={17} />
        </Link>
      </div>
    </div>
  )
}

export function TrinaTenantFooter({
  company,
  logo,
  tagline,
  base,
  locale,
  links,
  quickLinks,
  contact,
  social,
}: {
  company: string
  logo?: string
  tagline?: string | null
  base: string
  locale: SiteLocale
  links: IndustryLink[]
  quickLinks: IndustryLink[]
  contact?: IndustryContact
  social: [string, string][]
}) {
  const validSocial = social.filter(([, url]) => !/example\.com/i.test(url))
  return (
    <footer className="site-footer home-footer trina-tenant-footer">
      <div className="site-container">
        <div className="footer-top">
          <div className="footer-call">
            <Link className="brand trina-tenant-brand" href={base}>
              {logo ? (
                <img className="trina-tenant-logo" src={logo} alt={company} />
              ) : (
                <span className="trina-tenant-mark">{company.slice(0, 1)}</span>
              )}
              <strong className="trina-tenant-name">{company}</strong>
            </Link>
            {tagline && <p>{tagline}</p>}
            {contact?.phone && (
              <>
                <p>{locale === 'zh' ? '客户服务热线' : 'Customer Service Hotline'}</p>
                <a className="hotline" href={`tel:${contact.phone}`}>
                  {contact.phone}
                </a>
              </>
            )}
            {contact?.email && (
              <a className="footer-newsletter" href={`mailto:${contact.email}`}>
                <Mail size={15} /> {contact.email}
              </a>
            )}
          </div>

          <nav className="footer-nav trina-tenant-footer-nav" aria-label="Footer navigation">
            {links
              .filter((item) => Boolean(item.children?.length))
              .slice(0, 3)
              .map((item, idx) => (
                <div key={`${item.href}-${idx}`}>
                  <h2>
                    <Link href={item.href}>{item.label}</Link>
                  </h2>
                  <ul>
                    {item.children?.slice(0, 6).map((child, childIdx) => (
                      <li key={`${child.href}-${child.label}-${childIdx}`}>
                        <Link href={child.href}>{child.label}</Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            <div>
              <h2>{locale === 'zh' ? '快速导航' : 'Quick Links'}</h2>
              <ul>
                {links
                  .filter((item) => !item.children?.length)
                  .slice(0, 6)
                  .map((item, idx) => (
                    <li key={`${item.href}-quick-${idx}`}>
                      <Link href={item.href}>{item.label}</Link>
                    </li>
                  ))}
              </ul>
            </div>
            <div>
              <h2>{locale === 'zh' ? '联系方式' : 'Contact Us'}</h2>
              <ul>
                {contact?.address && (
                  <li>
                    <span className="trina-footer-address">
                      <MapPin size={14} /> {contact.address}
                    </span>
                  </li>
                )}
                {contact?.phone && (
                  <li>
                    <a className="trina-footer-nowrap" href={`tel:${contact.phone}`}>
                      <Phone size={14} /> {contact.phone}
                    </a>
                  </li>
                )}
                {contact?.email && (
                  <li>
                    <a className="trina-footer-nowrap" href={`mailto:${contact.email}`}>
                      <Mail size={14} /> {contact.email}
                    </a>
                  </li>
                )}
                {quickLinks.map((q, qIdx) => (
                  <li key={`${q.href}-${q.label}-${qIdx}`}>
                    <Link href={q.href}>{q.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          </nav>
        </div>

        {validSocial.length > 0 && (
          <div className="footer-connect">
            <nav className="footer-legal" aria-label="Social links">
              {validSocial.map(([name, url]) => (
                <a
                  key={name}
                  className="trina-social-pill"
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {name.charAt(0).toUpperCase() + name.slice(1)} <ArrowUpRight size={13} />
                </a>
              ))}
            </nav>
          </div>
        )}
      </div>

      <div className="footer-utility">
        <div className="site-container">
          <nav aria-label="Additional links">
            <Link href={`${base}/about`}>{locale === 'zh' ? '关于我们' : 'About Us'}</Link>
            <Link href={`${base}/products`}>{locale === 'zh' ? '产品中心' : 'Products'}</Link>
            <Link href={`${base}/contact`}>{locale === 'zh' ? '联系我们' : 'Contact'}</Link>
            <a href="#top" className="back-top">
              {locale === 'zh' ? '返回顶部' : 'Back to top'} <ArrowUp size={14} aria-hidden />
            </a>
          </nav>
          <p className="footer-note">
            &copy; {new Date().getFullYear()} {company} &ndash; All Rights Reserved
          </p>
        </div>
      </div>
    </footer>
  )
}
