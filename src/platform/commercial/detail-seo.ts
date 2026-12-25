import { getPayload } from 'payload'
import config from '@payload-config'
import type { Tenant } from '@/payload-types'
import { getBaseURL, isSiteLocale } from '@/platform/site'

export async function detailAlternates(
  site: Tenant, locale: string, section: 'products' | 'news' | 'cases' | 'posts',
  slug: string, siteSlug: string,
) {
  const payload = await getPayload({ config })
  const base = getBaseURL(site, siteSlug)
  const path = '/' + (section === 'posts' ? 'blog' : section) + '/' + encodeURIComponent(slug)
  const enabled = [...new Set(site.enabledLocales || [site.defaultLocale])].filter(isSiteLocale)
  const translated = await Promise.all(enabled.map(async language => {
    const result = await payload.find({
      collection: section, locale: language, fallbackLocale: false, depth: 0, limit: 1,
      overrideAccess: true, draft: false,
      where: { and: [{ tenant: { equals: site.id } }, { slug: { equals: slug } }, { _status: { equals: 'published' } }] },
    })
    return result.docs[0]?.title?.trim() ? language : null
  }))
  const languages = Object.fromEntries(translated.filter((language): language is NonNullable<typeof language> => Boolean(language))
    .map(language => [language, base + '/' + language + path]))
  return {
    alternates: { canonical: base + '/' + locale + path, languages },
    ...(!languages[locale] ? { robots: { index: false, follow: false } } : {}),
  }
}
