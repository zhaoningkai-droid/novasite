import Link from 'next/link'
import { ArrowUpRight, Check, Layers3, Monitor, Sparkles } from 'lucide-react'
import { publicCatalog } from '@/platform/commercial/catalog-public'
import { CopyButton } from '@/platform/components/Commercial/CopyButton'

export const metadata = { title: '企业网站模板展示中心 · NovaSite' }

export default async function Showcase({
  searchParams,
}: {
  searchParams: Promise<{category?:string}>
}) {
  const catalog=await publicCatalog()
  const settings=catalog?.settings
  const items=catalog?.items || []
  const categories=[...new Set<string>(items.map(item=>item.category))]
  const requested=(await searchParams).category
  const category=requested && categories.includes(requested)?requested:''
  const visible=items.filter(item=>!category || item.category===category)
  return <main className="showcase">
    <a className="showcase-skip" href="#template-collection">跳到模板列表</a>
    <div className="showcase-top">
      <Link className="showcase-brand" href="/showcase">
        {settings?.logo_id
          ? <img src={'/showcase/assets/'+settings.logo_id} alt="" width="32" height="32"/>
          : <span><Layers3 size={20}/></span>}
        <strong>NovaSite</strong><small>网站模板</small>
      </Link>
      <span className="showcase-top-note"><i/>真实样站 · 在线预览</span>
    </div>
    <header className="showcase-hero">
      <div className="showcase-eyebrow"><span/>为您的下一个网站，找到合适的起点</div>
      <h1>{settings?.brand_name || '企业网站模板展示中心'}<span>让好生意，拥有好网站。</span></h1>
      <p>从行业到风格，挑选适合您的网站。打开完整样站，亲自体验每一页。</p>
      <div className="showcase-benefits">
        <span><Check size={14}/>电脑与手机适配</span>
        <span><Check size={14}/>独立网站管理后台</span>
        <span><Check size={14}/>替换为您的企业资料</span>
      </div>
      <div className="showcase-hero-stat"><strong>{String(items.length).padStart(2,'0')}</strong>
        <span>套模板<br/>正在展示</span><Layers3 size={46} strokeWidth={1}/></div>
    </header>
    <section id="template-collection" className="showcase-collection">
      <div className="showcase-section-heading">
        <div><h2>探索网站模板</h2><p>选择行业，找到适合您的表达方式。</p></div>
        <span><Monitor size={14}/>全部支持在线体验</span>
      </div>
      <nav aria-label="按行业筛选">
        {['',...categories].map(value=><Link key={value}
          aria-current={category===value?'page':undefined}
          href={value?'/showcase?category='+encodeURIComponent(value):'/showcase'}>
          {value || '全部行业'}<small>{value?items.filter(i=>i.category===value).length:items.length}</small>
        </Link>)}
      </nav>
      <div className="showcase-results"><span>{category || '全部模板'}</span>
        <span>共 {visible.length} 套</span></div>
      <div className="showcase-grid">
        {visible.map(item=><article key={item.code}>
          <Link className="showcase-thumbnail" href={'/showcase/'+item.code}
            aria-label={'预览 '+item.display_name}>
            <div className="showcase-browser-bar"><span/><span/><span/><i>网站效果预览</i></div>
            <img src={'/showcase/assets/'+item.cover_id} alt={item.display_name}
              width="1440" height="1000" loading="lazy"/>
            <span className="showcase-thumbnail-action">查看完整样站 <ArrowUpRight size={17}/></span>
          </Link>
          <div className="showcase-card-content">
            <div className="showcase-card-meta">
              <span>#{item.code}</span><small>{item.category}</small>
              {item.featured && <em><Sparkles size={11}/>推荐</em>}
            </div>
            <h3>{item.display_name}</h3>
            <p>{item.summary || '完整企业网站布局，支持替换品牌、产品与公司信息。'}</p>
            <div className="actions">
              <Link href={'/showcase/'+item.code}>在线预览 <ArrowUpRight size={15}/></Link>
              <CopyButton value={item.code}/>
              <CopyButton value={'/showcase/'+item.code} absolute/>
            </div>
          </div>
        </article>)}
      </div>
      {!items.length && <div className="showcase-empty">
        <Layers3 size={30}/><h3>样站正在准备中</h3><p>欢迎联系咨询您需要的网站类型。</p>
      </div>}
    </section>
    <footer className="showcase-packages">
      <div className="showcase-package-intro"><span>从想法到上线</span><h2>选择适合您的建站方式</h2>
        <p>选定模板后，将编号发给我们，一起确认网站内容与交付范围。</p>
        {settings?.contact_text && <strong>{settings.contact_text}</strong>}
      </div>
      <div className="showcase-package">
        <span className="showcase-plan-label">基础版</span><h3>选模板，快速建站
          {settings?.show_prices && <small>¥{settings.basic_price_fen/100}</small>}</h3>
        <p>选择现有模板，替换品牌、产品图片和公司资料。</p>
        <span><Check size={14}/>企业资料与产品展示</span>
        <span><Check size={14}/>网站后台与手机适配</span>
      </div>
      <div className="showcase-package showcase-package-pro">
        <span className="showcase-plan-label">专业版</span><h3>让网站，更贴合品牌
          {settings?.show_prices && <small>¥{settings.pro_price_fen/100}</small>}</h3>
        <p>{settings?.pro_description || '支持按参考网站定制'}</p>
        <span><Check size={14}/>按需求确认页面与交互</span>
        <span><Check size={14}/>专属布局与品牌呈现</span>
      </div>
    </footer>
    <div className="showcase-bottom"><span>NovaSite · 每一个品牌，都值得被看见。</span>
      <a href="#template-collection">返回模板列表 ↑</a></div>
  </main>
}
