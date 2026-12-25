import Link from 'next/link'
import { ArrowUpRight, Check, Layers3, Monitor, Search, ShieldCheck, Sparkles, X } from 'lucide-react'
import { publicCatalog } from '@/platform/commercial/catalog-public'
import { CopyButton } from '@/platform/components/Commercial/CopyButton'

export const metadata = { title: '企业网站模板展示中心 · NovaSite' }

const PACKAGES = [
  {
    key: 'basic',
    badge: 'A · 基础启航版',
    title: '单语现货建站 · 快速上线',
    price: '¥269',
    renewal: '次年续费 ¥169/年',
    summary: '适合预算敏感、初创试水或单语产品展示站，1 个工作日内交付上线。',
    features: [
      '14 套行业现货模板任选 1 套',
      '中文 或 英文（任选 1 语种）',
      '独立云托管 + 免费 SSL 证书 + 全球 CDN',
      '赠平台二级域名（支持绑自有域名）',
      '代传首屏 + 5 个产品（其余后台自传）',
      '独立精简后台 + 防垃圾询盘表单 + 15 天售后',
    ],
  },
  {
    key: 'standard',
    badge: 'B · 中英双语标准版（主推）',
    title: '中英双语 + 正式域名 + Google',
    price: '¥599',
    renewal: '次年续费 ¥249/年',
    featured: true,
    summary: '正规企业及外贸起步首选，绑定自有域名、邮箱实时提醒询盘、协助提交收录。',
    features: [
      '中英双语全站（AI 翻译 + 基础校对）',
      '绑定客户自有正式域名 + SSL + 全球 CDN',
      '代录 15 个产品 + 5 篇新闻/案例 + 5 条 FAQ',
      '新询盘实时邮件提醒 + 基础 SEO（TDK/地图）',
      '协助提交 Google Search Console',
      '免费微调 2 轮 + 30 天专属售后',
    ],
  },
  {
    key: 'export',
    badge: 'C · 外贸多语获客版',
    title: '任选 4 国语言 + 知识库 + GEO',
    price: '¥1,280',
    renewal: '次年续费 ¥399/年',
    summary: '面向多国市场的工厂与外贸商，含 GA4 实时统计与赠送 GEO 行业长文。',
    features: [
      '11 门主流外贸语种任选 4 国（可指定）',
      '代录 30 个产品 + 8 篇案例/新闻 + 10 条 FAQ',
      'Google 提交 + GA4 流量统计 + 询盘 CSV 导出',
      '赠送搭建企业知识库 + 5 篇 GEO 行业长文',
      '全站图片压缩加速 + 手机端精调',
      '免费微调 3 轮 + 60 天专属售后 + 1 对 1 指导',
    ],
  },
  {
    key: 'growth',
    badge: 'D · 外贸全域增长版',
    title: '8 国语言可指定 + 20 篇 GEO 长文',
    price: '¥2,680',
    renewal: '次年续费 ¥699/年',
    summary: '抢占 Google 与 ChatGPT / AI 搜索流量，一次铺开全球 8 语种独立站矩阵。',
    features: [
      '11 门外贸语种任选 8 国（含阿拉伯语 RTL 适配）',
      '代录 50 个产品 + 15 篇案例/新闻 + 15 条 FAQ',
      '完整企业 AI 知识库 + 20 篇 GEO 长文审核发布',
      'Google + Bing 双引擎提交 + GA4 统计',
      '首屏专属精调 + 定期数据导出备份',
      '免费微调 5 轮 + 90 天专属售后群',
    ],
  },
]

const FAQS = [
  {
    q: '需要我自己另买服务器和 SSL 证书吗？',
    a: '不需要。所有套餐均已包含首年独立云服务器托管、SSL 安全证书（HTTPS 加密）以及全球 CDN 加速和定期自动备份，开站即可直接访问。',
  },
  {
    q: '域名怎么处理？域名归属是谁？',
    a: 'A 档基础版免费赠送二级域名；B/C/D 档支持绑定您自己的正式域名。建议您用自己账号在阿里云或 Cloudflare 购买域名（约几十元/年），域名 100% 归您自己所有，我们免费指导解析。',
  },
  {
    q: 'C 档和 D 档的多国语言可以指定哪些国家？',
    a: '支持从 11 门主流外贸语言中任选：简体中文、英语、西班牙语、法语、德语、葡萄牙语、俄语、阿拉伯语（支持从右到左 RTL 排版）、日语、韩语、印尼语。',
  },
  {
    q: '交付后我自己能随时修改产品和文章吗？',
    a: '可以。每家企业都会开通独立的精简管理后台，您可以随时自己上传/修改产品、新闻、案例、图片和查看客户询盘，无需懂代码。',
  },
  {
    q: '交完资料多久能看到成品网站？',
    a: '资料表与图片准备齐全后，基础版 1 个工作日内交付，中英标准版 1~2 个工作日，多语/GEO 版 2~4 个工作日。',
  },
  {
    q: '如果我想按指定的参考网站做定制，怎么收费？',
    a: '我们提供 E 档“参考站仿站/定制版”（¥980 起），下单前请先发参考站链接给我们评估页面数量与交互范围，确认报价后再开工。',
  },
]

