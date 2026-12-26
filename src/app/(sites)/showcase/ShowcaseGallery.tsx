import Link from 'next/link'
import { ArrowUpRight, Check, Layers3, Search, Sparkles, X } from 'lucide-react'
import { publicCatalog } from '@/platform/commercial/catalog-public'
import { CopyButton } from '@/platform/components/Commercial/CopyButton'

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

const PACKAGES = [
  {
    key: 'basic',
    badge: 'A · 启航双语版（引流）',
    title: '中英双语 + 源码交付 + 独立后台',
    price: '¥399',
    renewal: '次年续费折半 ¥199/年',
    summary: '多行业现货模板任选，开站即赠独立管理后台，支持交付整站静态源码。',
    features: [
      '精选行业现货模板任选 1 套',
      '中英双语全站（独立 URL + AI 翻译）',
      '交付整站静态源码 + 赠送独立管理后台（平台托管）',
      '含首年云托管 + 免费 SSL 证书 + 全球 CDN',
      '支持绑定客户自有正式域名（或赠二级域名）',
      '站内防垃圾询盘表单 + 三端响应式自适应',
    ],
  },
  {
    key: 'standard',
    badge: 'B · 出海多语版（主推）',
    title: '任选 4 国语言 + Google + 源码交付',
    price: '¥666',
    renewal: '次年续费折半 ¥333/年',
    featured: true,
    summary: '外贸工厂与贸易商走量首选，覆盖 4 国市场，协助提交 Google 收录与 GA4 统计。',
    features: [
      '11 门主流外贸语种任选 4 国（可指定）',
      '交付整站静态源码 + 赠送独立管理后台（平台托管）',
      '绑定客户自有正式域名 + SSL + 全球 CDN',
      '全站基础 SEO（TDK + Sitemap + robots.txt）',
      '协助提交 Google Search Console + GA4 流量统计',
      '站内询盘表单 + 询盘 CSV 一键导出',
    ],
  },
  {
    key: 'export',
    badge: 'C · 全域 GEO 旗舰版（推荐）',
    title: '8 国语言 + GEO 知识库 + 后台可私有部署',
    price: '¥899',
    renewal: '次年续费折半 ¥449/年（私有部署 0 续费）',
    summary: '支持导出带独立管理后台的完整部署包，可直接部署到客户自己的服务器永久使用。',
    features: [
      '11 门外贸语种任选 8 国（含阿拉伯语 RTL 排版）',
      '交付整站源码 + 独立管理后台私有化部署包',
      '开通「企业 AI 知识库 + GEO 智能创作后台」',
      '持续发布行业长文，抢占 Google / ChatGPT AI 推荐',
      'Google + Bing 双引擎收录提交 + GA4 流量统计',
      '支持平台托管或部署到客户自有服务器（0 续费）',
    ],
  },
  {
    key: 'growth',
    badge: 'D · 全案尊享定制版',
    title: '8 国 GEO + AI 云剪 / 参考站定制',
    price: '¥1,680',
    renewal: '次年续费折半 ¥840/年（私有部署 0 续费）',
    summary: '包含 C 档全部源码、独立后台与 GEO 能力，可二选一升级 AI 云剪工作台或定制风格。',
    features: [
      '包含 C 档 8 国语言 + 企业知识库 + GEO 智能后台',
      '交付整站源码 + 独立管理后台私有化部署包',
      '二选一升级：① 开通企业「AI 云剪辑工作台」（一键出片）',
      '二选一升级：② 按指定参考网站深度定制页面布局',
      'Google + Bing 双引擎收录提交 + GA4 流量统计',
      '加购额外语种仅需 ¥80 / 语种',
    ],
  },
]

