import { translator, localize } from './translate'
import { ZhInquiry, ZhRFQ } from './ZhInquiry'
import { editedGuide, mergeText, readEdits } from '@/platform/antique-tile/edits'
import { PageSchema } from './PageSchema'
import Link from 'next/link'
import { headers } from 'next/headers'
import type { Tenant } from '@/payload-types'
import { getBaseURL, jsonLD, siteHref } from '@/platform/site'
import { RFQForm, QuoteButton } from './RFQForm'
import { guides, type Guide } from './guides'
import { guideTables } from './guide-tables'
import { fieldNotes } from './guide-field-notes'
import { workedExamples } from './guide-worked-examples'
import { buyerDecisions } from './guide-buyer-decisions'
import './antique-tile.css'

import { cover } from './guide-cover'
export async function GuideIndex({ site, zh = false }: { site: Tenant; zh?: boolean }) {
  const tr = translator(zh)
  const clean = (await headers()).get('x-novasite-site-slug') === site.slug
  const edits = await readEdits(site.id)
  const entries = guides.map((g) => localize(editedGuide(g, edits), zh))
  return (
    <main className="sts su-guides">
      <PageSchema
        zh={zh}
        site={site}
        path="/guides"
        name={tr('Engineering Guides')}
        entries={entries}
      />
      <section className="sts-index__intro">
        <span className="sts-kicker">{tr('SOURCING · QC · EXPORT')}</span>
        <h1>{tr('Engineering Guides')}</h1>
        <p>
          {' '}
          {tr(
            'Practical references for specifying, inspecting and importing traditional Chinese architectural materials.',
          )}{' '}
        </p>
      </section>
      <section className="sts-section">
        <div className="sts-card-grid">
          {entries.map((guide) => (
            <Link
              className="sts-card"
              href={siteHref(site.slug, zh ? 'zh' : 'en', `/guides/${guide.slug}`, clean)}
              key={guide.slug}
            >
              <img
                src={
                  edits.get(guide.slug)?.image ||
                  `/sites/sinotile/products/${cover[guide.slug]}.webp`
                }
                alt={edits.get(guide.slug)?.patch['media.imageAlt'] || guide.title}
                loading="lazy"
                width="640"
                height="360"
              />
              <span>{tr('ENGINEERING GUIDE')}</span>
              <strong>{guide.title}</strong>
              <small>{guide.description}</small>
              <em>{tr('Read guide ↗')}</em>
            </Link>
          ))}
        </div>
      </section>
    </main>
  )
}

