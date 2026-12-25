import { readFile } from 'node:fs/promises'
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { BRAND, matrixByDimension, SINO_TILE_SLUG, SINO_TILE_TEMPLATE } from '../src/platform/antique-tile/content'

// An explicit one-tenant importer. It never replaces an existing tenant or
// deletes data. Run only against the local database after confirming its host.
const db = process.env.DATABASE_URL || ''
const server = process.env.NEXT_PUBLIC_SERVER_URL || ''
if (!/^postgres(?:ql)?:\/\/[^/]+@(?:127\.0\.0\.1|localhost):5433\//.test(db) || !/^https?:\/\/(?:localhost|127\.0\.0\.1):3100\/?$/.test(server)) {
  throw new Error('SinoTile import is restricted to the local NovaSite database and server.')
}
if (process.env.NODE_ENV !== 'production') throw new Error('Set NODE_ENV=production to avoid development schema synchronization.')

const richText = (text: string) => ({ root: { type: 'root', version: 1, format: '', indent: 0, direction: 'ltr', children: [{ type: 'paragraph', version: 1, format: '', indent: 0, direction: 'ltr', textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
const payload = await getPayload({ config })
const find = async (collection: 'tenants' | 'templates' | 'product-categories' | 'products' | 'faqs' | 'site-navigation', field: string, value: string, tenant?: number) => (await payload.find({ collection, limit: 1, depth: 0, overrideAccess: true, where: { and: [{ [field]: { equals: value } }, ...(tenant ? [{ tenant: { equals: tenant } }] : [])] } })).docs[0]

try {
  const template = await find('templates', 'key', SINO_TILE_TEMPLATE)
  if (!template || template.status !== 'published') throw new Error('The published Business Industrial · Professional template is missing.')
  const existing = await find('tenants', 'slug', SINO_TILE_SLUG)
  if (existing && existing.name !== BRAND) throw new Error(`Slug ${SINO_TILE_SLUG} belongs to a different company. No data changed.`)
  const tenant = existing || await payload.create({ collection: 'tenants', overrideAccess: true, locale: 'en', data: {
    name: BRAND, slug: SINO_TILE_SLUG, status: 'building', defaultLocale: 'en', enabledLocales: ['en'], selectedTemplate: template.id,
    previewDomain: `${server}/s/${SINO_TILE_SLUG}/en`, primaryDomain: '',
    branding: { companyName: BRAND, headerText: BRAND, tagline: 'Roof Tiles · Brick Carving · Export', primaryColor: '#123443', accentColor: '#0c5b75', heroImageURL: '' },
    contact: { email: 'sales@sinotilesourcing.com', phone: '+86 13930070808', whatsapp: '+86 13930070808', address: 'Handan, Hebei, China · Export via Tianjin and Qingdao ports' },
    seo: { titleSuffix: BRAND, defaultDescription: 'Specification-led sourcing, quality coordination and export packing of traditional Chinese roof tiles, architectural bricks and brick carving.', indexingEnabled: false },
    fixedPages: { homepage: { heroEyebrow: 'Specification-Led Export Supply', heroTitle: 'Traditional Chinese Roof Tiles & Architectural Materials — Supplied to Your Drawing', heroDescription: 'Roof tiles, architectural bricks, carvings and modular screen walls specified to drawing.', showCompanyIntro: false, showStrength: false, showFeaturedProducts: true, showVideo: false, showInquiryForm: true, inquiryRequiredFields: { name: false, company: false, email: true, phone: false, message: true }, showNews: false, showCases: false, executiveHome: { advantagesEnabled: false, marksEnabled: false, certificatesEnabled: false, faqEnabled: false } }, about: { title: 'About SinoTile Sourcing', intro: 'Specification-led sourcing, quality coordination and export packing for international architectural projects.', modules: [], showStrength: false }, contactPage: { title: 'Contact', intro: 'Send drawings, dimensions, quantity and destination port for a focused quotation.', showInquiryForm: true }, footer: { intro: 'Traditional Chinese architectural materials supplied to drawing.', quickLinks: [] } },
  } as any })
  console.log(existing ? `Preserved existing site ${tenant.id}` : `Created site ${tenant.id}`)
  if (existing?.branding?.headerText === 'Sourcing · QC · Export') {
    await payload.update({ collection: 'tenants', id: tenant.id, locale: 'en', overrideAccess: true, data: { branding: { ...existing.branding, headerText: BRAND } } as any })
  }

  const nav = await find('site-navigation', 'localeCode', 'en', tenant.id)
  if (!nav) await payload.create({ collection: 'site-navigation', overrideAccess: true, context: { navigationStructureSync: true }, data: { tenant: tenant.id, title: 'Main navigation', localeCode: 'en', footerIntro: 'Roof Tiles · Brick Carving · Export', items: [
    { label: 'Home', href: '/' }, { label: 'Products', href: '/products' }, { label: 'Materials', href: '/materials' }, { label: 'Solutions', href: '/solutions' }, { label: 'Specs & SKUs', href: '/specs' }, { label: 'About', href: '/about' }, { label: 'Contact', href: '/contact' },
  ].map((item, index) => ({ ...item, translationKey: 60000000 + tenant.id * 10 + index, sortOrder: 99 - index * 10 })), quickLinks: [{ label: 'Standard SKUs', href: '/specs' }, { label: 'Send an RFQ', href: '/contact' }] } as any })

  const placeholderBuffer = await readFile(new URL('../public/sites/sinotile/engineering-placeholder.svg', import.meta.url))
  const mediaResult = await payload.find({ collection: 'media', overrideAccess: true, depth: 0, limit: 1, where: { and: [{ tenant: { equals: tenant.id } }, { filename: { equals: 'sinotile-engineering-placeholder.svg' } }] } })
  const media = mediaResult.docs[0] || await payload.create({ collection: 'media', overrideAccess: true, data: { tenant: tenant.id, alt: 'Engineering illustration of traditional Chinese architectural materials' } as any, file: { data: placeholderBuffer, name: 'sinotile-engineering-placeholder.svg', mimetype: 'image/svg+xml', size: placeholderBuffer.length } })

  const categories = [
    ['roof-tiles', 'Roof Tiles'], ['roof-ornaments', 'Roof Ornaments'], ['architectural-bricks', 'Architectural Bricks'], ['carvings-and-screen-walls', 'Carvings & Screen Walls'], ['lightweight-roofing', 'Lightweight Roofing'],
  ] as const
  const categoryIds = new Map<string, number>()
  for (let i = 0; i < categories.length; i++) {
    const [slug, name] = categories[i]
    const record = await find('product-categories', 'slug', slug, tenant.id) || await payload.create({ collection: 'product-categories', locale: 'en', overrideAccess: true, data: { tenant: tenant.id, slug, name, description: `${name} specified to project drawings and quality requirements.`, cover: media.id, sortOrder: i + 1 } as any })
    categoryIds.set(slug, record.id)
  }
  const categoryFor = (slug: string) => /aluminum|asa/.test(slug) ? 'lightweight-roofing' : /brick|veneer/.test(slug) ? 'architectural-bricks' : /carving|screen|lattice/.test(slug) ? 'carvings-and-screen-walls' : /ridge/.test(slug) ? 'roof-ornaments' : 'roof-tiles'
  let productCount = 0
  for (const [index, page] of matrixByDimension('products').entries()) {
    if (await find('products', 'slug', page.slug, tenant.id)) continue
    await payload.create({ collection: 'products', locale: 'en', overrideAccess: true, data: { tenant: tenant.id, title: page.title, slug: page.slug, category: categoryIds.get(categoryFor(page.slug)), summary: page.summary, description: richText(`${page.summary} ${page.detail}`), keywords: page.title, tags: [{ label: 'Specification-led sourcing' }], gallery: [media.id], featured: index < 8, sortOrder: index + 1, _status: 'published' } as any })
    productCount++
  }
  const faqs = [
    ['What details are needed to quote a Chinese roof tile project?', 'Share a roof plan or roof area and pitch, tile type and color, local winter conditions and destination port. We then review tile quantities and matching accessories.'],
    ['How should cold-climate performance be confirmed?', 'State the project climate and request water-absorption and freeze-thaw evidence for the selected tile batch. Final suitability is confirmed against local requirements.'],
    ['How is ocean-freight breakage managed?', 'Agree separation, reinforced export crates, spare-piece allowance and a packing inspection before container sealing.'],
    ['How much roof material fits in a 20-foot container?', 'The source reference is approximately 400–500 m² for a complete imperial roof set, subject to weight, tile format and accessory mix. Confirm the packing plan for each order.'],
    ['Can old non-standard tiles be replicated?', 'Send one or two fragments or dimensioned drawings for mold review, clay and finish matching and sample approval.'],
    ['Can quality be inspected before shipment?', 'Request samples, firing records, dry pre-assembly images and crate-by-crate packing photos. Agree the acceptance criteria before production.'],
  ]
  let faqCount = 0
  for (const [index, [question, answer]] of faqs.entries()) {
    if (await find('faqs', 'question', question, tenant.id)) continue
    await payload.create({ collection: 'faqs', locale: 'en', overrideAccess: true, data: { tenant: tenant.id, question, answer: richText(answer), category: 'Procurement', sortOrder: index + 1, enabled: true } as any })
    faqCount++
  }
  console.log(JSON.stringify({ slug: tenant.slug, template: SINO_TILE_TEMPLATE, productsAdded: productCount, faqsAdded: faqCount, indexingEnabled: false }))
} finally {
  await payload.destroy()
}
