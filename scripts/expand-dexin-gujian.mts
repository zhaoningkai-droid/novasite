import { readFile } from 'node:fs/promises'
import { getPayload } from 'payload'
import sharp from 'sharp'
import config from '../src/payload.config'
import type { Config } from '../src/payload-types'

const db = new URL(process.env.DATABASE_URL || '')
const app = new URL(process.env.NEXT_PUBLIC_SERVER_URL || '')
const local = ['localhost', '127.0.0.1']
if (process.env.NODE_ENV !== 'production' || !local.includes(db.hostname) ||
    db.port !== '5433' || !local.includes(app.hostname) || app.port !== '3100') {
  throw new Error('仅可为本地德信站点导入资料。')
}
if (!process.argv[2]) throw new Error('请提供企业知识库文本路径。')
const source = await readFile(process.argv[2], 'utf8')
type Collection = keyof Config['collections']
const opts = { locale: 'zh', depth: 0, overrideAccess: true } as const
const plain = (s: string) => s.replace(/\*\*|\x60/g, '').trim()
const points = (s: string) => [...s.matchAll(/^\s*- \*\*(.+?)\*\*：(.*)$/gm)]
  .map(([, label, value]) => ({ label: plain(label), value: plain(value) }))
const richText = (sections: { heading?: string; text: string }[]) => ({
  root: { type: 'root', version: 1, format: '', indent: 0, direction: 'ltr',
    children: sections.flatMap(({ heading, text }) => [
      ...(heading ? [{ type: 'heading', tag: 'h3', version: 1, format: '', indent: 0,
        direction: 'ltr', children: [{ type: 'text', version: 1, text: heading, format: 0,
          detail: 0, mode: 'normal', style: '' }] }] : []),
      { type: 'paragraph', version: 1, format: '', indent: 0, direction: 'ltr',
        children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] },
    ]),
  },
})

