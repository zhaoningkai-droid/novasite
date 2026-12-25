import { getPayload } from 'payload'
import sharp from 'sharp'
import config from '../src/payload.config'

const db = new URL(process.env.DATABASE_URL || '')
const origin = new URL(process.env.NEXT_PUBLIC_SERVER_URL || '')
const local = ['localhost', '127.0.0.1']
if (process.env.NODE_ENV !== 'production' || !local.includes(db.hostname) ||
    db.port !== '5433' || !local.includes(origin.hostname) || origin.port !== '3100') {
  throw new Error('此脚本仅用于本地 NovaSite。')
}

const prefix = '/s/dexin-gujian/zh'
const text = (value: string) => ({ type: 'text', version: 1, text: value, format: 0,
  detail: 0, mode: 'normal', style: '' })
const link = (title: string, url: string) => ({ type: 'link', version: 3, format: '', indent: 0,
  direction: 'ltr', fields: { linkType: 'custom', url, newTab: false }, children: [text(title)] })
const block = (type: string, children: unknown[], tag?: string) => ({
  type, children, version: 1, format: '', indent: 0, direction: 'ltr', ...(tag ? { tag } : {}),
})
type Section = readonly [title: string, copy: string, linkTitle?: string, path?: string]
const article = (sections: readonly Section[]) => ({ root: block('root', sections.flatMap(
  ([title, copy, linkTitle, path]) => [
    block('heading', [text(title)], 'h2'),
    block('paragraph', [text(copy), ...(linkTitle && path ? [text(' '), link(linkTitle, path)] : [])]),
  ],
)) })
const solutions: readonly Section[] = [
  ['京派与晋派｜四合院、祠堂与城门楼', '屋面可配官式青筒板瓦、勾头、滴水与传统脊件。墙身优先核对八五或九五青砖和既有缝宽，入口可配墀头砖雕及青砖影壁。严寒地区先核对选定批次的冻融资料。', '查看官式青筒板瓦', prefix + '/products/grey-barrel-and-pan-tile'],
  ['苏派与徽派｜园林、古镇与马头墙', '小青瓦、漏窗和防滑方砖可成套选配。多雨项目先明确滴水、墙帽转角及泛水节点，再按坡面和围墙分段下单。', '查看小青瓦', prefix + '/products/small-grey-tile'],
  ['寺庙、宫观与牌楼｜官式琉璃屋面', '按设计确认筒板瓦样制、釉色和屋脊尺度，配套大吻、垂兽、走兽与滴水。不同坡面应分别提供脊线长度及檐口尺寸。', '查看官式琉璃瓦', prefix + '/products/imperial-glazed-tile'],
  ['新中式合院与精品酒店｜庭院和立面', '可将鱼鳞瓦或异型青瓦与青砖贴面、花窗和装配式影壁搭配。影壁定制应先明确门宽、壁心图案与基础条件。', '查看装配式影壁', prefix + '/products/modular-yingbi'],
  ['街区旧改和乡村风貌提升｜轻量屋面', '既有结构先核对承重、排水与收边。可按项目选用轻量仿古瓦、双面墙头帽和青砖贴面，分街段安排配货。', '查看轻量化屋面材料', prefix + '/products?category=resin'],
  ['海外寺庙、牌楼与中式园林｜成套出口', '订货前确认主瓦样板、异形件编号、易损备件及目的港。装柜前按箱核对产品清单、编号排版图和包装方式。', '查看海外工程案例', prefix + '/cases/dexin-overseas-architecture'],
]

const serviceNotes = [
  { slug: 'dexin-drawing-and-sample-checklist', title: '来图询价与到厂看样，需要准备哪些资料',
    summary: '屋面图、影壁尺寸、样品和送货地点如何准备，一次讲清。', cover: 'clay',
    sections: [
      ['瓦作工程', '请提供屋面平面图、立面或剖面，注明坡度、主脊和垂脊长度、檐口尺寸、项目地点与预计交期。没有 CAD 时可先发清晰照片和手绘尺寸。'],
      ['砖雕、影壁与文保修缮', '提供开口宽高、安装位置、纹样偏好或残件实物。需要按旧砖瓦复样时，附断面、正反面和比例尺照片可加快判断。'],
      ['询价与看样', '在询盘中填写基本项目资料，CAD、照片和材料清单可随邮件发给赵宁凯。到厂看样前请联系确认展厅时间。', '联系德信古建', prefix + '/contact'],
    ] as Section[] },
  { slug: 'dexin-export-packing-checklist', title: '海外古建项目的编号、备件与装箱清单',
    summary: '从封样和清点到装柜，整理常用的出口交付资料。', cover: 'courtyard',
    sections: [
      ['订货阶段', '请提供项目所在国家、目的港、屋面图或预估面积、颜色与交货要求。先封样，再按型号核定各坡面和脊线的用量。'],
      ['备件和编号', '复杂脊件建议按安装位置编号。易损备件比例按零部件种类、可替换性和跨境补货时间商定。'],
      ['装箱和交付', '核对实物、箱号、装箱单、编号图和随货文件。需提供木箱包装或英文文件时请在报价阶段明确。', '查看出口案例', prefix + '/cases/dexin-overseas-architecture'],
    ] as Section[] },
]

