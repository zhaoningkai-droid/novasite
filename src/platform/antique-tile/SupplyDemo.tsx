import { ExecutiveTenantHeader } from '@/platform/legacy-templates/ExecutiveTenantHeader'
import { SupplyHome } from './SupplyHome'
import { SupplyFooter, SupplyBrand } from './SupplyFrame'
import { PreviewOnly, QuoteButton, FloatingChat } from './RFQForm'
import { SINO_TILE_SLUG, matrixByDimension } from './content'
import './antique-tile.css'
import './supply.css'

export function SupplyDemo() {
  const groups = (['products', 'materials', 'solutions', 'specs'] as const).map((key) => ({
    key,
    label: key[0].toUpperCase() + key.slice(1),
    href: '/' + key,
    children: matrixByDimension(key).map((p) => ({
      href: '/' + key + '/' + p.slug,
      label: p.title,
      summary: p.summary,
    })),
  }))
  return (
    <PreviewOnly>
      <div className="site-shell site-shell--executive sts-supply">
        <ExecutiveTenantHeader
          companyName="SinoTile Sourcing"
          siteSlug={SINO_TILE_SLUG}
          enabledLocales={['en']}
          locale="en"
          variant="sinotile"
          groups={groups}
          navigation={[
            ...groups,
            ...['guides', 'about', 'contact'].map((key) => ({
              key,
              href: '/' + key,
              label: key[0].toUpperCase() + key.slice(1),
            })),
          ]}
          brandSlot={<SupplyBrand href="/template-demo/spec-supply-v1/en" />}
          actionSlot={<QuoteButton compact subject="Template preview" label="Request a quote" />}
        />
        <div style={{ textAlign: 'center', padding: 8, background: '#f5f2ea', fontSize: 13 }}>
          Template preview · Sending disabled here. Catalog links open the SinoTile site.
        </div>
        <SupplyHome clean={false} demoOnly />
        <FloatingChat />
        <SupplyFooter slug={SINO_TILE_SLUG} clean={false} />
      </div>
    </PreviewOnly>
  )
}
