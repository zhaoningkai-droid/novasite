import { translator, localize, zhMatrix } from './translate'
import { ZhInquiry, ZhRFQ } from './ZhInquiry'
import { RoofGallery } from './RoofGallery'
import { templateHref } from '../new-templates/links'
import { editedMatrix, type Edits } from './edits'
import Link from 'next/link'
import {
  ArrowRight,
  Building2,
  CircleCheck,
  ClipboardCheck,
  Container,
  Factory,
  HardHat,
  House,
  Landmark,
  Layers3,
  MessageCircle,
  PackageCheck,
  PanelsTopLeft,
  PencilRuler,
  Trees,
  Warehouse,
} from 'lucide-react'
import type { Tenant } from '@/payload-types'
import { siteHref, jsonLD } from '@/platform/site'
import { SINO_TILE_SLUG, matrixByDimension, WHATSAPP } from './content'
import { PageSchema } from './PageSchema'
import { QuoteButton, RFQForm } from './RFQForm'
import './supply-home.css'

function Heading({ tag, title, text }: { tag: string; title: string; text: string }) {
  return (
    <div className="sh-heading">
      <div>
        <small>{tag}</small>
        <h2>{title}</h2>
      </div>
      <p>{text}</p>
    </div>
  )
}
export function SupplyHome({
  site,
  zh = false,
  clean,
  edits,
  demoOnly = false,
}: {
  edits?: Edits
  zh?: boolean
  site?: Tenant
  clean: boolean
  demoOnly?: boolean
}) {
  const tr = translator(zh)
  const routes = [
    [
      tr('Roof tiles & fittings'),
      'glazed-roof-tiles',
      tr('Compare glazed tiles, grey clay pans and matching ridge pieces for pitched roofs.'),
      tr('Explore roof tiles'),
    ],
    [
      tr('Grey bricks & veneer'),
      'traditional-chinese-grey-bricks',
      tr(
        'Choose full bricks, facing slips or corner returns to match your wall section and joint pattern.',
      ),
      tr('Review brick formats'),
    ],
    [
      tr('Carvings & screen walls'),
      'chinese-brick-carving',
      tr(
        'Coordinate relief panels, border units and numbered assemblies from an elevation drawing.',
      ),
      tr('See carved details'),
    ],
  ] as const
  const buyers = [
    [
      Warehouse,
      tr('Importers & distributors'),
      tr('Compare packing units, replacement stock and mixed shipments by product code.'),
    ],
    [
      PencilRuler,
      tr('Architects & specifiers'),
      tr(
        'Review profiles, exposed dimensions and finish samples before issuing the material schedule.',
      ),
    ],
    [
      HardHat,
      tr('Contractors & installers'),
      tr(
        'Check roof takeoffs, eave counts, fixing details and unloading limits against site conditions.',
      ),
    ],
  ] as const
  const process = [
    [
      ClipboardCheck,
      tr('Review the specification'),
      tr(
        'Identify roof pitch, wall build-up, exposed faces, drawing revision and destination climate.',
      ),
    ],
    [
      Factory,
      tr('Coordinate the supply path'),
      tr(
        'Match field units with corners, ridges and trims. Flag custom tooling before the quotation.',
      ),
    ],
    [
      Layers3,
      tr('Approve the assembly'),
      tr('Agree on physical samples, trial layouts, acceptable color variation and batch checks.'),
    ],
    [
      Container,
      tr('Prepare for shipment'),
      tr(
        'Check crate marks, gross weights, lifting access and packing order against the installation sequence.',
      ),
    ],
  ] as const
  const uses = [
    [Landmark, tr('Temples & halls'), 'chinese-temple-roofs'],
    [Building2, tr('Ceremonial archways'), 'chinatown-archways-paifang'],
    [House, tr('Courtyard houses'), 'chinese-courtyard-siheyuan'],
    [Trees, tr('Gardens & pavilions'), 'suzhou-gardens-and-pavilions'],
    [PanelsTopLeft, tr('Heritage restoration'), 'heritage-restoration-replication'],
    [PackageCheck, tr('Cold-climate projects'), 'cold-climate-antique-roofs'],
  ] as const
  const checks = [
    [
      tr('Dimensions & tolerances'),
      tr(
        'Record the working width, headlap, joint size and accessory fit on the approved drawing.',
      ),
    ],
    [
      tr('Material evidence'),
      tr(
        'Agree on the sample, inspection method, test standard and batch identification before production.',
      ),
    ],
    [
      tr('Packing & identification'),
      tr(
        'Confirm edge protection, crate numbering, spare parts and marks for the destination market.',
      ),
    ],
  ]
  const steps = [
    [
      tr('Share your requirement'),
      tr(
        'Send an elevation or roof plan, approximate quantity, preferred finish and delivery location.',
      ),
    ],
    [
      tr('Confirm the supply scope'),
      tr('Review the component list, sample requirements and packing assumptions together.'),
    ],
    [
      tr('Review your quotation'),
      tr(
        'Compare unit prices, special pieces, freight terms and open technical items before ordering.',
      ),
    ],
  ]
  const faqs = [
    [
      tr('What information do you need for a quotation?'),
      tr(
        'Send the roof or wall dimensions, material preference, quantity and destination. A marked-up photo helps identify an existing pattern.',
      ),
    ],
    [
      tr('Can you match an existing roof tile?'),
      tr(
        'Photograph both faces and the edge profile beside a ruler. Include the overlap and the neighboring tile. We can review whether a sample or a new mold is needed.',
      ),
    ],
    [
      tr('How many tiles do I need per square meter?'),
      tr(
        'Use the installed cover dimensions after overlaps. For barrel and pan systems, confirm how many individual pieces make up one quoted set. Count eaves and ridges separately.',
      ),
    ],
    [
      tr('Can I request a sample before ordering?'),
      tr(
        'Yes. Identify the profile, color and surface texture, then share your delivery address. Sample costs, courier options and timing are confirmed before dispatch.',
      ),
    ],
    [
      tr('How are tiles checked for freezing climates?'),
      tr(
        'Specify the destination and the applicable test method. Ask for evidence tied to the proposed batch, or arrange independent testing before shipment.',
      ),
    ],
    [
      tr('Can tiles and brickwork ship together?'),
      tr(
        'A combined load depends on packed dimensions, stacking limits, gross mass and delivery sequence. A crate schedule helps verify these constraints before booking.',
      ),
    ],
    [
      tr('How are minimum quantities and lead times confirmed?'),
      tr(
        'They depend on profile availability, kiln batch, finish and custom tooling. We confirm them against the selected format, approved sample and shipment quantity.',
      ),
    ],
  ]
  const href = (path: string) =>
    demoOnly ? '#catalog' : siteHref(site?.slug ?? SINO_TILE_SLUG, zh ? 'zh' : 'en', path, clean)
  const solutions = matrixByDimension('solutions').map((p) =>
    zh ? zhMatrix(p, edits) : edits ? editedMatrix(p, edits) : p,
  )
  const home =
    typeof site?.selectedTemplate === 'object' && site?.selectedTemplate?.key === 'spec-supply-v1'
      ? site.fixedPages?.homepage
      : undefined
  const banners = Array.isArray(home?.banners)
    ? home.banners
        .filter((b): b is Record<string, unknown> => b !== null && typeof b === 'object')
        .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0))
    : []
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const banner = banners[0]
  const customTitle = tr(text(banner?.title) || text(home?.heroTitle))
  const slides = banners
    .filter((b) => text(b.desktopImage) || text(b.mobileImage))
    .map((b) => ({
      src: text(b.desktopImage) || text(b.mobileImage),
      mobile: text(b.mobileImage),
      title: b === banner ? '' : tr(text(b.title)),
      description: b === banner ? '' : tr(text(b.description)),
      href:
        b.linkType && b.linkType !== 'none'
          ? templateHref(href('').replace(/\/$/, ''), text(b.linkURL))
          : null,
    }))
  const scenes = slides.length
    ? slides
    : [
        { src: '/sites/sinotile/hero-glazed-temple-roof.webp' },
        {
          src: '/sites/sinotile/solutions/chinese-garden.webp',
          title: tr('Garden architecture'),
          href: href('/solutions'),
        },
        {
          src: '/sites/sinotile/solutions/courtyard-wall.webp',
          title: tr('Courtyard masonry'),
          href: href('/products/traditional-chinese-grey-bricks'),
        },
      ]
  const name = customTitle || tr('Traditional Chinese Roof Tiles & Architectural Materials')
  return (
    <main className="sts sts-home">
      {site && <PageSchema zh={zh} site={site} path="" name={name} />}
      <section className="sh-hero">
        <div className="sh-inner">
          <small>{tr(text(home?.heroEyebrow)) || tr('Specification-led architectural sourcing')}</small>
          <h1>
            {customTitle ||
              (zh ? (
                <>
                  中式屋面瓦<span>与古建材料</span>
                </>
              ) : (
                <>
                  {' '}
                  {tr('Traditional Chinese')} <br /> {tr('Roof Tiles')}{' '}
                  <span>
                    {' '}
                    {tr('& Architectural')} <br /> {tr('Materials')}{' '}
                  </span>
                </>
              ))}
          </h1>
          <p>
            {tr(text(banner?.description)) ||
              tr(text(home?.heroDescription)) ||
              tr(
                'SinoTile Sourcing coordinates Chinese roof tiles, grey bricks and carved masonry to your drawings, from sample review through inspection and export packing.',
              )}
          </p>
          <div className="sh-actions">
            {zh ? <ZhInquiry subject={name} /> : <QuoteButton subject={name} />}
            <a
              href={zh ? 'https://wa.me/8613930070808' : WHATSAPP}
              rel="noopener noreferrer"
              target="_blank"
            >
              <MessageCircle size={17} /> {tr('Chat on WhatsApp')}{' '}
            </a>
          </div>
          <a className="sh-text" href="#standard-specifications">
            {' '}
            {tr('Browse standard specifications')} <ArrowRight size={16} aria-hidden="true" />
          </a>
        </div>
        <RoofGallery slides={scenes} chinese={zh} />
      </section>
      <div className="sh-assurance">
        <div className="sh-inner sh-proof">
          {[
            tr('Specification review'),
            tr('Supply coordination'),
            tr('Batch inspection'),
            tr('Export-ready packing'),
          ].map((item) => (
            <span key={item}>
              <CircleCheck size={16} />
              {item}
            </span>
          ))}
        </div>
      </div>
      <section className="sh-block sh-paths">
        <div className="sh-inner">
          <Heading
            tag={tr('Product paths')}
            title={tr('Choose the right supply path')}
            text={tr(
              'Start with the assembly you need. Then compare material options, dimensions and finishing details for your project.',
            )}
          />
          <div className="sh-grid">
            {routes.map(([title, file, desc, action]) => (
              <Link key={file} href={href('/products/' + file)}>
                <img
                  width="1600"
                  height="1000"
                  loading="lazy"
                  src={edits?.get(file)?.image || '/sites/sinotile/products/' + file + '.webp'}
                  alt={edits?.get(file)?.patch['page.imageAlt'] || title}
                />
                <div>
                  <h3>{title}</h3>
                  <p>{desc}</p>
                  <strong>
                    {action} <ArrowRight size={15} />
                  </strong>
                </div>
              </Link>
            ))}
          </div>
          <Link className="sh-text" href={href('/products')}>
            {' '}
            {tr('View all products →')}{' '}
          </Link>
        </div>
      </section>
      <section className="sh-block sh-sand sh-spec" id="standard-specifications">
        <div className="sh-inner">
          <Heading
            tag={tr('Standard specifications & SKUs')}
            title={tr('Available standard formats')}
            text={tr(
              'Select a starting size to review coverage, dimensions and order requirements. Confirm the final fit against your drawings.',
            )}
          />
          <div className="sh-grid">
            {matrixByDimension('specs')
              .map((p) => (zh ? zhMatrix(p, edits) : edits ? editedMatrix(p, edits) : p))
              .map((row) => {
                const [code, title] = row.title.split(' · ')
                return (
                  <Link key={row.slug} href={href('/specs/' + row.slug)}>
                    <small>{code}</small>
                    <h3>{title || row.title}</h3>
                    <p>{row.detail}</p>
                    <strong>
                      {' '}
                      {tr('View specification')} <ArrowRight size={15} />
                    </strong>
                  </Link>
                )
              })}
          </div>
        </div>
      </section>
      <section className="sh-block sh-buyers">
        <div className="sh-inner">
          <Heading
            tag={tr('Built for project buyers')}
            title={tr('A supply route for every project team')}
            text={tr(
              'A contractor may start with a roof plan, while a distributor starts with a product code. Both need a clear schedule of what is included.',
            )}
          />
          <div className="sh-lines">
            {buyers.map(([Icon, title, text]) => (
              <article key={title}>
                <Icon />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="sh-block sh-process">
        <div className="sh-inner sh-pair">
          <div>
            <small>{tr('Supply process')}</small>
            <h2>{tr('Coordinate the whole assembly')}</h2>
            <p>
              {' '}
              {tr(
                'Bring the material, fittings and packing plan together before production. Review the handoffs from the first drawing to the export crate.',
              )}{' '}
            </p>
            <Link className="sh-text" href={href('/materials')}>
              {' '}
              {tr('Compare materials →')}{' '}
            </Link>
          </div>
          <div className="sh-lines">
            {process.map(([Icon, title, text]) => (
              <article key={title}>
                <Icon />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="sh-block sh-sand">
        <div className="sh-inner">
          <Heading
            tag={tr('Application context')}
            title={tr('Materials by project type')}
            text={tr(
              'Use the installation context to identify the right profile, exposure requirements and matching accessories.',
            )}
          />
          <div className="sh-lines">
            {uses.map(([Icon, title, slug]) => (
              <Link key={slug} href={href('/solutions/' + slug)}>
                <Icon />
                <h3>{title}</h3>
                <p>{solutions.find((row) => row.slug === slug)?.summary}</p>
              </Link>
            ))}
          </div>
          <Link className="sh-text" href={href('/solutions')}>
            {' '}
            {tr('All applications →')}{' '}
          </Link>
        </div>
      </section>
      <section className="sh-block sh-dark">
        <div className="sh-inner sh-pair">
          <div>
            <small>{tr('Quality coordination')}</small>
            <h2>{tr('Keep the specification visible before shipment')}</h2>
            <p>
              {' '}
              {tr(
                'Use the approved sample and drawing revision to check the goods, documentation and packing list against the same scope.',
              )}{' '}
            </p>
            <Link className="sh-text" href={href('/about')}>
              {' '}
              {tr('About SinoTile Sourcing →')}{' '}
            </Link>
          </div>
          <div className="sh-lines">
            {checks.map(([title, text]) => (
              <article key={title}>
                <CircleCheck />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="sh-block sh-sand sh-steps">
        <div className="sh-inner">
          <small>{tr('How we work')}</small>
          <h2>{tr('From project brief to quotation')}</h2>
          <p>
            {tr(
              'Use the information you already have. We can clarify missing details during review.',
            )}
          </p>
          <div className="sh-lines">
            {steps.map(([title, text], i) => (
              <article key={title}>
                <span>0{i + 1}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="sh-block sh-questions">
        <div className="sh-inner sh-pair">
          <div>
            <small>{tr('FAQ')}</small>
            <h2>{tr('Chinese roof tile sourcing FAQs')}</h2>
            <p>{tr('Answers for buyers preparing a project inquiry.')}</p>
            <Link className="sh-text" href={href('/guides')}>
              {' '}
              {tr('Read the engineering guides →')}{' '}
            </Link>
          </div>
          <div>
            {faqs.map(([q, a]) => (
              <details key={q} name="supply-faq">
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLD({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: faqs.map(([name, text]) => ({
              '@type': 'Question',
              name,
              acceptedAnswer: { '@type': 'Answer', text },
            })),
          }),
        }}
      />
      {zh ? (
        <ZhRFQ site={site?.slug ?? SINO_TILE_SLUG} subject={name} />
      ) : (
        <RFQForm site={site?.slug ?? SINO_TILE_SLUG} subject={name} />
      )}
    </main>
  )
}