export default async function Showcase({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string }>
}) {
  const catalog = await publicCatalog()
  const settings = catalog?.settings
  const items = catalog?.items || []
  const categories = [...new Set<string>(items.map((item) => item.category))]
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

  return (
    <main className="showcase">
      <a className="showcase-skip" href="#template-collection">
        跳到模板列表
      </a>
      <div className="showcase-top">
        <Link className="showcase-brand" href="/showcase">
          {settings?.logo_id ? (
            <img src={'/showcase/assets/' + settings.logo_id} alt="" width="32" height="32" />
          ) : (
            <span>
              <Layers3 size={20} />
            </span>
          )}
          <strong>NovaSite</strong>
          <small>企业建站模板中心</small>
        </Link>
        <span className="showcase-top-note">
          <i />
          真实样站 · 在线预览 · 一键选号建站
        </span>
      </div>

      <header className="showcase-hero">
        <div className="showcase-eyebrow">
          <span />
          外贸独立站与企业官网 · 选中编号即可快速交付
        </div>
        <h1>
          {settings?.brand_name || '企业网站模板展示中心'}
          <span>让好产品，拥有高转化独立站。</span>
        </h1>
        <p>
          全系标配独立云服务器托管、HTTPS 安全证书与全球 CDN 加速。打开任意样站体验电脑与手机效果，发编号即可开站。
        </p>
        <div className="showcase-benefits">
          <span>
            <Check size={14} />
            三端响应式自适应
          </span>
          <span>
            <Check size={14} />
            独立精简管理后台
          </span>
          <span>
            <ShieldCheck size={14} />
            含云托管 + SSL + 全球 CDN
          </span>
          <span>
            <Check size={14} />
            最高支持 11 国语言与 GEO
          </span>
        </div>
        <div className="showcase-hero-stat">
          <strong>{String(items.length).padStart(2, '0')}</strong>
          <span>
            套模板
            <br />
            正在展示
          </span>
          <Layers3 size={46} strokeWidth={1} />
        </div>
      </header>

      <section id="template-collection" className="showcase-collection">
        <div className="showcase-section-heading">
          <div>
            <h2>探索网站模板</h2>
            <p>支持按行业筛选或输入编号/关键词搜索，点击即可全屏体验样站。</p>
          </div>
          <span>
            <Monitor size={14} />
            全部支持电脑/平板/手机切换预览
          </span>
        </div>

        <form action="/showcase" className="showcase-search" method="get">
          {category ? <input name="category" type="hidden" value={category} /> : null}
          <label className="showcase-search-field">
            <Search size={15} />
            <input
              defaultValue={query}
              name="q"
              placeholder="输入编号（如 007）、行业或关键词搜索模板…"
              type="search"
            />
          </label>
          <button type="submit">搜索模板</button>
          {query ? (
            <Link
              className="showcase-search-clear"
              href={category ? '/showcase?category=' + encodeURIComponent(category) : '/showcase'}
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
            const href = params.toString() ? `/showcase?${params.toString()}` : '/showcase'
            return (
              <Link
                key={value}
                aria-current={category === value ? 'page' : undefined}
                href={href}
              >
                {value || '全部行业'}
                <small>
                  {value ? items.filter((i) => i.category === value).length : items.length}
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
          <span>共 {visible.length} 套</span>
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
        </div>

        {!visible.length && (
          <div className="showcase-empty">
            <Layers3 size={30} />
            <h3>{items.length ? '未找到匹配的模板' : '样站正在准备中'}</h3>
            <p>
              {items.length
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
            <p>选定模板后，将 3 位模板编号发给客服，我们提供资料收集表协助您极速上线。</p>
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
                <img alt="客服微信二维码" className="showcase-contact-qr" height="68" src={'/showcase/assets/' + settings.contact_qr_asset_id} width="68" />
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
        <span>NovaSite · 每一个品牌，都值得拥有高转化独立站。</span>
        <a href="#template-collection">返回模板列表 ↑</a>
      </div>
    </main>
  )
}