const payload = await getPayload({ config })
try {
  const opts = { locale: 'zh', depth: 0, overrideAccess: true } as const
  const tenant = await payload.findByID({ ...opts, collection: 'tenants', id: 36 })
  if (tenant.slug !== 'dexin-gujian' || tenant.name !== '德信古建') throw new Error('站点身份不匹配。')
  const scope = (field: string, value: string) => ({
    tenant: { equals: tenant.id }, [field]: { equals: value },
  })
  const media = async (filename: string) => (await payload.find({ ...opts, collection: 'media', limit: 1,
    where: scope('filename', filename) })).docs[0]
  const ref = (key: string) => media('dexin-reference-' + key + '.jpg')
  const [cat] = (await payload.find({ ...opts, collection: 'categories', limit: 1,
    where: scope('slug', 'dexin-selection-guides') })).docs
  if (!cat) throw new Error('缺少德信选材指南分类。')
  const guideSlug = 'dexin-material-solutions'
  const [existingGuide] = (await payload.find({ ...opts, collection: 'posts', limit: 1,
    where: scope('slug', guideSlug) })).docs
  if (!existingGuide) {
    const image = await ref('garden')
    await payload.create({ ...opts, collection: 'posts', context: { disableRevalidate: true },
      data: { tenant: tenant.id, slug: guideSlug, title: '古建工程选材方案｜从六类场景确定材料组合',
        heroImage: image?.id, categories: [cat.id], _status: 'published',
        meta: { title: '六类古建工程选材方案', description: '汇总京晋、苏徽、官式寺庙、中式合院、旧改和出口项目的配套选材建议。' },
        content: article([...solutions, ['获取项目清单', '材料和构件数量以 CAD 图、现场尺寸和封样为准。本文配图为园林应用参考，来源 sfrooftile.com。', '提交图纸信息', prefix + '/contact']]) as never } })
  }
  const [existingNewsCategory] = (await payload.find({ ...opts, collection: 'news-categories', limit: 1,
    where: scope('slug', 'dexin-service-notes') })).docs
  const newsCategory = existingNewsCategory || await payload.create({
    ...opts, collection: 'news-categories',
    data: { tenant: tenant.id, slug: 'dexin-service-notes', name: '采购与交付', sortOrder: 1 },
  })
  for (const [i, note] of serviceNotes.entries()) {
    const [existing] = (await payload.find({ ...opts, collection: 'news', limit: 1,
      where: scope('slug', note.slug) })).docs
    if (existing) continue
    const image = await ref(note.cover)
    await payload.create({ ...opts, collection: 'news',
      data: { tenant: tenant.id, slug: note.slug, title: note.title, summary: note.summary,
        cover: image?.id, category: newsCategory.id, featured: true, sortOrder: i + 1,
        content: article([...note.sections, ['图片说明', '封面为选材场景参考，来源 sfrooftile.com。']]) as never,
        meta: { title: note.title, description: note.summary }, _status: 'published' } })
  }

  const iconFile = 'dexin-site-icon.png'
  let icon = await media(iconFile)
  if (!icon) {
    const data = await sharp(Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="18" fill="#123443"/><g fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="5"><path d="M18 43c14-2 24-9 30-19 6 10 16 17 30 19M23 52h50M31 53v20m34-20v20M25 74h46"/></g></svg>',
    )).png().toBuffer()
    icon = await payload.create({ ...opts, collection: 'media', data: { tenant: tenant.id, alt: '德信古建网站图标' },
      file: { name: iconFile, data, size: data.length, mimetype: 'image/png' } })
  }
  const [nav] = (await payload.find({ ...opts, collection: 'site-navigation', limit: 1,
    where: scope('localeCode', 'zh') })).docs
  if (nav) {
    const items = [...(nav.items || [])]
    const blog = items.find(item => item.href === '/blog')
    const guideLink = { label: '工程选材方案', href: '/blog/' + guideSlug }
    const newsLink = { label: '采购与交付', href: '/news' }
    if (blog) {
      const children = [...(blog.children || [])]
      for (const item of [guideLink, newsLink]) {
        if (!children.some(child => child.href === item.href)) children.push(item)
      }
      blog.children = children
    }
    await payload.update({ ...opts, collection: 'site-navigation', id: nav.id,
      context: { navigationStructureSync: true }, data: { items } })
  }
  const h = tenant.fixedPages?.homepage
  const bannerRows = Array.isArray(h?.banners) ? h.banners : []
  const updatedBanners = bannerRows.map((banner, i) =>
    i === 1 ? { ...banner, linkType: 'internal', linkURL: '/blog/' + guideSlug } : banner)
  await payload.update({ ...opts, collection: 'tenants', id: tenant.id,
    data: { branding: { ...tenant.branding, favicon: tenant.branding.favicon || icon.id },
      fixedPages: { ...tenant.fixedPages,
        homepage: { ...h, banners: updatedBanners,
          showNews: true, featuredNewsCategory: newsCategory.id,
          inquiryDescription: '请填写项目地点、屋面面积或构件尺寸，以及计划交货日期。CAD 图纸、现场照片与清单可随邮件发送。',
          executiveHome: { ...h?.executiveHome, newsTitle: '采购与交付指南' } },
        contactPage: { ...tenant.fixedPages?.contactPage, showInquiryForm: true,
          intro: '项目联系人赵宁凯，手机、微信与 WhatsApp 同号。来图询价请注明项目地点、规格或面积、数量和交期；CAD 图纸、现场照片和清单请以邮件附件发送。到厂选材请提前联系，展厅位于河北省邯郸市永年区古建建材文化展销中心。' },
      } },
  })
  console.log('已更新选材方案、采购与交付资讯、询价说明和站点图标。')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await payload.destroy()
}
process.exit(process.exitCode || 0)
