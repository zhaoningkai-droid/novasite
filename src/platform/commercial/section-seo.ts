import { copy, getBaseURL, getSite, isSiteLocale } from '../site'
export async function sectionMetadata(siteSlug:string, lang:string, path:string, titleKey:'products'|'news'|'cases'|'about'|'contact'|'blog') {
  if (!isSiteLocale(lang)) return {}
  const site=await getSite(siteSlug,lang)
  if (!site) return {}
  const base=getBaseURL(site,siteSlug), url=base+'/'+lang+path
  const locales=site.enabledLocales?.length?site.enabledLocales:[site.defaultLocale]
  return {title:copy[lang][titleKey],alternates:{canonical:url,languages:Object.fromEntries(locales.map(l=>[l,base+'/'+l+path]))},
    openGraph:{url,title:copy[lang][titleKey]}}
}
