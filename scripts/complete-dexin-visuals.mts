import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getPayload } from 'payload'
import sharp from 'sharp'
import config from '../src/payload.config'

const db = new URL(process.env.DATABASE_URL || '')
const app = new URL(process.env.NEXT_PUBLIC_SERVER_URL || '')
const hosts = ['localhost', '127.0.0.1']
if (process.env.NODE_ENV !== 'production' || !hosts.includes(db.hostname) ||
    db.port !== '5433' || !hosts.includes(app.hostname) || app.port !== '3100') {
  throw new Error('仅可写入本地德信站点。')
}

const sf = 'https://www.sfrooftile.com'
const photos = sf + '/templates/www.sfrooftile.com/upload/userfiles/images/'
const metalSource = 'https://www.worthwillal.com.cn/products/aluminum_antique_tile.html'
const assets = [
  ['wall-coping', '民居墙脊瓦作与收边外观参考', '20170615122642703.jpg', sf + '/news_show/5634.html'],
  ['finials', '官式屋脊走兽排列与屋角瓦作参考', 'blogs/20161013110831416.png', sf + '/news_show/13594.html'],
  ['pavers', '传统庭院地面方砖铺装参考', 'blogs/20221028093734130.jpg', sf + '/news_show/13202.html'],
  ['glazed-screen', '官式琉璃九龙壁形制参考', 'blogs/20221028093814797.jpg', sf + '/news_show/13202.html'],
  ['metal-tile', '铝合金仿古瓦当两种常见外观参考',
    'https://www.worthwillal.com.cn/wp-content/uploads/2026/07/178356119477802.jpg', metalSource],
  ['heritage-roofs', '传统街巷屋面与墙体修缮场景参考', 'blogs/20190530175718317.jpg', sf + '/news_show/11665.html'],
  ['village-roofs', '粉墙黛瓦民居群的风貌参考', '20170615122309117.jpg', sf + '/news_show/5634.html'],
  ['overseas-pavilion', '海外园亭屋面场景参考', 'cases/case/20260625143053212.jpg', sf + '/case_show/17425.html'],
] as const

const productImages = [
  ['wall-coping', 'wall-coping', '图为传统墙脊瓦作参考，具体压顶件外形以选定规格和样品为准。'],
  ['ridge-figurines-finials', 'finials', '图为官式走兽布置参考，宝顶、走兽及花脊可按屋面图选型。'],
  ['courtyard-pavers', 'pavers', '图为庭院地面方砖铺装参考，用于比较砖缝和整体铺排效果。'],
  ['glazed-screen-wall', 'glazed-screen', '图为九龙壁形制参考，影壁尺寸、纹样及釉色按项目图纸定制。'],
  ['metal-roof-tiles', 'metal-tile', '图为第三方铝合金仿古瓦当外观参考。铜瓦的表面处理和色样需另行确认。'],
  ['heritage-custom-accessories', 'heritage-roofs', '图为文保及仿古屋面的应用场景参考。配做规格需结合原构件残片或测绘图。'],
] as const

const caseImages = [
  ['dexin-heritage-town', 'heritage-roofs', sf + '/news_show/11665.html'],
  ['dexin-northern-temple', 'temple', sf + '/products_list/630.html'],
  ['dexin-garden-hotel', 'garden', sf + '/products_list/629.html'],
  ['dexin-courtyard-estate', 'courtyard', sf + '/products_list/627.html'],
  ['dexin-rural-renewal', 'village-roofs', sf + '/news_show/5634.html'],
  ['dexin-overseas-architecture', 'overseas-pavilion', sf + '/case_show/17425.html'],
] as const

