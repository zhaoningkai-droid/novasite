import Link from 'next/link'
import { ArrowUpRight, Check, Layers3, Monitor, Search, ShieldCheck, Sparkles, X } from 'lucide-react'
import { publicCatalog } from '@/platform/commercial/catalog-public'
import { CopyButton } from '@/platform/components/Commercial/CopyButton'

export const metadata = { title: '企业网站模板展示中心 · NovaSite' }

const PACKAGES = [
  {
    key: 'basic',
    badge: 'A · 启航双语版（引流）',
    title: '中英双语 + 源码交付 + 独立后台',
    price: '¥399',
    renewal: '次年续费折半 ¥199/年',
    summary: '14 套行业现货模板任选，开站即赠独立管理后台，支持交付整站静态源码。',
    features: [
      '14 套行业现货模板任选 1 套',
      '中英双语全站（独立 URL + AI 翻译）',
      '交付整站静态源码 + 赠送独立管理后台（平台托管）',
      '含首年云托管 + 免费 SSL 证书 + 全球 CDN',
      '支持绑定客户自有正式域名（或赠二级域名）',
      '站内防垃圾询盘表单 + 三端响应式自适应',
    ],
  },
  {
    key: 'standard',
    badge: 'B · 外贸多语走量版（主推）',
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
    badge: 'C · 外贸 GEO 旗舰版（推荐）',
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
    badge: 'D · 全能营销 / 定制尊享版',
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
    a: '不需要。所有套餐均已包含首年独立云服务器托管、SSL 安全证书（HTTPS 加密）以及全球 CDN 加速，开站即可直接访问；如果购买 ¥899 及以上档位且您有自己的服务器，也可导出带管理后台的完整部署包自行部署。',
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

      <section id="template-collection" className="showcase-collection" style={{ marginTop: 18 }}>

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