const catalog = [
  ['small-grey-tile', 'clay', '传统小青瓦', '传统合瓦，适用于粉墙黛瓦、廊亭和古镇修缮。', 'clay'],
  ['grey-barrel-and-pan-tile', 'clay', '官式青筒板瓦', '筒瓦、板瓦及檐口部件成套供应。', 'clay'],
  ['fish-scale-tile', 'clay', '鱼鳞瓦与异型青瓦', '提供鱼鳞瓦、树叶瓦、平板青瓦及日式和瓦。', 'scale'],
  ['imperial-glazed-tile', 'glazed', '官式高温琉璃筒板瓦', '二样至九样官式规格，支持釉色确认及同色脊件配套。', 'glazed'],
  ['s-profile-glazed-tile', 'glazed', 'S 型与连体琉璃瓦', '单片集成筒、板轮廓，适用于现代仿古坡屋面。', 's-profile'],
  ['wall-coping', 'glazed', '双面琉璃压顶瓦与青瓦墙头帽', '带外挑滴水沿，配套转角、三通、堵头及翘角。'],
  ['ridge-ornaments', 'ridge', '官式大吻、垂兽与戗兽', '提供通体青陶和高温琉璃釉两种材质，支持大型构件分体定制。', 'ridge'],
  ['ridge-figurines-finials', 'ridge', '仙人走兽、宝顶与花脊', '按屋面形制搭配走兽、宝顶及正脊、花脊组件。'],
  ['antique-grey-brick', 'brick', '古建通体青砖', '提供手工砖、机制砖、城墙砖及非标复样。', 'brick'],
  ['courtyard-pavers', 'brick', '古建铺地方砖', '粗面烧结方砖用于室外，澄浆金砖适用于厅堂及室内。'],
  ['brick-veneer', 'brick', '仿古青砖贴面', '提供背面带拉槽的薄片及 90° 一体转角件。', 'brick'],
  ['decorative-brick-carving', 'carving', '中式青砖砖雕', '提供手工精雕及模压精修两种工艺，可来图定制。', 'carving'],
  ['decorative-lattice-window', 'lattice', '镂空古建花窗', '方形、圆形、八角、海棠及扇形花窗可配传统纹样。', 'lattice'],
  ['modular-yingbi', 'carving', '装配式中式影壁墙', '一字、八字、座山影壁，支持传统湿砌和钢龙骨干挂。', 'carving'],
  ['glazed-screen-wall', 'carving', '官式琉璃影壁墙', '九龙壁、牡丹壁及寺庙照壁可按比例深化、分块烧制和预拼编号。'],
  ['stone-carvings', 'accessories', '古建石雕构件', '配套柱础、抱鼓石、护栏望柱、御路石和牌坊石件。', 'stone'],
  ['timber-dougong', 'accessories', '木作斗拱与垂花门构件', '提供实木榫卯与现代仿古材质，支持按节点及尺寸深化。', 'timber'],
  ['metal-roof-tiles', 'resin', '铝合金与纯铜古建瓦', '用于轻钢屋面、高层古建檐口和承重受限的项目。'],
  ['asa-roof-tile', 'resin', 'ASA 合成树脂仿古瓦', '轻量瓦系统，适用于旧房平改坡及乡村风貌改造。', 'resin'],
  ['heritage-custom-accessories', 'accessories', '文保定烧件与屋面辅材', '按残片测绘开模复烧，配套勾缝、挂瓦固定及防水材料。'],
] as const
const productSource = source.split('## 【主表产品详细信息】')[1]?.split('## 【中国六大古建流派选型适配矩阵】')[0] ?? ''
const facts = [...productSource.matchAll(/^#### 序号 (\d+)：[^\n]+\n([\s\S]*?)(?=^#{3,4} |(?![\s\S]))/gm)]
if (facts.length !== catalog.length || facts.some(([, n, block], i) => Number(n) !== i + 1 || !points(block).length)) {
  throw new Error('未能逐一匹配知识库的 20 个产品条目。')
}

const caseUpdates = [
  ['heritage-town', '文物保护与历史街区修缮', '参照项目要求供应手工青砖约180万块、七样及八样筒板瓦与脊件约95万片，并配定制砖雕墀头与青石条石。', '用现场老瓦残片比对泥料和烧成色泽，按确认样供货，项目通过专家组验收。', ['antique-grey-brick', 'grey-barrel-and-pan-tile', 'heritage-custom-accessories']],
  ['northern-temple', '寺庙大殿及配殿屋面', '屋面约6800㎡，使用五样、六样明黄与孔雀蓝琉璃筒板瓦，配1.5米精塑大吻、仙人走兽、花脊及照壁。', '项目批次吸水率实测4.2%，按屋面排版图核对大面用瓦、主脊、垂脊与檐口配件。', ['imperial-glazed-tile', 'ridge-ornaments', 'ridge-figurines-finials', 'glazed-screen-wall']],
  ['garden-hotel', '苏式园林与酒店景观', '配套小青瓦、猫头滴水、鱼鳞瓦、冰裂纹与海棠纹花窗、铺地方砖和长廊斗拱。', '主材与装饰构件统一选色，按亭廊、园墙、铺地分区配货。', ['small-grey-tile', 'fish-scale-tile', 'decorative-lattice-window', 'courtyard-pavers', 'timber-dougong']],
  ['courtyard-estate', '京津冀中式合院群', '为68栋合院配置一字或座山影壁，壁心含松鹤、百福及荷花纹样，并配门罩、墙面砖与青石构件。', '按栋预拼与编号发货，案例记录中单栋装配式影壁安装约3天。', ['modular-yingbi', 'brick-veneer', 'stone-carvings']],
  ['rural-renewal', '华北乡村风貌提升', '为农房及主街配ASA瓦、总长约12公里的墙头帽、青砖贴面，并配置村口约12米砖雕影壁。', '以轻量瓦解决平改坡选材需求，按街巷批次配送，案例资料记录约45天覆盖260余户。', ['asa-roof-tile', 'wall-coping', 'brick-veneer', 'modular-yingbi']],
  ['overseas-architecture', '东南亚及北美中式工程', '配套翡翠绿与明黄琉璃瓦、龙头大吻、走兽及青石抱鼓石，累计整柜出口16柜。', '提供中英文编号安装图、原产地与检验文件，使用防震木箱分批装柜。', ['imperial-glazed-tile', 'ridge-ornaments', 'stone-carvings']],
] as const

const extraFAQs = [
  ['品质与验收', '怎样识别通体洇青青砖和青瓦？', '先看样品断面是否通体青灰，再核对批次、材质和检测资料。敲击或滴水只能做初筛。'],
  ['品质与验收', '青砖墙面为什么会出现白霜？', '可溶盐在水分迁移后析出，可能形成泛碱。选材时可询问砖体可溶盐，并与施工方核对低碱勾缝、防雨和排湿节点。'],
  ['品质与验收', '琉璃瓦有哪些颜色可选？', '常见有明黄、孔雀蓝、翡翠绿、宝石蓝、曜石黑与古铜金。异色项目可凭原件、色卡或残片打样，以封样确认。'],
  ['工艺与选型', '手工砖雕和模压砖雕怎么选？', '手工适合视线较近的影壁心、门楼及文保构件。大批量或需要一致尺寸的工程可选模压精修。'],
  ['工艺与选型', '浮雕做得越深越好吗？', '根据观赏距离、砖体厚度、安装高度与气候选择深度。室外节点还需考虑积水积灰和固定方式。'],
  ['工艺与选型', '楼板或钢结构承重受限该怎么选？', '先由项目设计方核对屋面与楼板荷载，再比较金属瓦、ASA瓦及轻质干挂影壁。'],
  ['工程配套', '青瓦和琉璃瓦每平方米需要多少片？', '用量随瓦件尺寸、搭接与坡面变化。常见200×180毫米小青瓦约80–110片，常规官式筒板瓦可分别估算后再按屋面图复核。'],
  ['工程配套', '瓦片能代替屋面防水层吗？', '瓦层主要负责排水。防水层、通风和固定节点需由项目设计方按基层与使用环境确定。'],
  ['工程配套', '坡度较大或强风地区如何固定瓦件？', '可定制预留钉孔或穿丝孔，具体紧固件及排布由施工设计按抗风和基层条件确定。'],
  ['工程配套', '屋脊配件怎么避免漏订？', '按正脊、垂脊、戗脊分段核对长度、转角与异形件，再将大吻、走兽、勾头及滴水列入同一配货清单。'],
  ['工程配套', '独立影壁需要单独做基础吗？', '由项目设计方根据墙体尺寸、土质、风荷载和安装地点确认基础与锚固。可提供构件尺寸及预拼布置资料供核对。'],
  ['采购与交付', '采购瓦片时除了单片价格还要看什么？', '核对整套主瓦、檐口及脊件数量，并把安装、损耗、备用件、运费和后期维护纳入同一份报价比较。'],
  ['采购与交付', '长途运输如何安排易碎构件？', '按件体大小采用托盘紧固或分件隔垫木箱包装。装车与装柜前核对组件编号，并在合同中确认破损验收与备件处理办法。'],
  ['采购与交付', '是否提供安装资料或技术指导？', '可根据项目协商节点图、编号排版图、远程技术指导及首件试铺支持。现场服务以项目合同为准。'],
  ['采购与交付', '20英尺集装箱大约能装多少完整屋面材料？', '按常见官式琉璃瓦配套重量估算约400–500㎡，实际以产品重量、结构件组合和港口限重核算为准。'],
]

const articles = [
  ['roof-tile-performance', '青瓦与琉璃瓦怎么验收：吸水率、冻融和洇青', '列出采购样品与到货核对时需要检查的三个指标。', 'clay', [
    ['先核对样品和批次', '要求型号、批次及取样方法对应。高寒地区尤其应一起核对吸水率与冻融结果，避免只按颜色和外观选材。'],
    ['看吸水率和冻融条件', '德信官式核心抗冻型号资料列吸水率3%–6%，各规格应以对应报告为准。查看检测中的温度区间、循环次数及裂纹、剥釉等判定。'],
    ['核对通体青灰和铺装效果', '可拿确认样比对断面和自然窑变范围。现场试铺同时核对弧度、搭接和脊件拼合，再按样验收。'],
  ]],
  ['yingbi-shapes-and-motifs', '一字、八字、座山影壁怎么选', '按入口尺度和观看位置选形制，再确定壁心、材质及安装方式。', 'carving', [
    ['先量空间', '一字影壁适合正对门洞及规则庭院。八字影壁向两侧展开，常用于宽空间入口。座山影壁借用厢房山墙，更适合进深有限的院落。'],
    ['再定壁心', '福字、松鹤、荷花等可按庭院主题搭配。交底时注明观看距离、外墙风格、相邻檐口和需要保留的通行宽度。'],
    ['从设计到安装', '提供预留宽高、立面及现场照片后，供应方可出构件排版、预拼编号及安装参考。独立基础与锚固由项目设计方复核。'],
  ]],
  ['roofing-by-architectural-style', '京派、苏徽派和寺庙屋面选瓦指南', '从建筑形制出发搭配主瓦、滴水、屋脊和围墙构件。', 'garden', [
    ['北方官式与京派合院', '常见筒板瓦配勾头、滴水及博古脊。询价时提供瓦样、檐口尺寸、瓦陇数量和脊线图。'],
    ['苏徽派和多雨地区', '小青瓦、马头墙盖顶、花窗和铺地方砖共同形成庭院尺度与色调。重点核对挑檐、转角与滴水收口。'],
    ['寺庙宫观与大型牌楼', '和项目方确认官式样制、釉色与吻兽比例。报价时把异形件、备用件以及装运编号放入同一份清单。'],
  ]],
  ['compare-traditional-and-lightweight-roofs', '青瓦、琉璃瓦、金属瓦与 ASA 瓦如何比较', '用结构荷载、建筑外观、气候条件和工期确定瓦材。', 'glazed', [
    ['烧结青瓦与官式琉璃瓦', '青瓦适合传统灰瓦屋面与修缮，琉璃瓦适合有明确色彩与形制要求的寺庙和牌楼。初选时资料重量范围分别约45–65与55–75千克每平方米。'],
    ['金属瓦与 ASA 瓦', '企业资料中金属瓦约4–7、ASA瓦约5–6千克每平方米。适合在荷载受限项目中作初选，同时核对固定、耐候和收边细节。'],
    ['把候选瓦材放到同一份清单', '比较同一屋面下的主瓦、脊瓦、滴水、钉件、备用件、运输和施工。工程荷载应按系统全部组成复核。'],
  ]],
] as const

const extraMedia = [
  ['stone', '石雕构件选型参考', 'files/石雕/20211127110931896.jpg'],
  ['timber', '传统木亭与木作选型参考', 'images/木亭子/20260920171954052.jpg'],
  ['s-profile', 'S 型瓦轮廓选型参考', 'images/Spanish Roof Tile/20251226135418805.jpg'],
] as const

const payload = await getPayload({ config })
try {
  const tenant = await payload.findByID({ ...opts, collection: 'tenants', id: 36 })
  if (tenant.slug !== 'dexin-gujian' || tenant.name !== '德信古建' || tenant.defaultLocale !== 'zh') {
    throw new Error('站点身份不匹配。')
  }
  const find = async (collection: Collection, field: string, value: string | number) =>
    (await payload.find({ ...opts, collection, limit: 1,
      where: { tenant: { equals: tenant.id }, [field]: { equals: value },
        ...(collection === 'product-specifications' ? { localeCode: { equals: 'zh' } } : {}) } })).docs[0] as any
  const upsert = async (collection: Collection, field: string, value: string | number, data: object) => {
    const item = await find(collection, field, value)
    return item
      ? payload.update({ ...opts, collection, id: item.id, data, context: { disableRevalidate: true } })
      : payload.create({ ...opts, collection, context: { disableRevalidate: true },
        data: { ...data, tenant: tenant.id } as never })
  }
  const pictures = new Map<string, number>()
  for (const key of ['temple','garden','courtyard','glazed','clay','brick','carving','lattice','ridge','resin','scale']) {
    const item = await find('media', 'filename', 'dexin-reference-' + key + '.jpg')
    if (item) pictures.set(key, item.id)
  }
  for (const [key, alt, path] of extraMedia) {
    const filename = 'dexin-reference-' + key + '.jpg'
    let item = await find('media', 'filename', filename)
    if (!item) {
      try {
        const base = 'https://www.sfrooftile.com/templates/www.sfrooftile.com/upload/userfiles/'
        const response = await fetch(base + path.split('/').map(encodeURIComponent).join('/'),
          { signal: AbortSignal.timeout(12000) })
        if (!response.ok) throw new Error(String(response.status))
        const data = await sharp(Buffer.from(await response.arrayBuffer())).rotate()
          .resize({ width: 1200, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer()
        item = await payload.create({ ...opts, collection: 'media',
          data: { tenant: tenant.id, alt: alt + '｜来源 sfrooftile.com' },
          file: { data, name: filename, mimetype: 'image/jpeg', size: data.length } })
      } catch { console.warn('参考图暂不可用：' + key) }
    }
    if (item) pictures.set(key, item.id)
  }
  await upsert('product-categories', 'slug', 'accessories', {
    slug: 'accessories', name: '石雕、木作及文保辅材',
    description: '柱础与抱鼓石、斗拱门窗、非标复样定烧及配套屋面辅材。',
    cover: pictures.get('stone'), sortOrder: 9,
  })
  const ids = new Map<string, number>()
  for (const [i, [slug, family, title, summary, image]] of catalog.entries()) {
    const category = await find('product-categories', 'slug', family)
    const existing = await find('products', 'slug', slug)
    const rows = points(facts[i][2])
    const photo = image ? pictures.get(image) : undefined
    const details = rows.filter(({ label }) => /应用领域|产品描述|主要特点/.test(label))
      .map(({ label, value }) => ({ heading: label === '产品描述' ? '产品结构' : label, text: value }))
    const product = await upsert('products', 'slug', slug, {
      slug, title, summary, category: category.id, keywords: title,
      ...(!existing ? { tags: [{ label: category.name }], featured: false, ...(photo ? { gallery: [photo] } : {}) } : {}),
      sortOrder: i + 1, _status: 'published',
      description: richText([
        { heading: '产品概览', text: summary }, ...details,
        { heading: '询价与打样', text: '请提供项目用途、尺寸、数量、颜色及收货地点。涉及性能、尺寸、颜色和适用标准时，请核对所选型号的检测资料和确认样。' },
        ...((existing?.gallery?.length || photo) ? [{ text: '配图用于材料及用法参考，来源 sfrooftile.com。' }] : []),
      ]),
    })
    ids.set(slug, product.id)
    await upsert('product-specifications', 'product', product.id, {
      product: product.id, localeCode: 'zh', title: title + ' · 选型参数',
      items: rows.filter(({ label }) => !/一句话简介|产品描述|应用领域/.test(label))
        .map(row => ({ ...row, group: '选型参考' })),
    })
  }
  console.log('产品及参数已补齐：' + ids.size)
  for (const [key, heading, supply, delivery, related] of caseUpdates) {
    const slug = 'dexin-' + key
    const record = await find('cases', 'slug', slug)
    if (!record) throw new Error('缺少原案例记录：' + slug)
    await payload.update({ ...opts, collection: 'cases', id: record.id,
      data: { products: related.map(key => ids.get(key)!), content: richText([
        { heading: '工程类型', text: heading }, { heading: '供货与深化', text: supply },
        { heading: '交付记录', text: delivery }, { text: '项目名称按企业案例资料做匿名展示。' },
      ]) as never, _status: 'published' } })
  }
  for (const [index, [category, question, answer]] of extraFAQs.entries()) {
    if (await find('faqs', 'question', question)) continue
    await upsert('faqs', 'question', question, {
      question, category, answer: richText([{ text: answer }]), sortOrder: index + 11, enabled: true,
    })
  }

  const blogCategory = await upsert('categories', 'slug', 'dexin-selection-guides', {
    title: '古建选材指南', slug: 'dexin-selection-guides', sortOrder: 1,
  })
  for (const [slug, title, description, image, sections] of articles) {
    await upsert('posts', 'slug', slug, {
      slug, title, categories: [blogCategory.id], heroImage: pictures.get(image),
      content: richText([...sections.map(([heading,text]) => ({ heading, text })),
        { text: '配图为材料或场景参考，来源 sfrooftile.com。' }]),
      meta: { title, description }, _status: 'published',
    })
  }
  const nav = await find('site-navigation', 'localeCode', 'zh')
  if (nav && !nav.items.some((item: { href: string }) => item.href === '/blog')) {
    const index = nav.items.findIndex((item: { href: string }) => item.href === '/about')
    const items = [...nav.items]
    items.splice(index < 0 ? items.length : index, 0,
      { label: '选材指南', href: '/blog', sortOrder: 35, translationKey: 61003610, children: [] })
    await payload.update({ ...opts, collection: 'site-navigation', id: nav.id,
      context: { navigationStructureSync: true }, data: { items,
        quickLinks: [...(nav.quickLinks || []), { label: '选材指南', href: '/blog' }] } })
  }

  const about = tenant.fixedPages?.about
  if (about) {
    const additions = [
      ['2011–2015｜从青砖青瓦到砖雕影壁', '2011年在邯郸永年创办传统洇青窑，2013年投产琉璃瓦专线，2015年组建砖雕和影壁模具团队。'],
      ['2017–2020｜扩建窑炉并服务海外', '2017年完成生产基地扩建，2019年设立文保修缮供货车间，2020年建立海外项目与出口包装团队。'],
      ['2022年至今｜轻量瓦与工程深化', '扩展金属古建瓦、ASA瓦和干挂影壁，并结合实景展厅、冻融检验及CAD排版提供工程服务。'],
      ['生产与质量控制', '永年生产基地占地约35,000㎡，配有天然气隧道窑、传统还原洇青窑和高温琉璃釉烧窑。可按项目要求沟通尺寸、吸水率和冻融等批次检验资料。'],
      ['确认样品与交付清单', '国内项目可预约到厂选材。修缮项目可寄送砖瓦残片，海外项目可确认编号排版图、易损备件和装箱方式。'],
    ]
    const modules = [...(about.modules || [])]
    for (const [i, [title, description]] of additions.entries()) {
      if (!modules.some(module => module.title === title)) modules.push({ title, description, sortOrder: 10 + i })
    }
    await payload.update({ ...opts, collection: 'tenants', id: tenant.id,
      data: { fixedPages: { about: { ...about, modules } } } })
  }
  console.log('案例、常见问题、选材指南及企业介绍已更新。')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await payload.destroy()
}
process.exit(process.exitCode || 0)
