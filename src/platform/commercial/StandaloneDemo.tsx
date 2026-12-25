import { notFound } from 'next/navigation'
import { demoDataset, withDemoSource, standaloneKeys } from './demo-data'
import { getLegacyTemplate } from '@/platform/legacy-template-catalog'
import { getNewTemplate } from '@/platform/new-templates/registry'
import { TemplateShell } from '@/platform/new-templates/Shell'
import { renderTemplatePage } from '@/platform/new-templates/render'
import { LegacyHome } from '@/platform/legacy-templates/LegacyHome'
import { LegacyShell } from '@/platform/legacy-templates/LegacyShell'
import { ReferenceTenantShell } from '@/platform/reference-templates/TenantShell'
import { isReferenceKey } from '@/platform/reference-templates/keys'
import { DemoBoundary } from './DemoBoundary'

export const hasStandaloneDemo = (key: string) => standaloneKeys.includes(key)

export async function StandaloneDemo({
  templateKey, locale, path = [], search = {},
}: {
  templateKey: string
  locale: string
  path?: string[]
  search?: {category?: string | string[]; page?: string | string[]}
}) {
  if (locale !== 'zh' || !hasStandaloneDemo(templateKey)) notFound()
  const {site,source} = demoDataset(templateKey)
  const base = '/template-demo/' + templateKey + '/zh'
  const legacy = getLegacyTemplate(templateKey)
  const template = getNewTemplate(templateKey)
  return withDemoSource(source, async () => {
    let result
    if (legacy) {
      site.selectedTemplate = {key:templateKey} as typeof site.selectedTemplate
      const content = !path.length ? await LegacyHome({site,locale:'zh',base})
        : await renderTemplatePage({
          site,locale:'zh',base,path,search,preview:true,
          template:getNewTemplate('interior-575-v1')!,
        })
      result = await LegacyShell({site,locale:'zh',base,children:content})
    } else {
      if (!template) notFound()
      const content = await renderTemplatePage({site,locale:'zh',template,base,path,search,preview:true})
      result = isReferenceKey(templateKey)
        ? await ReferenceTenantShell({site,locale:'zh',templateKey,base,preview:true,children:content})
        : await TemplateShell({site,locale:'zh',template,base,preview:true,children:content})
    }
    return <DemoBoundary>
      <aside className="sample-notice">模板演示 · 示例品牌与资料仅作展示 · 询盘不发送</aside>
      {result}
    </DemoBoundary>
  })
}