type Rich = { root: { children: any[] } }
const opts = { locale: 'zh', depth: 0, overrideAccess: true } as const
const txt = (text: string) => ({ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' })
const paragraph = (children: unknown[]) => ({
  type: 'paragraph', version: 1, format: '', indent: 0, direction: 'ltr', children,
})
const link = (url: string, title: string, newTab = false) => ({
  type: 'link', version: 3, format: '', indent: 0, direction: 'ltr',
  fields: { linkType: 'custom', url, newTab }, children: [txt(title)],
})

function withNotes(content: Rich, note: string, source: string, materials: { url: string; title: string }[] = []) {
  const marker = '配图说明｜'
  const existing = content.root.children.findIndex(node => node.children?.[0]?.text?.startsWith(marker))
  const children = existing >= 0 ? content.root.children.slice(0, existing) : [...content.root.children]
  children.push(paragraph([txt(marker + note + ' '), link(source, '查看图片来源', true)]))
  if (materials.length) {
    children.push(paragraph([txt('案例所用材料')]))
    children.push(...materials.map(item => paragraph([link(item.url, item.title)])))
  }
  return { root: { ...content.root, children } }
}

const payload = await getPayload({ config })
try {
  const tenant = await payload.findByID({ ...opts, collection: 'tenants', id: 36 })
  const template = typeof tenant.selectedTemplate === 'number'
    ? await payload.findByID({ ...opts, collection: 'templates', id: tenant.selectedTemplate })
    : tenant.selectedTemplate
  if (tenant.slug !== 'dexin-gujian' || tenant.name !== '德信古建' ||
    template?.key !== 'executive-industrial-pro-v1') throw new Error('站点或模板不匹配。')

  const where = (field: string, value: string) => ({
    tenant: { equals: tenant.id }, [field]: { equals: value },
  })
  const findMedia = async (key: string) => (await payload.find({
    ...opts, collection: 'media', limit: 1, where: where('filename', 'dexin-reference-' + key + '.jpg'),
  })).docs[0]
  const prepared = await Promise.all(assets.map(async ([key, alt, path, source]) => {
    const existing = await findMedia(key)
    if (existing) return { key, alt, source, existing }
    const localPhotos = process.argv[2]
    const bytes = await (async () => {
      if (localPhotos) return readFile(join(localPhotos, key))
      const response = await fetch(path.startsWith('https://') ? path : photos + path, {
        signal: AbortSignal.timeout(30000),
      })
      if (!response.ok) throw new Error('无法读取参考图 ' + key + ' HTTP ' + response.status)
      return Buffer.from(await response.arrayBuffer())
    })()
    const data = await sharp(bytes).rotate()
      .resize({ width: 1500, withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()
    return { key, alt, source, data }
  }))
  const media = new Map<string, number>()
  const sources = new Map<string, string>()
  for (const item of prepared) {
    const current = item.existing || await payload.create({
      ...opts, collection: 'media',
      data: { tenant: tenant.id, alt: item.alt + '｜图片来源 ' + new URL(item.source).hostname },
      file: { name: 'dexin-reference-' + item.key + '.jpg', data: item.data!,
        size: item.data!.length, mimetype: 'image/jpeg' },
    })
    media.set(item.key, current.id)
    sources.set(item.key, item.source)
  }
  for (const key of ['temple', 'garden', 'courtyard']) {
    const item = await findMedia(key)
    if (!item) throw new Error('缺少现有场景参考图：' + key)
    media.set(key, item.id)
  }

  const allProducts = (await payload.find({
    ...opts, collection: 'products', limit: 100,
    where: { tenant: { equals: tenant.id }, _status: { equals: 'published' } },
  })).docs
  const bySlug = new Map(allProducts.map(item => [item.slug, item]))
  const byId = new Map(allProducts.map(item => [item.id, item]))
  for (const [slug, key, note] of productImages) {
    const item = bySlug.get(slug)
    if (!item) throw new Error('缺少对应产品：' + slug)
    if (item.gallery?.length) continue
    await payload.update({
      ...opts, collection: 'products', id: item.id,
      data: { gallery: [media.get(key)!],
        description: withNotes(item.description, note, sources.get(key)!) as never, _status: 'published' },
    })
  }

  for (const [slug, key, source] of caseImages) {
    const [item] = (await payload.find({
      ...opts, collection: 'cases', limit: 1, where: where('slug', slug),
    })).docs
    if (!item) throw new Error('缺少对应案例：' + slug)
    const outdatedSource = key === 'overseas-pavilion' &&
      JSON.stringify(item.content).includes('/case_show/17434.html')
    if (item.cover && !outdatedSource) continue
    const materials = (item.products ?? []).flatMap(product => {
      const p = byId.get(typeof product === 'number' ? product : product.id)
      return p ? [{ title: p.title, url: '/s/dexin-gujian/zh/products/' + encodeURIComponent(p.slug) }] : []
    })
    await payload.update({
      ...opts, collection: 'cases', id: item.id,
      data: { cover: media.get(key)!, summary: item.summary.endsWith('（配图为同类场景参考）')
        ? item.summary : item.summary + '（配图为同类场景参考）',
        content: withNotes(item.content, '封面是第三方同类场景参考，与本案例的工程现场不同。', source, materials) as never,
        _status: 'published' },
    })
  }
  console.log('已补齐 6 个产品图库和 6 个案例封面、来源说明及用材链接。')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await payload.destroy()
}
process.exit(process.exitCode || 0)
