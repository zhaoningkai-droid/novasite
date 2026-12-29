import Link from 'next/link'
import {
  ArrowDown,
  ArrowUpRight,
  Award,
  Check,
  Globe,
  Layers3,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react'
import { OFFERS, type OfferId } from '@/platform/commercial/offers'
import { publicCatalog } from '@/platform/commercial/catalog-public'
import { CopyButton } from '@/platform/components/Commercial/CopyButton'
import { ShowcaseTemplateGrid, type ShowcaseTemplateCard } from './ShowcaseTemplateGrid'

type ExternalTemplateItem = {
  code: string
  display_name: string
  category: string
  url: string
  cover: string
  summary: string
}

const CLIENT_BUILTIN_OVERRIDES: Record<
  string,
  { display_name: string; category: string; summary: string }
> = {
  '005': {
    display_name: '智能农业与科技设备官网',
    category: '科技设备',
    summary: '蓝白科技视觉，突出产品方案、技术参数与经销商转化，适合智能设备与自动化企业。',
  },
  '003': {
    display_name: '古建建材与工程方案官网',
    category: '建筑材料',
    summary: '沉稳商务工业风格，完整呈现建材产品系列、工程案例与选材指南，适合建材与工程企业。',
  },
  '011': {
    display_name: '轻工定制与画册展示官网',
    category: '玩具礼品',
    summary: '温润画册式排版，注重产品质感、定制流程与品牌故事，适合轻工制造、礼品与消费品工厂。',
  },
  '012': {
    display_name: '高端品牌全屏视觉官网',
    category: '玩具礼品',
    summary: '沉浸式全屏首屏与现代动效交互，强化品牌格调与视觉冲击力，适合出海品牌与创意企业。',
  },
}

const EXTERNAL_TEMPLATES: ExternalTemplateItem[] = [
  { code: '575', display_name: '室内家居设计模板', category: '家居装饰', url: 'http://zh.preview.default3.temp.o668.com/', cover: '/images/showcase-external/575.webp', summary: '室内家居与软装设计展示，图文排版清晰，支持快速替换品牌与案例。' },
  { code: '705', display_name: '电源设备外贸网站模板', category: '电气设备', url: 'http://zh.preview.default2.temp.o668.com/', cover: '/images/showcase-external/705.webp', summary: '电源、变压器与电气设备外贸官网布局，突出产品参数与询盘转化。' },
  { code: '571', display_name: '汽车零配件五金机械模板', category: '汽车配件', url: 'http://zh.preview.k571.temp.o668.com/', cover: '/images/showcase-external/571.webp', summary: '面向汽配、五金与机械制造企业，支持多分类产品目录展示。' },
  { code: '710', display_name: '通用机械设备网站模板', category: '机械设备', url: 'http://zh.preview.k710.temp.o668.com/', cover: '/images/showcase-external/710.webp', summary: '通用工业与机械设备企业官网，清晰呈现设备实力与工程应用。' },
  { code: '655', display_name: '光伏测试仪网站模板', category: '新能源', url: 'http://zh.preview.k655.temp.o668.com/', cover: '/images/showcase-external/655.webp', summary: '光伏检测与新能源仪器行业模板，适合技术型设备与测试方案展示。' },
  { code: '715', display_name: 'PE包装袋网站模板', category: '包装材料', url: 'http://zh.preview.default1.temp.o668.com/', cover: '/images/showcase-external/715.webp', summary: '塑料包装、PE袋及印刷包装工厂官网，突出定制规格与批量供货能力。' },
  { code: 'k717', display_name: '仪表电气模板', category: '电气设备', url: 'http://zh.preview.k717.temp.o668.com/', cover: '/images/showcase-external/k717.webp', summary: '仪器仪表与自动化电气官网，结构严谨，便于展示技术规格与认证。' },
  { code: 'k608', display_name: '日用百货模板', category: '日用百货', url: 'http://zh.preview.k608.temp.o668.com/', cover: '/images/showcase-external/k608.webp', summary: '日用百货与消费品贸易模板，视觉清爽，适合多 SKU 产品陈列。' },
  { code: '535', display_name: '酒店床上用品英文外贸模板', category: '家纺酒店', url: 'http://zh.preview.k535.temp.o668.com/', cover: '/images/showcase-external/535.webp', summary: '酒店布草、床上用品与家纺外贸独立站风格，质感雅致。' },
  { code: 'k692', display_name: '门业门窗模板', category: '建筑材料', url: 'http://zh.preview.k692.temp.o668.com/', cover: '/images/showcase-external/k692.webp', summary: '系统门窗、入户门与建材企业模板，突出实景案例与工艺细节。' },
  { code: 'k672', display_name: '节能技术设备模板', category: '新能源', url: 'http://zh.preview.k672.temp.o668.com/', cover: '/images/showcase-external/k672.webp', summary: '节能环保与工业热能设备展示站，适合方案型企业获客。' },
  { code: 'k520', display_name: '企业产品展示模板', category: '通用企业', url: 'http://zh.preview.k520.temp.o668.com/', cover: '/images/showcase-external/k520.webp', summary: '通用型企业产品展示官网，布局均衡，适配多数制造与贸易行业。' },
  { code: 'k712', display_name: '环保企业模板', category: '环保节能', url: 'http://zh.preview.k712.temp.o668.com/', cover: '/images/showcase-external/k712.webp', summary: '环保治理、水处理与清洁技术企业官网，绿色科技风格。' },
  { code: 'k675', display_name: '数控车床模板', category: '机械设备', url: 'http://zh.preview.k675.temp.o668.com/', cover: '/images/showcase-external/k675.webp', summary: 'CNC 数控机床与精密加工设备官网，凸显工业制造实力。' },
  { code: '704', display_name: '汽配汽车轮胎模板', category: '汽车配件', url: 'http://zh.preview.k704.temp.o668.com/', cover: '/images/showcase-external/704.webp', summary: '汽车轮胎、轮毂及汽配出口模板，支持按型号与系列清晰归类。' },
  { code: 'k635', display_name: '破碎机模板', category: '机械设备', url: 'http://zh.preview.k635.temp.o668.com/', cover: '/images/showcase-external/k635.webp', summary: '矿山机械、破碎机与重工设备展示模板，大气稳重。' },
  { code: 'k607', display_name: '家具生产企业模板', category: '家居装饰', url: 'http://zh.preview.k607.temp.o668.com/', cover: '/images/showcase-external/k607.webp', summary: '定制家具、办公/民用家具工厂官网，注重空间实拍与系列感。' },
  { code: '714', display_name: '精选行业模板 714', category: '通用企业', url: 'http://zh.preview.k714.temp.o668.com/', cover: '/images/showcase-external/714.webp', summary: '现代简约企业官网布局，适合品牌展示与外贸产品推广。' },
  { code: '247', display_name: '精选行业模板 247', category: '通用企业', url: 'http://zh.preview.k274.temp.o668.com/', cover: '/images/showcase-external/247.webp', summary: '经典企业展示站模板，结构清晰，支持快速替换图文与多语言。' },
  { code: 'default', display_name: '经典通用企业默认模板', category: '通用企业', url: 'http://zh.preview.default.temp.o668.com/', cover: '/images/showcase-external/default.webp', summary: '百搭企业官网标准框架，适合各行业快速上线与产品询盘。' },
  { code: '721', display_name: '精选行业模板 721', category: '通用企业', url: 'http://zh.preview.k721.temp.o668.com/', cover: '/images/showcase-external/721.webp', summary: '商务感企业独立站模板，产品与公司实力模块齐全。' },
]

type PackageItem = {
  key: string
  badge: string
  title: string
  offerId: OfferId
  featured?: boolean
  summary: string
  features: string[]
}

const FEATURED_CLIENT_CODES = ['003', '005', '011', '012', '710', '655', '575', '705']

const ADVANTAGES = [
  {
    icon: 'globe',
    title: '中文后台 · 一键多语维护',
    desc: '全部整站含中文独立管理账号，日常上新、改图不收代操作费；标准及以上支持多语维护与翻译协助。',
  },
  {
    icon: 'shield',
    title: '首年全包 · 无隐形收费',
    desc: '包含首年云托管、HTTPS 安全证书、全球 CDN、移动端适配与询盘表单测试；标准及以上含 ¥80 域名补贴。',
  },
  {
    icon: 'trending',
    title: 'SEO 收录 + GEO 内容获客',
    desc: '协助 Google / Bing 站长验证与提交，专业版起含首期 20–50 篇英文 GEO 行业文章代写代发。',
  },
  {
    icon: 'award',
    title: '资产归属透明 · 不绑架客户',
    desc: '域名归客户自有账号持有，支持申请交付约定语言的静态前端文件；托管期内免费处理已交付功能故障。',
  },
] as const

type ClientCaseItem = {
  id: string
  company: string
  industry: string
  locales: string
  summary: string
  cover: string
  url: string
}

// 客户案例清单：后续拿到新客户案例直接按此结构追加即可自动展示
const CLIENT_CASES: ClientCaseItem[] = [
  {
    id: 'dexin-gujian',
    company: '河北德信古建（德信传统建筑材料）',
    industry: '古建建材 · 工厂外贸',
    locales: '7 国语言（含英文、阿拉伯语 RTL）',
    summary:
      '完整展示传统青瓦、官式琉璃瓦、砖雕与影壁墙系列，配备工程案例、选型 FAQ 与多语询盘表单，支持海外采购商按国家语言浏览。',
    cover: '/sites/sinotile/hero-glazed-temple-roof.webp',
    url: 'https://admin.o669.com/s/dexin-gujian/en',
  },
]

const PACKAGES: PackageItem[] = [
  { key:'single-page', offerId:'landing', badge:'产品展示单页', title:'单款产品展示',
    summary:'适合推广单款产品，客户提供定稿图文。',
    features:['1 种语言、1 个页面，最多 3 个产品位','首屏、卖点、企业简介与联系入口',
      '1 轮修改，2GB，赠二级域名，可绑定自有域名','不含多页目录、独立后台或 GEO，约 1–2 工作日'] },

  {
    key: 'basic-card', offerId: 'basic',
    badge: '企业名片 · 基础',
    title: '单语独立后台官网',
    summary: '适合需要一个能自己随时更新产品的单语企业官网，低门槛快速上线。',
    features: [
      '中文或英文 1 种语言，5 个一级栏目上限',
      '首批代传 10 款产品 + 1 张首页 Banner',
      '含中文独立管理后台，1 轮建设期集中修改',
      '赠送二级域名，可免费绑定自有域名',
      '首年云托管 + HTTPS + 全球 CDN + 5GB 空间',
      '约 2–3 工作日首版上线（不含代发文章）',
    ],
  },
  {
    key: 'bilingual-std', offerId: 'standard',
    badge: '双语出海 · 标准',
    title: '中英双语外贸询盘站',
    summary: '外贸入门性价比之选：让海外买家看得懂产品参数、方便提交询盘。',
    features: [
      '中英 2 种语言 + 基础资料润色 + 10万字符/月翻译',
      '首批代传 30 款产品 + 5 张白底图处理',
      '7 个一级栏目 + 2 张 Banner + 1 个简易 Logo 方向',
      '接入 GA4 访问统计 + 协助 Google / Bing 收录',
      '首年及续费各含最高 ¥80 域名补贴，2 轮修改',
      '约 3–5 工作日首版上线，10GB 目标存储空间',
    ],
  },
  {
    key: 'pro-inquiry', offerId: 'pro',
    badge: '多语询盘 · 专业（推荐）',
    title: '5 国语言 + 20 篇英文 GEO',
    featured: true,
    summary: '外贸工厂与贸易商主推款：5 语获客 + 产品整理 + 首批 20 篇英文 GEO 内容代发。',
    features: [
      '含英文共 5 种语言，支持调整首页模块顺序及布局',
      '首批代传 60 款产品（分类 + 英文介绍整理）',
      '含 3 张 Banner + 10 张白底图 + 3 张场景图 + 简易 Logo',
      '含首次 20 篇英文 GEO 行业文章代写代发',
      'GA4 + 询盘事件追踪，3 轮修改 + 4 次/年上线后小改',
      '含 ¥80 域名补贴，20GB 空间，5–8 工作日首版',
    ],
  },
  {
    key: 'flagship-global', offerId: 'export',
    badge: '全球拓展 · 旗舰',
    title: '多市场多语 + 50 篇 GEO',
    summary: '按目标出口市场定制语种与深度首页，适合多区域重点开拓型企业。',
    features: [
      '起价任选最多 11 种适配语种（含阿拉伯语 RTL）',
      '首批代传 100 款产品 + 卖点梳理与 FAQ 编写',
      '12 个栏目 + 5 张 Banner + 20 白底图 + 5 场景图',
      '含首次 50 篇英文 GEO 代写代发 + 广告追踪协助',
      '深度调整首页与产品页，5 轮修改 + 6 次/年小改',
      '含 ¥80 域名补贴，50GB 空间，8–12 工作日首版',
    ],
  },
  {
    key: 'brand-custom', offerId: 'custom',
    badge: '品牌定制 · 定制',
    title: '原创首页 + 2 类内页设计',
    summary: '独立视觉设计及指定功能模块，先通过访谈确认需求清单后启动交付。',
    features: [
      '原创首页 + 2 类内页独立设计，访谈与结构规划',
      '5 种语言起步（可扩展），60 款产品代传起步',
      '10 张白底图 + 3 张场景图 + 3 张首页 Banner',
      '3 轮集中修改 + 4 次/年上线后小改，50GB 空间',
      '可按需选购 GEO 长文包、额外语种或私有部署',
      '含 ¥80 域名补贴，12–20 工作日首版上线',
    ],
  },
]

const FAQS = [
  {
    q: '需要我自己另买服务器和 SSL 证书吗？',
    a: '不需要。全系整站套餐均已包含首年云托管、HTTPS 安全证书、可用节点的全球 CDN、移动端适配与询盘表单测试，开通后即可直接访问。',
  },
  {
    q: '网站域名归属是谁？有哪些域名补贴？',
    a: '域名 100% 归客户自有账号持有。基础版赠送二级域名并支持免费绑定自有域名；标准及以上档位在首年与正常续费年度各含 1 个普通域名最高 ¥80 补贴（可凭续费凭据抵扣，超出部分先确认）。',
  },
  {
    q: '交付中文管理后台吗？会不会被平台“绑架”？',
    a: '全系整站均交付中文独立管理后台，并提供操作教程与一次在线教学，客户日常自行改图、上新不收代操作费；同时支持申请交付约定语言的静态前端文件，托管期内免费处理已交付功能故障。',
  },
  {
    q: '「首批 100 家」活动有哪些额外福利？',
    a: '前 100 家首次参加活动的整站客户，除享受活动直降价外，还可三选一：加赠 5 款标准产品录入、加赠 1 张 Banner，或专业及以上档位改选 1 条 15–30 秒人工剪辑宣传片（需客户提供可用素材）。',
  },
  {
    q: '支持哪些语种？后续想加语言或产品怎么算？',
    a: '现已适配包括中文、英语、西班牙语、法语、德语、葡萄牙语、俄语、阿拉伯语（RTL）、日语、韩语、印尼语在内的多门主流外贸语种。后续加购已适配语种 ¥199/种起，标准产品代传 ¥100/10 款，也可按差价直接升级套餐。',
  },
  {
    q: '什么情况下选 199 元单页、什么情况下选整站？',
    a: '如果只需推广单一爆款产品、1 个语言、1 个页面（最多 3 个产品位 + 企业简介 + 联系入口，含 2GB 与二级域名），可选 ¥199 单页；如需完整产品目录、多语切换、独立管理后台或 GEO 内容，建议选择标准或专业版整站。',
  },
  {
    q: '交完资料多久能看到首版？修改怎么算？',
    a: '资料齐全及版式确认后：单页约 1–2 工作日、基础约 2–3 工作日、标准约 3–5 工作日、专业约 5–8 工作日。建设期按套餐含 1–5 轮集中修改；原约定漏做或错误免费修正，不占修改轮次。',
  },
  {
    q: '次年续费包含什么？如果不续费资料怎么办？',
    a: '次年续费包含云托管、系统维护、管理后台账号及约定年度权益（如标准及以上每年 ¥80 域名补贴、上线后小改次数），首次设计、代传与赠文不重复发放。到期后宽限 7 天，第 8 天停站，第 30 天为资料保留最后一天。',
  },
]

export async function ShowcaseGallery({
  mode,
  searchParams,
}: {
  mode: 'client' | 'internal'
  searchParams: Promise<{ category?: string; q?: string }>
}) {
  const basePath = mode === 'internal' ? '/test' : '/showcase'
  const catalog = await publicCatalog()
  const settings = catalog?.settings
  const rawItems = catalog?.items || []
  const items =
    mode === 'client'
      ? rawItems
          .filter((item) => Boolean(CLIENT_BUILTIN_OVERRIDES[item.code]))
          .map((item) => {
            const override = CLIENT_BUILTIN_OVERRIDES[item.code]
            return {
              ...item,
              display_name: override.display_name,
              category: override.category,
              summary: override.summary,
            }
          })
      : rawItems

  const categories = [...new Set<string>([...items.map((item) => item.category), ...EXTERNAL_TEMPLATES.map((item) => item.category)])]
  const resolved = await searchParams
  const requested = resolved.category
  const query = (resolved.q || '').trim()
  const keyword = query.toLowerCase()
  const safeTaobaoUrl = typeof settings?.taobao_url === 'string' && /^https?:\/\//i.test(settings.taobao_url) ? settings.taobao_url : ''
  const category = requested && categories.includes(requested) ? requested : ''
  const visible = items.filter((item) => {
    if (category && item.category !== category) return false
    if (!keyword) return true
    return [item.code, item.display_name, item.category, item.summary]
      .join(' ')
      .toLowerCase()
      .includes(keyword)
  })
  const visibleExternal = EXTERNAL_TEMPLATES.filter((item) => {
    if (category && item.category !== category) return false
    if (!keyword) return true
    return [item.code, item.display_name, item.category, item.summary]
      .join(' ')
      .toLowerCase()
      .includes(keyword)
  })
  const totalCount = items.length + EXTERNAL_TEMPLATES.length
  const visibleCount = visible.length + visibleExternal.length

  const clientTemplates: ShowcaseTemplateCard[] = [
    ...items.map((item) => ({
      id: `builtin-${item.code}`,
      code: item.code,
      display_name: item.display_name,
      category: item.category,
      summary: item.summary || '完整企业网站布局，支持替换品牌、产品与公司信息。',
      previewHref: `/showcase/${item.code}`,
      isExternal: false,
      cover: `/showcase/assets/${item.cover_id}`,
      hasCover: Boolean(item.cover_id),
    })),
    ...EXTERNAL_TEMPLATES.map((ext) => ({
      id: `ext-${ext.code}`,
      code: ext.code,
      display_name: ext.display_name,
      category: ext.category,
      summary: ext.summary,
      previewHref: ext.url,
      isExternal: true,
      cover: ext.cover,
      hasCover: Boolean(ext.cover),
    })),
  ]

  const renderAdvIcon = (icon: (typeof ADVANTAGES)[number]['icon']) => {
    if (icon === 'globe') return <Globe size={19} />
    if (icon === 'shield') return <ShieldCheck size={19} />
    if (icon === 'trending') return <TrendingUp size={19} />
    return <Award size={19} />
  }

  return (
    <main className="showcase">
      <a className="showcase-skip" href="#template-collection">
        跳到样站展示
      </a>
      <div className="showcase-top">
        <Link className="showcase-brand" href={basePath}>
          {settings?.logo_id ? (
            <img src={'/showcase/assets/' + settings.logo_id} alt="启航建站" width="38" height="38" />
          ) : (
            <span>
              <Layers3 size={20} />
            </span>
          )}
          <strong>启航建站</strong>
          <small>{mode === 'internal' ? '内部全量模板库' : '外贸独立站与企业官网'}</small>
        </Link>

        {mode === 'client' ? (
          <nav aria-label="页面导航" className="showcase-top-nav">
            <a href="#advantages">核心优势</a>
            <a href="#cases">客户案例</a>
            <a href="#template-collection">精选样站</a>
            <a href="#packages">建站套餐</a>
            <a href="#faq">常见问题</a>
          </nav>
        ) : null}

        <span className="showcase-top-note">
          <i />
          {mode === 'internal'
            ? `内部全量模板库（含全部 ${items.length} 套内置模板 + ${EXTERNAL_TEMPLATES.length} 套外部实景模板）`
            : settings?.contact_qr_asset_id
              ? '真实样站 · 微信扫码咨询选型'
              : '真实样站 · 在线预览 · 一键选型'}
        </span>
      </div>

      {mode === 'client' ? (
        <>
          <section className="showcase-hero-v2">
            <div>
              <span className="showcase-eyebrow">
                <span />
                专注工厂、外贸公司与实体企业官网建设
              </span>
              <h1>
                给您一套能自己更新、能接海外询盘的高转化独立站
              </h1>
              <p className="showcase-hero-sub">
                您只需提供企业和产品资料，我们完成首次搭建、多语翻译、搜索引擎收录协助与后台教学；交付中文独立后台，随时自主改图上新，不绑架客户。
              </p>
              <div className="showcase-hero-kpis">
                <div className="showcase-hero-kpi">
                  <strong>2–5 工作日</strong>
                  <span>资料齐备后首版上线</span>
                </div>
                <div className="showcase-hero-kpi">
                  <strong>至多 11 门</strong>
                  <span>外贸主流语种适配</span>
                </div>
                <div className="showcase-hero-kpi">
                  <strong>¥199/年起</strong>
                  <span>透明次年云托管续费</span>
                </div>
              </div>
              <div className="showcase-hero-actions">
                <a className="showcase-btn-primary" href="#template-collection">
                  查看精选样站 <ArrowDown size={16} />
                </a>
                <a className="showcase-btn-secondary" href="#packages">
                  查看首批活动报价 <ArrowDown size={16} />
                </a>
              </div>
            </div>

            <aside className="showcase-hero-card">
              <span className="showcase-hero-card-badge">
                <Sparkles size={13} />
                首批 100 家客户特惠进行中
              </span>
              <h2>不知道选哪一档或哪套风格？</h2>
              <p>
                发来您的产品画册或同行参考站，我们免费帮您推荐适合的版式与语言配置，现场演示官网前台 + 中文管理后台。
              </p>
              {settings?.contact_qr_asset_id || settings?.contact_text ? (
                <div className="showcase-hero-card-qr">
                  {settings?.contact_qr_asset_id ? (
                    <img
                      alt="启航建站顾问微信"
                      height="84"
                      src={'/showcase/assets/' + settings.contact_qr_asset_id}
                      width="84"
                    />
                  ) : null}
                  <div>
                    <strong>微信 / 电话咨询</strong>
                    <span>{settings?.contact_text || '扫码添加顾问，1 对 1 选型报价'}</span>
                  </div>
                </div>
              ) : null}
              {safeTaobaoUrl ? (
                <a
                  className="showcase-btn-primary"
                  href={safeTaobaoUrl}
                  rel="noopener noreferrer"
                  style={{ justifyContent: 'center' }}
                  target="_blank"
                >
                  前往官方店铺下单 <ArrowUpRight size={16} />
                </a>
              ) : null}
            </aside>
          </section>

          <section className="showcase-section-block" id="advantages">
            <div className="showcase-section-heading">
              <div>
                <h2>为什么工厂与外贸企业选择启航建站？</h2>
                <p>从首次代传上线、中文后台自主管理到搜索引擎收录，一次交付到位。</p>
              </div>
            </div>
            <div className="showcase-advantages-grid">
              {ADVANTAGES.map((adv) => (
                <div className="showcase-adv-card" key={adv.title}>
                  <div className="showcase-adv-icon">{renderAdvIcon(adv.icon)}</div>
                  <h3>{adv.title}</h3>
                  <p>{adv.desc}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="showcase-section-block" id="cases">
            <div className="showcase-section-heading">
              <div>
                <h2>真实上线客户案例</h2>
                <p>每一个案例均可直接点击访问真实线上站点，支持按您的行业与参考站定制风格。</p>
              </div>
            </div>
            <div className="showcase-cases-grid">
              {CLIENT_CASES.map((item) => (
                <article className="showcase-case-card" key={item.id}>
                  <a
                    className="showcase-case-cover"
                    href={item.url}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <img alt={item.company} src={item.cover} />
                  </a>
                  <div className="showcase-case-body">
                    <div className="showcase-case-tags">
                      <span>{item.industry}</span>
                      <span>{item.locales}</span>
                    </div>
                    <h3>{item.company}</h3>
                    <p>{item.summary}</p>
                    <div className="actions">
                      <a href={item.url} rel="noopener noreferrer" target="_blank">
                        在线查看实景站 <ArrowUpRight size={15} />
                      </a>
                    </div>
                  </div>
                </article>
              ))}
              <div className="showcase-case-placeholder">
                <strong>更多真实行业客户案例持续上线中</strong>
                <p>
                  除上方已上线展示站外，我们还支持根据您的行业画册或同行参考站（B2B 工厂站 / 多语目录站 / 品牌官网）进行版式定制。联系顾问即可查看对应行业实操演示。
                </p>
                <div>
                  <a className="showcase-btn-secondary" href="#packages">
                    查看建站报价与流程 <ArrowDown size={15} />
                  </a>
                </div>
              </div>
            </div>
          </section>
        </>
      ) : null}

      <section id="template-collection" className="showcase-collection" style={{ marginTop: mode === 'client' ? 12 : 18 }}>
        {mode === 'client' ? (
          <>
            <div className="showcase-section-heading" style={{ marginBottom: 8 }}>
              <div>
                <h2>精选企业网站样站</h2>
                <p>先看部分高转化代表风格，也可一键展开全部 {clientTemplates.length} 套行业模板并按行业筛选。</p>
              </div>
            </div>
            <ShowcaseTemplateGrid
              featuredCodes={FEATURED_CLIENT_CODES}
              templates={clientTemplates}
            />
          </>
        ) : (
          <>
            <form action={basePath} className="showcase-search" method="get">
              {category ? <input name="category" type="hidden" value={category} /> : null}
              <label className="showcase-search-field">
                <Search size={15} />
                <input
                  defaultValue={query}
                  name="q"
                  placeholder="输入编号（如 575 或 005）、行业或关键词搜索模板…"
                  type="search"
                />
              </label>
              <button type="submit">搜索模板</button>
              {query ? (
                <Link
                  className="showcase-search-clear"
                  href={category ? `${basePath}?category=${encodeURIComponent(category)}` : basePath}
                >
                  <X size={14} />
                  清除
                </Link>
              ) : null}
            </form>

            <nav aria-label="按行业筛选">
              {['', ...categories].map((value) => {
                const params = new URLSearchParams()
                if (value) params.set('category', value)
                if (query) params.set('q', query)
                const href = params.toString() ? `${basePath}?${params.toString()}` : basePath
                return (
                  <Link
                    key={value}
                    aria-current={category === value ? 'page' : undefined}
                    href={href}
                  >
                    {value || '全部行业'}
                    <small>
                      {value ? items.filter((i) => i.category === value).length + EXTERNAL_TEMPLATES.filter((i) => i.category === value).length : totalCount}
                    </small>
                  </Link>
                )
              })}
            </nav>

            <div className="showcase-results">
              <span>
                {category || '全部模板'}
                {query ? ` · 搜索“${query}”` : ''}
              </span>
              <span>共 {visibleCount} 套</span>
            </div>

            <div className="showcase-grid">
              {visible.map((item) => (
                <article key={item.code}>
                  <Link
                    aria-label={'预览 ' + item.display_name}
                    className="showcase-thumbnail"
                    href={'/showcase/' + item.code}
                  >
                    <div className="showcase-browser-bar">
                      <span />
                      <span />
                      <span />
                      <i>网站效果预览</i>
                    </div>
                    <img
                      alt={item.display_name}
                      height="1000"
                      loading="lazy"
                      src={'/showcase/assets/' + item.cover_id}
                      width="1440"
                    />
                    <span className="showcase-thumbnail-action">
                      查看完整样站 <ArrowUpRight size={17} />
                    </span>
                  </Link>
                  <div className="showcase-card-content">
                    <div className="showcase-card-meta">
                      <span>#{item.code}</span>
                      <small>{item.category}</small>
                      {item.featured && (
                        <em>
                          <Sparkles size={11} />
                          推荐
                        </em>
                      )}
                    </div>
                    <h3>{item.display_name}</h3>
                    <p>{item.summary || '完整企业网站布局，支持替换品牌、产品与公司信息。'}</p>
                    <div className="actions">
                      <Link href={'/showcase/' + item.code}>
                        在线预览 <ArrowUpRight size={15} />
                      </Link>
                      <CopyButton value={item.code} />
                      <CopyButton absolute value={'/showcase/' + item.code} />
                    </div>
                  </div>
                </article>
              ))}
              {visibleExternal.map((ext) => (
                <article key={`ext-${ext.code}`}>
                  <a
                    aria-label={'预览 ' + ext.display_name}
                    className="showcase-thumbnail"
                    href={ext.url}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <div className="showcase-browser-bar">
                      <span />
                      <span />
                      <span />
                      <i>实景演示站</i>
                    </div>
                    <img
                      alt={ext.display_name}
                      height="800"
                      loading="lazy"
                      src={ext.cover}
                      width="1280"
                    />
                    <span className="showcase-thumbnail-action">
                      打开实景演示 <ArrowUpRight size={17} />
                    </span>
                  </a>
                  <div className="showcase-card-content">
                    <div className="showcase-card-meta">
                      <span>#{ext.code}</span>
                      <small>{ext.category}</small>
                      <em>
                        <Sparkles size={11} />
                        实景演示
                      </em>
                    </div>
                    <h3>{ext.display_name}</h3>
                    <p>{ext.summary}</p>
                    <div className="actions">
                      <a href={ext.url} rel="noopener noreferrer" target="_blank">
                        在线预览 <ArrowUpRight size={15} />
                      </a>
                      <CopyButton value={ext.code} />
                      <CopyButton absolute value={ext.url} />
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {!visibleCount && (
              <div className="showcase-empty">
                <Layers3 size={30} />
                <h3>{totalCount ? '未找到匹配的模板' : '样站正在准备中'}</h3>
                <p>
                  {totalCount
                    ? '可尝试更换关键词或清除筛选条件，也可直接联系我们按参考站定制。'
                    : '欢迎联系咨询您需要的网站类型。'}
                </p>
              </div>
            )}
          </>
        )}
      </section>

      <section className="showcase-packages-wrap" id="packages">
        <div className="showcase-package-header">
          <div>
            <span>首批 100 家活动特惠 · 透明报价无隐形收费</span>
            <h2>选择适合您的建站套餐</h2>
            <p>全系整站含首年云托管、HTTPS 安全证书、中文独立管理后台与操作教学，次年仅收清晰托管费。</p>
          </div>
          {settings?.contact_text || settings?.contact_qr_asset_id || safeTaobaoUrl ? (
            <div className="showcase-contact-pill">
              <div>
                <small>咨询与下单联系</small>
                {settings?.contact_text ? <strong>{settings.contact_text}</strong> : null}
                {safeTaobaoUrl ? (
                  <a className="showcase-taobao-btn" href={safeTaobaoUrl} rel="noopener noreferrer" target="_blank">
                    前往官方店铺下单 <ArrowUpRight size={14} />
                  </a>
                ) : null}
              </div>
              {settings?.contact_qr_asset_id ? (
                <img alt="客服微信二维码" className="showcase-contact-qr" height="96" src={'/showcase/assets/' + settings.contact_qr_asset_id} width="96" />
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="showcase-packages-grid-v2">
          {PACKAGES.map((pkg) => (
            <div
              className={`showcase-package ${pkg.featured ? 'showcase-package-pro' : ''}`}
              key={pkg.key}
            >
              <span className="showcase-plan-label">{pkg.badge}</span>
              <h3>
                <span>{pkg.title}</span>
                {settings?.show_prices ? (
                  <span className="showcase-price-row">
                    <s>{catalog?.activityAvailable !== false && pkg.offerId !== 'landing' ? '常规 ' + '¥' + (OFFERS[pkg.offerId].regular/100).toLocaleString('en-US') : ''}</s>
                    <strong>¥{((catalog?.activityAvailable === false ? OFFERS[pkg.offerId].regular : OFFERS[pkg.offerId].activity)/100).toLocaleString('en-US')}{pkg.offerId === 'export' || pkg.offerId === 'custom' ? '起' : ''}</strong>
                    <i>次年托管 ¥{OFFERS[pkg.offerId].renewal/100}{pkg.offerId === 'export' || pkg.offerId === 'custom' ? '起' : ''}/年</i>
                  </span>
                ) : null}
              </h3>
              <p>{pkg.summary}</p>
              <div className="showcase-package-features">
                {pkg.features.map((feat) => (
                  <span key={feat}>
                    <Check size={14} />
                    {feat}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="showcase-singlepage-bar">
          <div>
            <strong>仅推广单款产品？可选 ¥199 单页方案</strong>（次年 ¥99/年）
          </div>
          <span>
            1 个语言 · 1 个页面（首屏 + 卖点 + 最多 3 个产品展示位 + 企业简介 + 联系入口），含 2GB 与二级域名（可绑自有域名），1–2 工作日交付。
          </span>
        </div>

        <div className="showcase-addons-bar">
          <strong className="showcase-promo-red">
            首批 100 家活动福利（三选一）：加赠 5 款标准产品录入 / 1 张定制 Banner / 专业及以上可选 1 条 15–30 秒人工剪辑宣传片
          </strong>
          <em>
            常用增值：新增已适配语种 ¥199/种起 · 产品代传 ¥100/10款 · 老站迁移 ¥300起 · GEO 代写代发 ¥499/30篇
          </em>
        </div>
      </section>

      <section className="showcase-faq" id="faq">
        <div className="showcase-section-heading">
          <div>
            <h2>常见问题（下单前必看）</h2>
            <p>域名归属、工期、语言支持与售后保障一目了然。</p>
          </div>
        </div>
        <div className="showcase-faq-list">
          {FAQS.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <div className="showcase-bottom">
        <span>启航建站 · 每一个品牌，都值得拥有高转化独立站。</span>
        <a href="#template-collection">返回模板列表 ↑</a>
      </div>

      {settings?.contact_qr_asset_id ? (
        <aside className="showcase-wechat-float" aria-label="微信扫码咨询">
          <img alt="启航建站微信二维码" height="116" src={'/showcase/assets/' + settings.contact_qr_asset_id} width="116" />
          <strong>微信扫码咨询</strong>
          {settings?.contact_text ? <span>{settings.contact_text}</span> : null}
        </aside>
      ) : null}
    </main>
  )
}