export async function GuideDetail({
  site,
  zh = false,
  guide,
}: {
  site: Tenant
  zh?: boolean
  guide: Guide
}) {
  const tr = translator(zh)
  const clean = (await headers()).get('x-novasite-site-slug') === site.slug
  guide = localize(guide, zh)
  const saved = (await readEdits(site.id)).get(guide.slug)
  const diagram = guide.slug.includes('container')
    ? 'crate-layout'
    : guide.slug.includes('ridge')
      ? 'ridge-section'
      : guide.slug.includes('barrel')
        ? 'pan-overlap'
        : null
  const table = localize(mergeText(guideTables[guide.slug], saved?.patch, 'table'), zh)
  const notes = localize(mergeText(fieldNotes[guide.slug], saved?.patch, 'notes'), zh)
  const example = localize(mergeText(workedExamples[guide.slug], saved?.patch, 'example'), zh)
  const decisions = localize(mergeText(buyerDecisions[guide.slug], saved?.patch, 'decisions'), zh)
  const base = `${getBaseURL(site, site.slug)}/${zh ? 'zh' : 'en'}`
  const canonical = `${base}/guides/${guide.slug}`
  const schemas = [
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: guide.title,
      image:
        getBaseURL(site, site.slug) +
        (saved?.image || `/sites/sinotile/products/${cover[guide.slug]}.webp`),
      description: guide.description,
      datePublished: '2026-12-11',
      dateModified: saved?.modified.toISOString() || '2026-12-12',
      mainEntityOfPage: canonical,
      author: { '@type': 'Organization', name: 'SinoTile Sourcing', url: base },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: tr('Home'), item: base },
        {
          '@type': 'ListItem',
          position: 2,
          name: tr('Engineering Guides'),
          item: `${base}/guides`,
        },
        { '@type': 'ListItem', position: 3, name: guide.title, item: canonical },
      ],
    },
  ]
  return (
    <main className="sts su-reading">
      <nav className="sts-breadcrumb" aria-label={tr('Breadcrumb')}>
        <Link href={siteHref(site.slug, zh ? 'zh' : 'en', '', clean)}>{tr('Home')}</Link>
        <span>/</span>
        <Link href={siteHref(site.slug, zh ? 'zh' : 'en', '/guides', clean)}>{tr('Guides')}</Link>
        <span>/</span>
        <span>{guide.title}</span>
      </nav>
      <section className="sts-index__intro">
        <span className="sts-kicker">{tr('ENGINEERING GUIDE · SOURCING · QC · EXPORT')}</span>
        <h1>{guide.title}</h1>
        {saved?.image && (
          <img
            src={saved.image}
            alt={saved.patch['media.imageAlt'] || guide.title}
            style={{ width: '100%', maxHeight: 420, objectFit: 'contain' }}
            fetchPriority="high"
          />
        )}
        <p>{guide.summary}</p>
      </section>
      <section className="sts-section sts-quick">
        <div className="sts-table-wrap">
          <table>
            <caption>
              {tr('Quick reference ·')} {table.title}
            </caption>
            <thead>
              <tr>
                {table.headers.map((head) => (
                  <th key={head} scope="col">
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row) => (
                <tr key={row[0]}>
                  {row.map((cell, i) =>
                    i === 0 ? (
                      <th scope="row" key={cell}>
                        {cell}
                      </th>
                    ) : (
                      <td key={cell}>{cell}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {zh ? (
          <ZhInquiry label="索取装柜算量表" subject={guide.title} />
        ) : (
          <QuoteButton label="Request a loading worksheet" subject={guide.title} />
        )}
        {diagram && (
          <img
            className="sts-diagram"
            src={`/sites/sinotile/${diagram}.svg`}
            alt={diagram.replaceAll('-', ' ') + ' ' + tr('schematic, not to scale')}
            loading="lazy"
            width="760"
            height="290"
          />
        )}
      </section>
      <div className="su-columns">
        <aside>
          <strong>{tr('In this guide')}</strong>
          {guide.sections.map((item, i) => (
            <a href={'#part-' + i} key={item.heading}>
              {item.heading}
            </a>
          ))}
          <a href="#checklist">{tr('Project checklist')}</a>
        </aside>
        <article className="sts-section sts-guide-article">
          {guide.slug.includes('calculator') && (
            <section>
              <h2>{tr('Convert US roofing squares before ordering')}</h2>
              <p>
                {' '}
                {tr(
                  'One roofing square is 100 square feet (9.290304 m²). Divide the measured sloped area by 9.290304. A 300 m² roof covers 32.29 squares before waste. Apply the approved coverage rate to the unrounded area and round up the final piece count only.',
                )}{' '}
              </p>
            </section>
          )}
          {diagram === 'crate-layout' && (
            <section>
              <h2>{tr('ISPM-15 checks for solid wood packaging')}</h2>
              <p>
                {' '}
                {tr(
                  'Identify regulated solid wood in crates, pallets and loose dunnage. Confirm destination rules with the importer before booking. Ask an authorized provider for compliant treatment and legible IPPC marks. Heat treatment (HT) and approved fumigation such as methyl bromide (MB), where permitted, are distinct options. Fumigation is not automatically required for heat-treated wood.',
                )}{' '}
              </p>
              <p>
                {' '}
                {tr(
                  'Photograph the country code, provider identifier and treatment code before loading. Match each crate to the packing list. Hold unmarked or repaired units for review. A supplier declaration alone does not replace required marks.',
                )}{' '}
              </p>
            </section>
          )}
          {guide.sections.map((section, i) => (
            <section id={'part-' + i} key={section.heading}>
              <h2>{section.heading}</h2>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </section>
          ))}
          {example && (
            <section>
              <h2>{example.title}</h2>
              <p>{example.assumptions}</p>
              <ol>
                {example.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              {example.interpretation.map((item) => (
                <p key={item}>{item}</p>
              ))}
            </section>
          )}
          {decisions && (
            <section>
              <h2>{decisions.heading}</h2>
              {decisions.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </section>
          )}
          {notes && (
            <section>
              <h2>{notes.title}</h2>
              {notes.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </section>
          )}
          {table && (
            <>
              <section id="checklist">
                <h2>{tr('Project checklist')}</h2>
                <ol>
                  {table.checklist.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ol>
              </section>
              <section>
                <h2>{tr('Common mistakes')}</h2>
                <ul>
                  {table.mistakes.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            </>
          )}
          <section>
            <h2>{tr('Related project references')}</h2>
            <ul>
              {[...guide.links, ...(example?.links || [])].map(([href, label]) => (
                <li key={href}>
                  <Link href={siteHref(site.slug, zh ? 'zh' : 'en', href, clean)}>{label} ↗</Link>
                </li>
              ))}
            </ul>
          </section>
        </article>
      </div>
      {zh ? (
        <ZhRFQ site={site.slug} subject={guide.title} />
      ) : (
        <RFQForm site={site.slug} subject={guide.title} />
      )}
      {schemas.map((schema, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLD(schema) }}
        />
      ))}
    </main>
  )
}