const FAQS = [
  {
    q: '需要我自己另买服务器和 SSL 证书吗？',
    a: '不需要。全系套餐均已包含首年独立云服务器托管、SSL 安全证书（HTTPS 加密）以及全球 CDN 加速，开站即可直接访问。',
  },
  {
    q: '网站源码和管理后台怎么交付？会有“被绑架”风险吗？',
    a: '全系套餐均支持交付整站源码并赠送独立精简管理后台：¥399 / ¥666 档位由我方服务器托管并交付独立账号密码与静态源码；¥899 及以上档位额外支持导出带管理后台的私有化部署包，可直接部署到您自己的服务器，数据 100% 归您自己掌控。',
  },
  {
    q: '666 和 899 档的多国语言可以指定哪些国家？想加语言怎么算？',
    a: '支持从 11 门主流外贸语言中任选：简体中文、英语、西班牙语、法语、德语、葡萄牙语、俄语、阿拉伯语（支持从右到左 RTL 排版）、日语、韩语、印尼语。任意套餐如需额外增加语言，统一按 ¥80 / 语种加购。',
  },
  {
    q: '次年续费怎么收费？域名归属是谁？',
    a: '次年续费统一按首年价格折半（¥199 / ¥333 / ¥449 / ¥840）；如果您选择 ¥899 及以上档位并部署到自己的服务器，则无需向我方支付次年托管续费。域名建议您用自己账号在阿里云或 Cloudflare 购买（几十元/年），100% 归您自己所有。',
  },
  {
    q: '什么是 GEO 优化与企业知识库？',
    a: 'GEO（生成式引擎优化）通过搭建企业专属知识库并持续生成专业行业长文，提升您的产品和公司在 Google AI Overview、ChatGPT 等 AI 搜索问答中的被推荐概率，带来更精准的海外询盘。',
  },
  {
    q: '交完资料多久能看到成品网站？',
    a: '资料准备齐全后，标准现货模板站 1~2 个工作日内即可交付上线，多语种与 GEO 版本约 2~3 个工作日。',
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
  const plansConfig = (settings?.plans_config && typeof settings.plans_config === 'object' ? settings.plans_config : {}) as Record<string, number>
  const formatPlanPrice = (key: string, fallback: string) => {
    const fen = plansConfig[key]
    return typeof fen === 'number' && Number.isFinite(fen) && fen > 0 ? `¥${Math.round(fen / 100).toLocaleString('zh-CN')}` : fallback
  }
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

  return (
    <main className="showcase">
      <a className="showcase-skip" href="#template-collection">
        跳到模板列表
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
          <small>{mode === 'internal' ? '内部全量模板库' : '企业建站模板中心'}</small>
        </Link>
        <span className="showcase-top-note">
          <i />
          {mode === 'internal'
            ? `内部全量模板库（含全部 ${items.length} 套内置模板 + ${EXTERNAL_TEMPLATES.length} 套外部实景模板）`
            : settings?.contact_qr_asset_id
              ? '真实样站 · 在线预览 · 微信扫码咨询选号'
              : '真实样站 · 在线预览 · 一键选号建站'}
        </span>
      </div>

      <section id="template-collection" className="showcase-collection" style={{ marginTop: 18 }}>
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
      </section>

      <section className="showcase-packages-wrap" id="packages">
        <div className="showcase-package-header">
          <div>
            <span>透明报价 · 无隐形收费</span>
            <h2>选择适合您的建站套餐</h2>
            <p>全系支持交付整站源码与独立管理后台，免买服务器与 SSL 证书，次年续费统一折半。</p>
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

        <div className="showcase-packages-grid">
          {PACKAGES.map((pkg) => (
            <div
              className={`showcase-package ${pkg.featured ? 'showcase-package-pro' : ''}`}
              key={pkg.key}
            >
              <span className="showcase-plan-label">{pkg.badge}</span>
              <h3>
                {pkg.title}
                {settings?.show_prices ? (
                  <small>
                    {formatPlanPrice(pkg.key, pkg.price)} <i>{pkg.renewal}</i>
                  </small>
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

        <div className="showcase-addons-bar">
          <strong>E · 参考站仿站/定制版：</strong>
          <span>{settings?.pro_description || '按参考站定制布局与交互（¥980 起，按页面评估）'}</span>
          <em>
            常用加项：加 1 语种 +¥180 · 超额代录产品 ¥80/10 个 · GEO 长文包 ¥299/10 篇 · 域名解析代办 +¥60
          </em>
        </div>
      </section>

      <section className="showcase-faq">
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
