import { guides } from './guides'
import { notFound } from 'next/navigation'
import { getBaseURL, getSite, siteHref } from '@/platform/site'
import { isSinoTile, SINO_TILE_SLUG, matrixPages } from './content'
import { items, pages, sections } from './zh-data'
import { readEdits } from './edits'
import { MatrixDetail, MatrixIndex, SinoTileAbout, SinoTileHome } from './Pages'
import { GuideIndex, GuideDetail } from './GuidePages'
import { editedGuide } from './edits'
import { translator } from './translate'
import { SupplyBrand } from './SupplyFrame'
import { ExecutiveTenantHeader } from '../legacy-templates/ExecutiveTenantHeader'
import { SupplyContact } from '../new-templates/SupplyContact'
import { ZhInquiry } from './ZhInquiry'
import './supply-home.css'
import './zh.css'
type Params = { site: string; lang: string; slug?: string }
export async function zhSite(p: Params) {
  if (p.lang !== 'zh' || p.site !== SINO_TILE_SLUG) return null
  const site = await getSite(p.site, 'zh')
  return site && isSinoTile(site, 'en') && site.enabledLocales?.includes('zh') ? site : null
}
const info: Record<string, string> = {
  '': '中式屋面瓦与古建砖石',
  products: '按瓦型、砖材与装饰构件选购，核对安装尺寸与配套件。',
  materials: '从烧制工艺、表面处理和环境条件选择合适材料。',
  solutions: '根据建筑用途、现场条件与项目图纸规划供货。',
  specs: '按尺寸、型号与施工模数核对常用规格。',
  guides: '从现场测量到出口装柜，整理项目采购常见问题和计算示例。',
  about: 'SinoTile Sourcing 为海外建筑、园林与修缮项目协调中国传统建材采购、批次验收与出口装运。',
  contact: '请发送项目图纸、数量与目的港，以便核对选型、包装及报价。',
  faqs: '了解寄样、色差确认、检测与出口包装的注意事项。',
}
const route = (p: Params, key: string) => (key ? '/' + key + (p.slug ? '/' + p.slug : '') : '')
export async function zhMeta(p: Params, key: string) {
  const site = await zhSite(p)
  if (!site) return null
  const path = route(p, key),
    item = items.find((i) => i.path === path)
  const base = getBaseURL(site, site.slug),
    canonical = base + '/zh' + path
  const title = (item?.title || pages[key] || info['']) + ' | SinoTile Sourcing'
  const guide = guides.find((g) => g.slug === p.slug)
  const description = guide
    ? translator(true)(guide.description)
    : item?.summary || info[key || 'about']
  return {
    title: { absolute: title },
    description,
    alternates: { canonical, languages: { 'zh-CN': canonical, en: base + '/en' + path } },
    openGraph: { title, description, url: canonical, locale: 'zh_CN' },
  }
}
export function ZhFrame({
  children,
  clean,
  english,
}: {
  children: React.ReactNode
  clean: boolean
  english: boolean
}) {
  const link = (path: string) => siteHref(SINO_TILE_SLUG, 'zh', path, clean)
  const nav = Object.entries(pages).map(([key, label]) => ({
    key: key || 'home',
    label,
    href: '/' + key,
  }))
  const groups = nav
    .filter((n) => sections[n.key])
    .map((n) => ({
      ...n,
      children: items
        .filter((i) => i.dimension === n.key)
        .map((i) => ({ label: i.title, href: i.path })),
    }))
  return (
    <div className="site-shell site-shell--executive sts-supply st-zh">
      <ExecutiveTenantHeader
        locale="zh"
        variant="sinotile"
        siteSlug={SINO_TILE_SLUG}
        companyName="SinoTile Sourcing"
        cleanSitePaths={clean}
        enabledLocales={english ? ['zh', 'en'] : ['zh']}
        navigation={nav}
        groups={groups}
        brandSlot={<SupplyBrand key="zh-brand" href={link('')} />}
        actionSlot={<ZhInquiry key="zh-inquiry" />}
      />
      {children}
      <footer className="su-footer">
        <div>
          <section>
            <SupplyBrand href={link('')} />
            <p>选材采购 · 批次质检 · 出口协调</p>
          </section>
          <section>
            {nav.slice(1, 5).map((n) => (
              <a key={n.key} href={link(n.href)}>
                {n.label}
              </a>
            ))}
          </section>
          <section>
            {nav.slice(5).map((n) => (
              <a key={n.key} href={link(n.href)}>
                {n.label}
              </a>
            ))}
          </section>
          <section>
            <a href="mailto:sales@sinotilesourcing.com">sales@sinotilesourcing.com</a>
            <ZhInquiry />
          </section>
        </div>
        <p>© {new Date().getFullYear()} SinoTile Sourcing</p>
      </footer>
      <SupplyContact
        label="联系我们"
        email="sales@sinotilesourcing.com"
        whatsapp="8613930070808"
        chinese
      />
    </div>
  )
}
export async function zhPage(p: Params, key: string) {
  const site = await zhSite(p)
  if (!site) return null
  const path = route(p, key),
    item = items.find((i) => i.path === path)
  if (p.slug && !item) notFound()
  const edits = await readEdits(site.id)
  if (!key) return <SinoTileHome site={site} zh />
  if (key === 'about') return <SinoTileAbout site={site} zh />
  if (key === 'guides') {
    const g = guides.find((g) => g.slug === p.slug)
    return g ? (
      <GuideDetail site={site} guide={editedGuide(g, edits)} zh />
    ) : (
      <GuideIndex site={site} zh />
    )
  }
  if (key === 'products' || key === 'materials' || key === 'solutions' || key === 'specs') {
    const page = matrixPages.find((m) => m.slug === p.slug && m.dimension === key)
    return page ? (
      <MatrixDetail site={site} page={page} zh />
    ) : (
      <MatrixIndex site={site} dimension={key} zh />
    )
  }
  return null
}
