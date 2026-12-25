import { randomUUID } from 'node:crypto'
import { getPayload } from 'payload'
import sharp from 'sharp'
import config from '../src/payload.config'
import { applyTemplateChange } from '../src/platform/new-templates/change-service'

const db = new URL(process.env.DATABASE_URL || '')
const app = new URL(process.env.NEXT_PUBLIC_SERVER_URL || '')
if (process.env.NODE_ENV !== 'production' ||
  !['127.0.0.1', 'localhost'].includes(db.hostname) || db.port !== '5433' ||
  !['127.0.0.1', 'localhost'].includes(app.hostname) || app.port !== '3100') {
  throw new Error('此导入脚本仅用于本地 NovaSite，不执行数据库迁移。')
}

const reference = 'https://www.sfrooftile.com/templates/www.sfrooftile.com/upload/userfiles/images/'
const assets = [
  ['temple', '寺庙琉璃屋面场景参考', 'building solution/temple/Chinese Temple Green.jpg'],
  ['garden', '苏式园林青瓦屋面场景参考', 'building solution/Chinese Gardens/Suzhou Garden.jpg'],
  ['courtyard', '中式合院屋面场景参考', 'building solution/villa/Villa Roof.jpg'],
  ['glazed', '高温琉璃瓦选型参考', 'Glazed Roof Tiles/Chinese Glazed Roof Tiles/20240307165526073.jpg'],
  ['clay', '传统烧结青瓦选型参考', 'Clay Roof Tiles/Chinese Clay Roof Tiles/20240307165828046.jpg'],
  ['brick', '墙面砖铺贴参考', 'Brick Tiles/20220112181657062.jpg'],
  ['carving', '中式砖雕纹样参考', '砖雕/20170520103041397.jpg'],
  ['lattice', '镂空花窗选型参考', '花窗/20240718160613888.jpg'],
  ['ridge', '琉璃屋脊构件参考', 'Glazed Roof Tiles/Glazed Roof Ridge Decoration/20261106141803294.jpg'],
  ['resin', '轻量化仿古瓦选型参考', '塑料瓦/20261015162411779.png'],
  ['scale', '鱼鳞瓦铺装参考', 'Fish Scale Roof Tiles/20260226151516264.jpg'],
] as const

const families = [
  ['clay', '传统烧结青瓦', '小青瓦、筒板瓦与鱼鳞瓦，适用于古建修缮、院落和园林。'],
  ['glazed', '官式高温琉璃瓦', '明黄、翡翠绿、孔雀蓝等釉色，支持主瓦和脊件成套配货。'],
  ['brick', '古建青砖与贴面', '传统青砖、铺地方砖及贴面砖，可按样品校核色泽和尺寸。'],
  ['carving', '中式砖雕与影壁', '手工精雕、模压砖雕及预拼编号的装配式影壁构件。'],
  ['lattice', '镂空花窗', '冰裂纹、海棠纹等传统纹样，用于园林廊墙与庭院隔景。'],
  ['ridge', '屋脊与吻兽', '正吻、垂兽、滴水及勾头等构件，按屋脊排版配套。'],
  ['resin', '轻量化仿古瓦', '适配旧房平改坡、轻钢结构与承重受限的中式屋檐。'],
] as const

