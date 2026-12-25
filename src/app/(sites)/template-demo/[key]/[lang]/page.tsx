import TrinasolarDemo from '@/platform/trinasolar-demo/Demo'
import { AllyDemo } from '@/platform/allynav-template'
import { isAllyKey } from '@/platform/allynav-template/key'
import { ReferenceDemo } from '@/platform/reference-templates/demo'
import { isReferenceKey } from '@/platform/reference-templates/keys'
import { notFound } from 'next/navigation'

import { ExecutiveTemplateDemo } from '@/platform/legacy-templates/ExecutiveTemplateDemo'
import type { ExecutiveDemoLocale } from '@/platform/legacy-templates/executive-demo-data'
import { IndustryDemo, industryDemoLocales } from '@/platform/industry-templates/demo'
import { isIndustryKey } from '@/platform/industry-templates/model'
import { StandaloneDemo, hasStandaloneDemo } from '@/platform/commercial/StandaloneDemo'
import type { SiteLocale } from '@/platform/site-locales'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ key: string; lang: string }> }

export default async function TemplateDemoPage({ params }: Props) {
  const { key, lang } = await params
  if (key === 'spec-supply-v1' && lang === 'en') {
    const { SupplyDemo } = await import('@/platform/antique-tile/SupplyDemo')
    return <SupplyDemo />
  }
  if (key === 'trinasolar-energy-v1') {
    if (lang !== 'en') notFound()
    return <TrinasolarDemo params={Promise.resolve({ slug: [] })} searchParams={Promise.resolve({})} />
  }
  if (isAllyKey(key)) return <AllyDemo locale={lang} />
  if (isReferenceKey(key)) return <ReferenceDemo templateKey={key} locale={lang} />
  if (isIndustryKey(key) && industryDemoLocales.some((locale) => locale === lang))
    return <IndustryDemo templateKey={key} locale={lang as Exclude<SiteLocale, 'ru'>} />
  if (key === 'executive-industrial-pro-v1' && (lang === 'zh' || lang === 'en')) {
    return <ExecutiveTemplateDemo locale={lang as ExecutiveDemoLocale} />
  }
  if (lang === 'zh' && hasStandaloneDemo(key)) {
    return <StandaloneDemo templateKey={key} locale={lang} />
  }
  notFound()
}
