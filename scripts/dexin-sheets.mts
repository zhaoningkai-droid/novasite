import { getPayload } from 'payload'
import config from '../src/payload.config'

const db = new URL(process.env.DATABASE_URL || '')
const origin = new URL(process.env.NEXT_PUBLIC_SERVER_URL || '')
const local = ['localhost', '127.0.0.1']
if (
  process.env.NODE_ENV !== 'production' ||
  !local.includes(db.hostname) ||
  db.port !== '5433' ||
  !local.includes(origin.hostname) ||
  origin.port !== '3100'
) {
  throw new Error('此脚本仅用于本地 NovaSite。')
}

const text = (value: string) => ({
  type: 'text',
  version: 1,
  text: value,
  format: 0,
  detail: 0,
  mode: 'normal',
  style: '',
})
const link = (title: string, url: string) => ({
  type: 'link',
  version: 3,
  format: '',
  indent: 0,
  direction: 'ltr',
  fields: { linkType: 'custom', url, newTab: false },
  children: [text(title)],
})
const block = (type: string, children: unknown[], tag?: string) => ({
  type,
  children,
  version: 1,
  format: '',
  indent: 0,
  direction: 'ltr',
  ...(tag ? { tag } : {}),
})
const payload = await getPayload({ config })
try {
  const opts = { locale: 'zh', depth: 0, overrideAccess: true } as const
  const tenant = await payload.findByID({ ...opts, collection: 'tenants', id: 36 })
  if (tenant.slug !== 'dexin-gujian' || tenant.name !== '德信古建')
    throw new Error('站点身份不匹配。')
  const where = { tenant: { equals: tenant.id } }
  const products = (
    await payload.find({ ...opts, collection: 'products', where, limit: 100, sort: 'sortOrder' })
  ).docs
  const specs = (
    await payload.find({
      ...opts,
      collection: 'product-specifications',
      where: { ...where, localeCode: { equals: 'zh' } },
      limit: 100,
    })
  ).docs
  const rows = products.map((p) => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    summary: p.summary,
    items: specs.find((s) => s.product === p.id)?.items,
  }))
  if (
    rows.length !== 20 ||
    rows.some((r) => !r.items?.length) ||
    products.some((p) => p._status !== 'published')
  )
    throw Error('检查产品和参数')
  const { writeFileSync, readFileSync } = await import('node:fs')
  const dir = process.argv[2]
  const json = JSON.stringify(rows)
  if (process.argv[3] !== '--apply') writeFileSync(dir + '/catalog.json', json)
  else {
    if (readFileSync(dir + '/catalog.json', 'utf8') !== json) throw Error('资料已变化')
    for (const p of products) {
      if (p.datasheet) continue
      const name = 'dexin-selection-' + p.slug + '.pdf'
      const data = readFileSync(dir + '/' + name)
      const existing = (
        await payload.find({
          ...opts,
          collection: 'media',
          where: { ...where, filename: { equals: name } },
          limit: 1,
        })
      ).docs[0]
      const file =
        existing ||
        (await payload.create({
          ...opts,
          collection: 'media',
          data: { tenant: tenant.id, alt: p.title + '选材单' },
          file: { name, data, size: data.length, mimetype: 'application/pdf' },
        }))
      await payload.update({
        ...opts,
        collection: 'products',
        id: p.id,
        context: { disableRevalidate: true },
        data: { datasheet: file.id },
      })
      console.log(p.title, file.url)
    }
    const name = 'dexin-catalog.pdf'
    const data = readFileSync(dir + '/' + name)
    const existing = (
      await payload.find({
        ...opts,
        collection: 'media',
        where: { ...where, filename: { equals: name } },
        limit: 1,
      })
    ).docs[0]
    const file =
      existing ||
      (await payload.create({
        ...opts,
        collection: 'media',
        data: { tenant: tenant.id, alt: '德信古建工程选材手册' },
        file: { name, data, size: data.length, mimetype: 'application/pdf' },
      }))
    const [guide] = (
      await payload.find({
        ...opts,
        collection: 'posts',
        where: { ...where, slug: { equals: 'dexin-material-solutions' } },
        limit: 1,
        draft: true,
      })
    ).docs
    if (!file.url || guide?._status !== 'published') throw Error('请核对选材指南')
    if (!JSON.stringify(guide.content).includes(file.url)) {
      const root = guide.content.root
      const intro = block('paragraph', [
        link('下载德信古建工程选材手册（PDF，20 款产品）', file.url),
        text('　每页一款，含规格、询价要点和项目记录栏。'),
      ])
      await payload.update({
        ...opts,
        collection: 'posts',
        id: guide.id,
        context: { disableRevalidate: true },
        data: {
          content: {
            ...guide.content,
            root: { ...root, children: [intro, ...root.children] },
          } as never,
          _status: 'published',
        },
      })
    }
    console.log(file.url)
  }
} finally {
  await payload.destroy()
}
process.exit(0)