const products = [
  ['small-grey-tile', '传统小青瓦', 'clay', '传统合瓦，适配粉墙黛瓦、廊亭与修缮屋面。', '可按屋面坡度和排水节点安排搭接，配套勾头、猫头滴水和传统脊件。修缮项目可寄送残瓦核对弧度及色泽。'],
  ['grey-barrel-and-pan-tile', '官式青筒板瓦', 'clay', '筒瓦、板瓦及檐口部件配套。', '适用于四合院、祠堂及北方官式屋面。可根据图纸选择七样、八样等规格并拆分异型件清单。'],
  ['fish-scale-tile', '仿古鱼鳞瓦', 'clay', '鱼鳞纹理适合庭院、亭榭及特色屋面。', '依据坡度、檐口尺寸和铺贴方向选择半圆或异形瓦，建议整坡同批选色。', 'scale'],
  ['imperial-glazed-tile', '官式高温琉璃筒板瓦', 'glazed', '提供传统釉色与同色脊件，适用于寺庙、牌楼和文化地标。', '坯体素烧后施矿物釉再烧。支持按项目要求确认样板、釉色、吸水率与冻融检测资料。'],
  ['antique-grey-brick', '古建通体青砖', 'brick', '还原洇青砖，用于传统墙体、院落铺装与文保修缮。', '可配常用八五、九五砖和项目定制砖。砌筑前建议确认色样，并混合拆垛排砖。'],
  ['brick-veneer', '仿古青砖贴面', 'brick', '适用于改造外墙与中式建筑立面。', '先核对基层、铺贴方式与外墙节点，再确定砖片尺寸、纹理及勾缝效果。'],
  ['decorative-brick-carving', '中式青砖砖雕', 'carving', '提供福字、松鹤、荷花等传统纹样。', '依据观看距离、室内外环境和安装位置，可选模压精修或手工雕刻。'],
  ['modular-yingbi', '装配式中式影壁墙', 'carving', '提供一字、八字和座山影壁，可按尺寸与主题设计。', '构件在出厂前试拼并编号。请提供预留宽高、风格和壁心纹样，便于核对构件和安装节点。'],
  ['decorative-lattice-window', '镂空古建花窗', 'lattice', '园林墙面、游廊与中式院落的通透隔景构件。', '可选冰裂纹、海棠纹等形制。定制时请注明开口尺寸、厚度和安装方向。'],
  ['ridge-ornaments', '琉璃屋脊吻兽', 'ridge', '配套正吻、垂兽、走兽和宝顶等屋脊饰件。', '按屋面形制、脊线长度和瓦样排定尺寸和色彩，可根据现场样件进行异形定制。'],
  ['asa-roof-tile', 'ASA 合成树脂仿古瓦', 'resin', '面向旧房平改坡和承重受限的屋面。', '可配同色脊瓦和收边件，询价时请注明荷载限制、屋面坡度和施工地域。'],
] as const

const cases = [
  ['heritage-town', '华北历史文化古镇保护修缮', '文物保护', '按现场原瓦样本校色，配套传统手工青砖、官式青筒板瓦、定制砖雕及青石条石。', '使用原瓦样本核对阶次、曲率与烧成颜色，帮助新配砖瓦融入原建筑。'],
  ['northern-temple', '北方寺院主殿与配殿屋面', '寺庙古建', '配套官式明黄和孔雀蓝琉璃筒板瓦，以及大吻、走兽和琉璃照壁。', '为高寒环境核对所选批次的吸水率和冻融检测，并按屋面排版供应脊饰。'],
  ['garden-hotel', '华东苏式园林文旅酒店', '文旅园林', '统一配齐小青瓦、猫头滴水、鱼鳞瓦、镂空花窗及铺地青砖。', '项目选材兼顾园林廊亭、屋面与庭院，从同批选色到分区域配货统一安排。'],
  ['courtyard-estate', '京津冀中式合院庭院工程', '中式合院', '配套定制一字与座山影壁、砖雕门罩、青砖贴面及青石构件。', '影壁按院落主题选用松鹤、百福图等纹样，出厂预拼编号后按栋交付。'],
  ['rural-renewal', '华北村落仿古风貌改造', '乡村改造', '用轻量化平改坡瓦、围墙帽与青砖贴面统一街巷，并在村口设置砖雕影壁。', '先核对既有屋面承重和新旧收口节点，再确定轻量化材料及集中供货方案。'],
  ['overseas-architecture', '海外寺庙与唐人街牌楼', '海外工程', '成套供应官式琉璃瓦、龙头大吻、屋脊配件及石雕构件。', '配套中英文构件编号图及出口包装，方便当地施工队清点、防护与安装。'],
] as const

