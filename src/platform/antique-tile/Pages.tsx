import { translator, localize, zhMatrix } from './translate'
import { ZhInquiry, ZhRFQ } from './ZhInquiry'
import { SupplyHome } from './SupplyHome'
import { PageSchema } from './PageSchema'
import Link from 'next/link'
import { headers } from 'next/headers'
import type { Tenant } from '@/payload-types'
import { getBaseURL, jsonLD, siteHref } from '@/platform/site'
import {
  referenceCaption,
  BRAND,
  matrixByDimension,
  matrixPages,
  WHATSAPP,
  type Dimension,
  type MatrixPage,
} from './content'
import { RFQForm, QuoteButton } from './RFQForm'
import { MatrixCard, MatrixCardGrid } from './MatrixCards'
import { editedMatrix, editedSEO, readEdits, mergeText } from './edits'
import { pageFAQs } from './faqs'
import { dualUnits, engineeringFor } from './engineering'
import './antique-tile.css'
import './detail.css'
import { ChevronRight, MessageCircle, ShieldCheck } from 'lucide-react'

const isBoundDomain = async (site: string) => (await headers()).get('x-novasite-site-slug') === site
const routeFor =
  (zh: boolean) =>
  (site: string, href: string, clean = false) =>
    siteHref(site, zh ? 'zh' : 'en', href, clean)
const lookup = (href: string) =>
  matrixPages.find((item) => `/${item.dimension}/${item.slug}` === href)

