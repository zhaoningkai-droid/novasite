import { demoLocales } from './demo-capabilities'

/** Reuse the pre-existing preview destinations from SiteManager, and route remaining templates to standalone demos. */
export function originalDemoPath(key: string, locale = 'zh'): string | null {
  if (key === 'trinasolar-energy-v1' || key === 'spec-supply-v1')
    return '/template-demo/' + key + '/en'
  if (['executive-industrial-pro-v1','plush-607-v1','plush-712-v1','allynav-v1'].includes(key))
    return '/template-demo/' + key + '/zh'
  if (key === 'power-705-v1' || key === 'autoparts-571-v1')
    return '/template-demo/' + key + '/' +
      (['zh','en','es','ar','id','de'].includes(locale) ? locale : 'zh')
  if (demoLocales(key).length > 0)
    return '/template-demo/' + key + '/zh'
  return null
}

export function originalCompanyPreview(company: string, key: string, locale: string) {
  return '/template-preview/' + encodeURIComponent(company) + '/' +
    encodeURIComponent(key) + '/' + encodeURIComponent(locale)
}