const faqs = [
  ['如何获取报价和 CAD 算料？', '请发送建筑平面图、屋面图、立面图或现场照片，并说明项目地点、屋面面积、坡度和材料偏好。我们可核对主瓦、檐口瓦和各类脊件用量。'],
  ['传统青瓦、琉璃瓦和轻质瓦如何选择？', '传统修缮和园林常选烧结青瓦，寺庙和牌楼常选琉璃瓦，承重受限的旧房屋面可考虑轻量化仿古瓦。请结合结构、气候和建筑形制确认。'],
  ['北方工程如何判断瓦材是否适用？', '采购时可索取相应规格和批次的吸水率、冻融检测资料，并核对屋面排水、固定和防水节点。'],
  ['残缺的老瓦、老砖能按原样配做吗？', '可提供实物残片、尺寸图和历史照片，我们核对外形、泥色和釉色，然后打样确认。'],
  ['定制砖雕影壁需要提供什么资料？', '请提供预留宽高、建筑风格和壁心主题。独立影壁还需说明基层与安装条件，以便配合项目团队核对构造。'],
  ['常规材料的交货期如何确认？', '常规现货、批量排产与非标定烧交期不同。请提供产品规格、数量和送货地点，发货时间以报价确认单为准。'],
  ['项目能否先打样和封样？', '可根据材料和工艺提供常规样或定制样。请先确认纹样、颜色、尺寸、用量和接收地点。'],
  ['是否支持海外项目交付？', '支持出口包装、构件编号排版图与单证协助。询价时请提供目的港、预计用量和施工时间。'],
  ['如何控制大面积青砖铺贴色差？', '优先同批生产和封样，收货后可多托混排铺贴。自然窑变属于烧结陶土的正常表现。'],
  ['如何预约看样或到厂考察？', '请联系赵宁凯，电话、微信与 WhatsApp 同号 +86 15130012055。选材展厅位于河北邯郸永年区古建建材文化展销中心。'],
] as const

const companyName = '河北德信仿古建材有限公司'
const profile = companyName + '成立于2011年，生产基地位于河北省邯郸市永年区。德信古建生产青瓦、琉璃瓦、青砖、砖雕、影壁和屋脊配件，为古建修缮、寺庙、园林、合院和海外中式建筑提供选材、来图定制、屋面排版算料和成套供货。'
const illustration = '配图为选型参考，来源 sfrooftile.com。'
const richText = (...paragraphs: string[]) => ({
  root: { type: 'root', version: 1, format: '', indent: 0, direction: 'ltr',
    children: paragraphs.map((text) => ({
      type: 'paragraph', version: 1, format: '', indent: 0, direction: 'ltr',
      children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }],
    })),
  },
})