export async function MatrixDetail({
  site,
  zh = false,
  page,
}: {
  site: Tenant
  zh?: boolean
  page: MatrixPage
}) {
  const tr = translator(zh)
  const path = routeFor(zh)
  const label: Record<Dimension, string> = {
    products: tr('Products'),
    materials: tr('Materials & Finishes'),
    solutions: tr('Applications & Solutions'),
    specs: tr('Standard Specifications & SKUs'),
  }

  const siteSlug = site.slug
  const clean = await isBoundDomain(siteSlug)
  const canonical = `${getBaseURL(site, siteSlug)}/${zh ? 'zh' : 'en'}/${page.dimension}/${page.slug}`
  const edits = await readEdits(site.id)
  const patch = edits.get(page.slug)?.patch
  const seo = editedSEO(page, edits)
  const engineering = localize(mergeText(engineeringFor(page), patch, 'engineering'), zh)
  page = editedMatrix(page, edits)
  const faqs = localize(mergeText(pageFAQs(page), patch, 'faq'), zh)
  if (zh) page = zhMatrix(page, edits)

  const schemas: Record<string, unknown>[] = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: tr('Home'),
          item: `${getBaseURL(site, siteSlug)}/${zh ? 'zh' : 'en'}`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: label[page.dimension],
          item: `${getBaseURL(site, siteSlug)}/${zh ? 'zh' : 'en'}/${page.dimension}`,
        },
        { '@type': 'ListItem', position: 3, name: page.title, item: canonical },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.q,
        acceptedAnswer: { '@type': 'Answer', text: faq.a },
      })),
    },
  ]
  if (page.dimension === 'products' || page.dimension === 'specs')
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: zh ? page.title : seo.h1,
      image: getBaseURL(site, siteSlug) + page.image,
      description: page.summary,
      brand: { '@type': 'Brand', name: BRAND },
      url: canonical,
    })
  const h1 = zh ? page.title : seo.h1
  const caption =
    referenceCaption(page.image) &&
    (zh ? '图片仅供选型参考，实际外观以确认样为准。' : referenceCaption(page.image))
  const chat =
    WHATSAPP.split('?')[0] +
    '?text=' +
    encodeURIComponent(
      zh
        ? `您好，我想咨询${h1}。\n${canonical}`
        : `Hello, I would like to request specifications for ${h1}.\n${canonical}`,
    )
  return (
    <main className="sts sts-detail">
      <section className="sts-detail__hero">
        <div className="stp-hero-copy">
          <nav aria-label={tr('Breadcrumb')} className="sts-breadcrumb">
            <Link href={path(siteSlug, '', clean)}>{tr('Home')}</Link>
            <ChevronRight size={13} aria-hidden="true" />
            <Link href={path(siteSlug, `/${page.dimension}`, clean)}>{label[page.dimension]}</Link>
            <ChevronRight size={13} aria-hidden="true" />
            <span aria-current="page">{page.title}</span>
          </nav>
          <span className="stp-tag">
            <ShieldCheck size={16} aria-hidden="true" />
            {(zh ? tr(page.productCategory || '') : page.productCategory) || label[page.dimension]}
          </span>
          <h1>{h1}</h1>
          <p>
            {page.summary} {zh ? page.detail : dualUnits(page.detail)}
            {zh ? '' : '.'}
          </p>
          <div className="sts-actions">
            <a
              className="sts-button stp-chat"
              href={chat}
              rel="noopener noreferrer"
              target="_blank"
            >
              <MessageCircle size={17} aria-hidden="true" /> {tr('Chat on WhatsApp')}{' '}
            </a>
            {zh ? <ZhInquiry subject={page.title} /> : <QuoteButton subject={page.title} />}
          </div>
          <nav className="stp-shortcuts" aria-label={tr('On this page')}>
            <a href="#specifications">{tr('View specifications')}</a>
            <a href="#order-checks">{tr('RFQ checklist')}</a>
            <a href="#questions">{tr('FAQ')}</a>
          </nav>
        </div>
        <figure>
          <img
            fetchPriority="high"
            alt={page.imageAlt}
            height="1000"
            src={page.image}
            width="1600"
          />
          {caption && <figcaption className="sts-note">{caption}</figcaption>}
        </figure>
      </section>
      <section className="stp-band sts-quick stp-split stp-sand" id="specifications">
        <div>
          <span className="sts-kicker">{tr('Selection guide')}</span>
          <h2>{tr('Start with the project requirements')}</h2>
          <p>
            {' '}
            {tr(
              'Check the reference against your drawing. Mark any dimensions that must match existing work.',
            )}{' '}
          </p>
          {page.dimension === 'specs' &&
            (zh ? (
              <ZhInquiry label="索取样品盒" subject={page.title} />
            ) : (
              <QuoteButton label="Request a sample box" subject={page.title} />
            ))}
        </div>
        <div className="stp-table">
          <table>
            <caption>{tr('Engineering quick reference')}</caption>
            <tbody>
              <tr>
                <th scope="row">{tr('Selection basis')}</th>
                <td>{zh ? page.detail : dualUnits(page.detail)}</td>
              </tr>
              <tr>
                <th scope="row">{tr('Inspection')}</th>
                <td>{engineering.checks[0]}</td>
              </tr>
              {!engineering.masonry && (
                <tr>
                  <th scope="row">{tr('US roofing square')}</th>
                  <td>{tr('100 sq ft = 9.290304 m² of sloped roof area, before waste.')}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      <section className="stp-band stp-split">
        <div>
          <span className="sts-kicker">{tr('Technical reference')}</span>
          <h2>{tr('Specifications to verify')}</h2>
          <p>
            {' '}
            {tr(
              'Values shown are sourcing references, not a substitute for an approved drawing or batch test report.',
            )}{' '}
          </p>
        </div>
        <div className="stp-table">
          <table>
            <caption>
              {tr('Reference values for')} {page.title}
            </caption>
            <tbody>
              <tr>
                <th scope="row">{tr('Primary selection criterion')}</th>
                <td>{zh ? page.dimensions : dualUnits(page.dimensions)}</td>
              </tr>
              {engineering.panel ? (
                <tr>
                  <th scope="row">{tr('Exposure review')}</th>
                  <td>
                    {engineering.resin
                      ? tr(
                          'Verify weathering data and permitted movement at the specified temperature range.',
                        )
                      : tr(
                          'Confirm finish, fastener compatibility and coastal exposure requirements.',
                        )}
                  </td>
                </tr>
              ) : (
                <>
                  <tr>
                    <th scope="row">{tr('Water absorption')}</th>
                    <td>{page.absorption}</td>
                  </tr>
                  <tr>
                    <th scope="row">{tr('Freeze-thaw requirement')}</th>
                    <td>{page.freezeThaw}</td>
                  </tr>
                </>
              )}
              <tr>
                <th scope="row">{tr('Reference standard')}</th>
                <td>{page.standard}</td>
              </tr>
              <tr>
                <th scope="row">{tr('International benchmark reference')}</th>
                <td>
                  {engineering.benchmark || (
                    <>
                      {' '}
                      {tr(
                        'For applicable clay roof tiles, ASTM C1167-22 Grade 1 Table 2 references 24-hour cold-water absorption of at most 6% average and 8% individual, alongside applicable saturation-coefficient conditions; the five-hour boiling result is used for that coefficient. A 50-cycle ASTM C67/C67M test as modified by C1167 is an alternative route under specified conditions or may be requested separately. EU 2017/1475 / EN 539-2:2013 classifies frost resistance as Class 1: at least 150 cycles; Class 2: 90–149; Class 3: 30–89. Confirm the applicable standard and edition with the laboratory. Independent batch testing may be arranged; these references do not establish certification or equivalence.',
                      )}{' '}
                    </>
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      {(page.dimension === 'products' || page.dimension === 'materials') && (
        <section className="stp-band stp-sand">
          <span className="sts-kicker">{tr('Comparison matrix')}</span>
          <h2>{tr('Compare options for this project')}</h2>
          <p>
            {' '}
            {tr(
              'Values are preliminary sourcing references. Final coverage, cost, weight and structural suitability depend on the selected assembly and approved samples.',
            )}{' '}
          </p>
          <div
            className="stp-table stp-scroll"
            tabIndex={0}
            role="region"
            aria-label={tr('Comparison matrix')}
          >
            <table>
              <thead>
                <tr>
                  <th>{tr('Option')}</th>
                  <th>{engineering.masonry ? tr('Use') : tr('Installed weight')}</th>
                  <th>{tr('Format or coverage')}</th>
                  <th>{tr('Design check')}</th>
                </tr>
              </thead>
              <tbody>
                {engineering.rows.map((row) => (
                  <tr key={row[0]}>
                    {row.map((cell, i) =>
                      i === 0 ? (
                        <th key={cell} scope="row">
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
        </section>
      )}
      <section className="stp-band stp-split">
        <div>
          <span className="sts-kicker">{tr('Installation & QC')}</span>
          <h2>{tr('Construction details and inspection')}</h2>
        </div>
        <ol className="sts-checklist">
          {engineering.checks.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      </section>
      {engineering.coping && (
        <section className="stp-band">
          <h2>{tr('Check cap width against the finished wall')}</h2>
          <p>
            {' '}
            {tr(
              'For a centered cap, the nominal projection on each side is (overall cap width − finished wall width) ÷ 2. A 320 mm (12.60 in) cap over a finished 240 mm (9.45 in) wall gives 40 mm (1.57 in) per side. If 240 mm describes bare masonry and each face receives 15 mm (0.59 in) of render, the projection falls to 25 mm (0.98 in).',
            )}{' '}
          </p>
          <p>
            {' '}
            {tr(
              'These figures illustrate the calculation only. Check the actual drip position against the widest finished section. Send a section through a pier and a typical straight run so that changes of profile and corner pieces can be quoted separately.',
            )}{' '}
          </p>
        </section>
      )}
      <section className="stp-band stp-split stp-sand">
        <div>
          <span className="sts-kicker">{tr('Buyer documents')}</span>
          <h2>{tr('What to agree before production')}</h2>
        </div>
        <div>
          <p>
            {' '}
            {tr('Identify')} {page.title}
            {tr(
              ', its intended use, project location and the exact drawing revision on the request. Record the selected material, dimensions, finish, approved sample and quantity in the order.',
            )}{' '}
            {engineering.paving
              ? tr('Include traffic class, drainage levels, edge cuts and a sample bay layout.')
              : engineering.panel
                ? tr(
                    'Provide panel lengths, lap direction, support spacing and a separate schedule of fasteners, flashings and closures.',
                  )
                : engineering.masonry
                  ? tr(
                      'For masonry and decorative work, identify the supporting wall or frame, movement joints, anchors and exposure to water. Arrange a representative assembly or face panel when the visual match or joint layout is critical.',
                    )
                  : tr(
                      'For roof work, supply a roof plan with pitch, eave and ridge lengths, design wind and climate exposure. List the field units, matching accessories and fixing system separately so that the quotation can be reconciled with the installation drawing.',
                    )}
          </p>
          <p>
            {' '}
            {tr(
              'Agree inspection responsibilities, sampling and any independent tests before the manufacturing lot is selected. Request dated photographs, batch identification and a numbered packing list. Review actual weights, crate dimensions and destination handling limits with the freight provider; allow for the project’s replacement pieces and keep an approved sample for comparison on arrival.',
            )}{' '}
          </p>
        </div>
      </section>
      <section className="stp-band stp-split" id="order-checks">
        <div>
          <span className="sts-kicker">{tr('RFQ checklist')}</span>
          <h2>{tr('What to send for a quote')}</h2>
          <p>
            {tr('Tick the items you have ready. You can still ask for help with missing details.')}
          </p>
          {zh ? <ZhInquiry subject={page.title} /> : <QuoteButton subject={page.title} />}
        </div>
        <ul className="stp-items">
          <li>
            <label>
              <input type="checkbox" />{' '}
              {tr('Dimensioned drawing or selected reference format and tolerance.')}{' '}
            </label>
          </li>
          <li>
            <label>
              <input type="checkbox" /> {tr('Material, finish and color sample requirement.')}{' '}
            </label>
          </li>
          <li>
            <label>
              <input type="checkbox" /> {tr('Quantity, layout area and matching accessories.')}{' '}
            </label>
          </li>
          <li>
            <label>
              <input type="checkbox" />{' '}
              {tr('Climate exposure, freeze-thaw duty and applicable local standard.')}{' '}
            </label>
          </li>
          <li>
            <label>
              <input type="checkbox" />{' '}
              {tr('Destination port, packing requirements and target delivery window.')}{' '}
            </label>
          </li>
        </ul>
      </section>
      <section className="stp-band stp-sand">
        <span className="sts-kicker">{tr('Related references')}</span>
        <h2>{tr('Explore matching options')}</h2>
        <div className="sts-card-grid">
          {page.related.map((href) => {
            const item = lookup(href)
            return item ? (
              <MatrixCard
                eyebrow={label[item.dimension]}
                key={href}
                zh={zh}
                page={zh ? zhMatrix(item, edits) : editedMatrix(item, edits)}
                site={siteSlug}
                clean={clean}
              />
            ) : null
          })}
        </div>
      </section>
      <section className="stp-band stp-questions" id="questions">
        <span className="sts-kicker">{tr('Procurement FAQ')}</span>
        <h2>{tr('Questions before ordering')}</h2>
        <div className="sts-faqs">
          {faqs.map((faq, index) => (
            <details key={faq.q} name="stp-questions" open={index === 0}>
              <summary>{faq.q}</summary>
              <p>{faq.a}</p>
            </details>
          ))}
        </div>
      </section>
      {zh ? (
        <ZhRFQ site={siteSlug} subject={page.title} />
      ) : (
        <RFQForm site={siteSlug} subject={page.title} />
      )}
      {schemas.map((schema, index) => (
        <script
          dangerouslySetInnerHTML={{ __html: jsonLD(schema) }}
          key={index}
          type="application/ld+json"
        />
      ))}
    </main>
  )
}

export async function MatrixIndex({
  site,
  zh = false,
  dimension,
}: {
  site: Tenant
  zh?: boolean
  dimension: Dimension
}) {
  const tr = translator(zh)
  const label: Record<Dimension, string> = {
    products: tr('Products'),
    materials: tr('Materials & Finishes'),
    solutions: tr('Applications & Solutions'),
    specs: tr('Standard Specifications & SKUs'),
  }

  const clean = await isBoundDomain(site.slug)
  const edits = await readEdits(site.id)
  const entries = matrixByDimension(dimension).map((p) =>
    zh ? zhMatrix(p, edits) : editedMatrix(p, edits),
  )
  return (
    <main className="sts sts-index">
      <PageSchema
        zh={zh}
        site={site}
        path={`/${dimension}`}
        name={label[dimension]}
        entries={entries}
      />
      <section className="sts-index__intro su-intro" data-family={dimension}>
        <div>
          <span className="sts-kicker">
            {tr('SinoTile /')} {zh ? label[dimension] : dimension}
          </span>
          <h1>{label[dimension]}</h1>
          <p>
            {
              {
                products: tr(
                  'Browse roof systems, architectural brickwork and ornamental components by family. Compare up to three profiles side by side.',
                ),
                materials: tr(
                  'Choose a material by surface finish, weather exposure and installation weight.',
                ),
                solutions: tr(
                  'Start with the building type to identify field units, edge details and matching accessories.',
                ),
                specs: tr(
                  'Check nominal dimensions and working coverage before preparing a quantity schedule.',
                ),
              }[dimension]
            }
          </p>
        </div>
        <aside>
          <span className="sts-kicker">{tr('Have a drawing?')}</span>
          <p>{tr('Share dimensions, quantity and destination for a project quotation.')}</p>
          {zh ? (
            <ZhInquiry subject={label[dimension]} />
          ) : (
            <QuoteButton subject={label[dimension]} />
          )}
        </aside>
      </section>
      <section className="sts-section">
        <MatrixCardGrid
          zh={zh}
          dimension={dimension}
          pages={entries}
          site={site.slug}
          clean={clean}
        />
      </section>
    </main>
  )
}

export async function SinoTileHome({ site, zh = false }: { site: Tenant; zh?: boolean }) {
  return (
    <SupplyHome
      zh={zh}
      edits={await readEdits(site.id)}
      site={site}
      clean={await isBoundDomain(site.slug)}
    />
  )
}

export async function SinoTileAbout({ site, zh = false }: { site: Tenant; zh?: boolean }) {
  const tr = translator(zh)
  const path = routeFor(zh)
  const clean = await isBoundDomain(site.slug)
  return (
    <main className="sts sts-about">
      <PageSchema zh={zh} site={site} path="/about" name={tr('About SinoTile Sourcing')} />
      <section className="sts-index__intro">
        <span className="sts-kicker">{tr('SOURCING · QC · EXPORT')}</span>
        <h1>{tr('About SinoTile Sourcing')}</h1>
        <p>
          {' '}
          {tr(
            'We coordinate specification-led sourcing, quality checks and export packing for traditional Chinese roof tiles, architectural bricks, carvings and screen walls. Our role is to turn project drawings into a clear material schedule and an inspectable shipment.',
          )}{' '}
        </p>
        {zh ? (
          <ZhInquiry subject="项目采购与质检" />
        ) : (
          <QuoteButton subject="Project sourcing and inspection" />
        )}
      </section>
      <section className="sts-section">
        <span className="sts-kicker">{tr('OUR ROLE')}</span>
        <h2>{tr('One coordinated path from drawing to shipment')}</h2>
        <p>
          {' '}
          {tr(
            'International contractors, architects and importers can source matched main tiles, eave parts, ridge ornaments, brickwork and carved components through one project brief. Dimensions, finish, climate duty and acceptance criteria are confirmed against samples and batch evidence before production.',
          )}{' '}
        </p>
        <div className="sts-card-grid">
          <article className="sts-card">
            <span>{tr('01 / SOURCING')}</span>
            <strong>{tr('Project takeoff')}</strong>
            <small>
              {' '}
              {tr(
                'Review roof plans or measured dimensions, prepare a bill of materials and identify matching accessories and spare pieces.',
              )}{' '}
            </small>
          </article>
          <article className="sts-card">
            <span>{tr('02 / QC')}</span>
            <strong>{tr('Samples and batch checks')}</strong>
            <small>
              {' '}
              {tr(
                'Arrange physical samples, review firing and finish evidence, and agree water absorption or freeze-thaw tests where required.',
              )}{' '}
            </small>
          </article>
          <article className="sts-card">
            <span>{tr('03 / EXPORT')}</span>
            <strong>{tr('Protected delivery')}</strong>
            <small>
              {' '}
              {tr(
                'Coordinate numbered parts, reinforced export crates, English packing lists and container loading from Tianjin or Qingdao.',
              )}{' '}
            </small>
          </article>
        </div>
      </section>
      <section className="sts-section sts-section--soft">
        <span className="sts-kicker">{tr('FOUR-STEP SUPPLY PROCESS')}</span>
        <h2>{tr('Clear checkpoints for overseas projects')}</h2>
        <ol className="sts-checklist">
          <li>
            <strong>{tr('Share drawings or dimensions.')}</strong>{' '}
            {tr(
              'Send the roof plan, courtyard measurements, climate zone and destination port.',
            )}{' '}
          </li>
          <li>
            <strong>{tr('Review the BOM and samples.')}</strong>{' '}
            {tr(
              'Confirm main tiles, eave and ridge pieces, finish, physical samples and acceptance criteria.',
            )}{' '}
          </li>
          <li>
            <strong>{tr('Inspect production and pre-assembly.')}</strong>{' '}
            {tr(
              'Request firing progress evidence and pre-assembly photos or video for large screen walls and ornaments.',
            )}{' '}
          </li>
          <li>
            <strong>{tr('Pack for sea freight.')}</strong>{' '}
            {tr(
              'Agree individual separation, reinforced ISPM-15 compliant wooden crating, part numbering and an English packing list.',
            )}{' '}
          </li>
        </ol>
      </section>
      <section className="sts-section">
        <span className="sts-kicker">{tr('QUALITY COORDINATION')}</span>
        <h2>{tr('Inspectable before dispatch')}</h2>
        <p>
          {' '}
          {tr(
            'Physical samples can be sent for finish and profile approval. For complex assemblies, buyers can review numbered dry pre-assembly images and video before shipment. Batch-specific reports and crate-by-crate packing photos can be agreed in the purchase specification. Export coordination is based in Handan, Hebei, with shipments via Tianjin and Qingdao ports.',
          )}{' '}
        </p>
        <div className="sts-actions">
          <Link className="sts-button" href={path(site.slug, '/specs', clean)}>
            {' '}
            {tr('Review standard SKUs →')}{' '}
          </Link>
          <a
            className="sts-button sts-button--outline"
            href={WHATSAPP}
            rel="noopener noreferrer"
            target="_blank"
          >
            {' '}
            {tr('Discuss a project ↗')}{' '}
          </a>
        </div>
      </section>
      {zh ? (
        <ZhRFQ site={site.slug} subject="古建材料采购" />
      ) : (
        <RFQForm site={site.slug} subject="Traditional Chinese architectural materials" />
      )}
    </main>
  )
}