const payload = await getPayload({ config })
try {
  const opts = { locale: 'zh', depth: 0, overrideAccess: true } as const
  const tenant = await payload.findByID({ ...opts, collection: 'tenants', id: 36, showHiddenFields: true })
  if (tenant.slug !== 'dexin-gujian' || tenant.name !== '德信古建' || tenant.defaultLocale !== 'zh') {
    throw new Error('本地站点身份不匹配，已停止写入。')
  }
  const [template] = (await payload.find({
    ...opts, collection: 'templates', limit: 1,
    where: { key: { equals: 'executive-industrial-pro-v1' }, status: { equals: 'published' } },
  })).docs
  if (!template) throw new Error('指定模板未安装。')

  const find = async (collection: any, field: string, value: string) => (await payload.find({
    ...opts, collection, limit: 1, where: { tenant: { equals: tenant.id }, [field]: { equals: value } },
  })).docs[0] as any
  const add = async (collection: any, field: string, value: string, data: Record<string, unknown>) =>
    await find(collection, field, value) || await payload.create({
      ...opts, collection, data: { tenant: tenant.id, ...data }, context: { navigationStructureSync: true },
    })

  const pictures = new Map<string, { id: number; url: string }>()
  const images = await Promise.all(assets.map(async ([key, title, path]) => {
    const filename = 'dexin-reference-' + key + '.jpg'
    const existing = await find('media', 'filename', filename)
    if (existing) return { key, existing }
    const response = await fetch(reference + path.split('/').map(encodeURIComponent).join('/'), {
      signal: AbortSignal.timeout(20000),
    })
    if (!response.ok) throw new Error('参考图片读取失败：' + key + '，状态 ' + response.status)
    const data = await sharp(Buffer.from(await response.arrayBuffer()))
      .rotate().resize({ width: 1800, withoutEnlargement: true }).jpeg({ quality: 83 }).toBuffer()
    return { key, filename, title, data }
  }))
  for (const file of images) {
    const item = file.existing || await payload.create({
      ...opts, collection: 'media',
      data: { tenant: tenant.id, alt: file.title + '｜来源 sfrooftile.com' },
      file: { data: file.data!, name: file.filename!, mimetype: 'image/jpeg', size: file.data!.length },
    })
    pictures.set(file.key, item)
  }
  const photo = (key: string) => pictures.get(key)!
  console.log('参考图片已就绪：' + pictures.size)

  const categories = new Map<string, number>()
  for (const [index, [slug, name, description]] of families.entries()) {
    const item = await add('product-categories', 'slug', slug, {
      slug, name, description, cover: photo(slug).id, sortOrder: index,
    })
    categories.set(slug, item.id)
  }
  for (const [index, [slug, title, family, summary, description, image]] of products.entries()) {
    await add('products', 'slug', slug, {
      slug, title, category: categories.get(family), summary,
      description: richText(description, illustration),
      keywords: title, tags: [{ label: families.find(([key]) => key === family)![1] }],
      gallery: [photo(image || family).id], featured: index < 8, sortOrder: index, _status: 'published',
    })
  }
  console.log('产品目录已就绪：' + products.length)

  for (const [index, [key, title, industry, summary, details]] of cases.entries()) {
    const slug = 'dexin-' + key
    const category = await add('case-categories', 'slug', slug, { slug, name: industry, sortOrder: index })
    await add('cases', 'slug', slug, {
      slug, title, industry, category: category.id, summary, content: richText(details),
      featured: index < 4, sortOrder: index, _status: 'published',
    })
  }
  for (const [index, [question, answer]] of faqs.entries()) {
    await add('faqs', 'question', question, {
      question, answer: richText(answer), category: '采购与选型', sortOrder: index, enabled: true,
    })
  }
  const links = [
    ['首页', '/'], ['产品中心', '/products'], ['工程案例', '/cases'],
    ['关于我们', '/about'], ['常见问题', '/faqs'], ['联系我们', '/contact'],
  ].map(([label, href], index) => ({ label, href, sortOrder: 60 - index * 10, translationKey: 61003600 + index }))
  await add('site-navigation', 'localeCode', 'zh', {
    title: '德信古建主导航', localeCode: 'zh', items: links,
    quickLinks: links.slice(1).map(({ label, href }) => ({ label, href })),
    footerIntro: '德信古建｜青瓦、琉璃瓦、砖雕与影壁墙成套供应',
  })

  const title = '青瓦、琉璃瓦与中式砖雕'
  const description = '从传统瓦作到定制影壁，提供 CAD 算料、样品确认与成套供货。画面为建筑用材参考。'
  await payload.update({
    ...opts, collection: 'tenants', id: tenant.id,
    data: {
      branding: { ...tenant.branding, companyName, headerText: '德信古建',
        tagline: '古建砖瓦与构件制造商', heroImageURL: photo('temple').url,
        mobileHeroImageURL: photo('temple').url, navigationBannerURL: photo('garden').url,
      },
      contact: { ...tenant.contact, phone: '+86 15130012055', whatsapp: '+8615130012055',
        email: 'zhaomingkai@gmail.com', address: '河北省邯郸市永年区古建砖瓦产业园',
      },
      seo: { ...tenant.seo, titleSuffix: '德信古建', defaultDescription: profile },
      fixedPages: {
        ...tenant.fixedPages,
        homepage: {
          heroEyebrow: '河北 · 邯郸 · 永年', heroTitle: title, heroDescription: description,
          banners: [
            ['temple', title, description, '/products'],
            ['garden', '传统青瓦与文保修缮', '按样选色与配件算料，供应古镇和园林工程。画面为场景参考。', '/cases'],
            ['courtyard', '中式合院与庭院构件', '青砖、花窗、砖雕和影壁按图定制。画面为场景参考。', '/contact'],
          ].map(([key, title, description, linkURL], sortOrder) => ({
            title, description, linkURL, linkType: 'internal', sortOrder,
            desktopImage: photo(key).url, mobileImage: photo(key).url,
          })),
          companyIntroTitle: '关于德信古建', companyIntro: profile,
          showCompanyIntro: true, showStrength: true, showCases: true,
          showFeaturedProducts: true, showNews: false, showVideo: false,
          strengthItems: [
            { value: '2011', unit: '年', label: '企业成立', sortOrder: 1 },
            { value: '35,000', unit: '㎡', label: '生产基地', sortOrder: 2 },
            { value: '180', unit: '人', label: '制造与服务团队', sortOrder: 3 },
            { value: '40+', unit: '个', label: '覆盖国家和地区', sortOrder: 4 },
          ],
          showInquiryForm: true, inquiryTitle: '提交图纸，获取选材和报价',
          inquiryDescription: '请注明项目地点、屋面面积或构件尺寸，以及计划交货日期。',
          executiveHome: {
            introBackground: photo('garden').id, introOverlay: 0.65, introButtonLabel: '了解德信古建',
            advantagesEnabled: true, advantagesTitle: '从选材到工地交付',
            advantages: [
              ['drawing', 'CAD 深化算料', '按图核对屋面主瓦、檐口瓦与异型脊件的规格和用量。'],
              ['material', '源头窑厂生产', '支持传统还原洇青、高温釉烧与烧制砖雕。'],
              ['custom', '来图来样定制', '支持老砖老瓦复样、砖雕纹样和影壁组件预拼。'],
              ['support', '出口包装与配货', '提供构件编号、木箱包装及中英文排版说明。'],
            ].map(([icon, title, description], sortOrder) => ({ icon, title, description, sortOrder })),
            marksEnabled: false, certificatesEnabled: false,
            strengthTitle: '生产与交付', categoriesTitle: '按品类选材', productsTitle: '推荐产品',
            casesTitle: '工程案例', faqEnabled: true, faqTitle: '采购与工程常见问题', faqLimit: 6,
            caseCTATitle: '为您的工程核对用材', caseCTADescription: '发来图纸或现场照片，沟通材料和配件。', caseCTAButton: '联系项目顾问',
            productCTATitle: '需要报价或材料样品？', productCTADescription: '提供规格和数量，获取对应的配套建议。', productCTAButton: '获取项目报价',
          },
        },
        about: {
          title: '关于德信古建', intro: profile, showStrength: true,
          modules: [
            { title: '在永年生产古建砖瓦', description: '从陶土制坯到传统还原洇青及琉璃釉烧，覆盖青瓦、青砖和官式琉璃构件。', sortOrder: 1 },
            { title: '按工程图纸定制', description: '支持修缮砖瓦复样、砖雕影壁预拼、屋面 CAD 排版和脊件清单核对。', sortOrder: 2 },
            { title: '国内工程与出口交付', description: '国内可配套工地发运，海外项目可提供构件编号、包装和单证协助。', sortOrder: 3 },
          ],
        },
        contactPage: { title: '联系德信古建', intro: '项目联系人赵宁凯。电话、微信及 WhatsApp 同号 +86 15130012055。图纸可发送至 zhaomingkai@gmail.com。展厅位于河北省邯郸市永年区古建建材文化展销中心。', showInquiryForm: true },
        footer: { intro: '德信古建｜传统青瓦、官式琉璃瓦、砖雕与影壁墙。部分配图用于展示材料与建筑场景，来源 sfrooftile.com。' },
      },
    },
  })

  if (tenant.selectedTemplate !== template.id) {
    const [actor] = (await payload.find({
      ...opts, collection: 'users', limit: 1, where: { roles: { contains: 'super-admin' } },
    })).docs
    if (!actor) throw new Error('未找到本地平台管理员，无法写入模板应用记录。')
    const result = await applyTemplateChange({
      payload, tenantID: tenant.id, user: actor,
      input: { operation: 'apply', expectedRevision: tenant.templateRevision ?? 0,
        templateId: template.id, idempotencyKey: randomUUID() },
    })
    console.log('模板已应用，修订 ' + result.tenantRevision)
  }
  console.log('德信古建内容已导入。')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await payload.destroy()
}
process.exit(process.exitCode || 0)
