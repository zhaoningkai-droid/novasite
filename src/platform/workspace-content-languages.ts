import type { Payload } from 'payload'
import type { User } from '@/payload-types'
import type { SiteLocale } from './site-locales'

type Collection = 'products' | 'news' | 'posts'
export type ContentLanguageInfo = {
  title: string
  locale: SiteLocale
  translated: boolean
}

export { contentLanguageName } from './workspace-content-languages-label'

// Read other languages for display only. Editors and writes always use the
// explicitly selected content locale, with Payload fallback disabled.
export async function workspaceContentLanguages(
  payload: Payload, user: User, collection: Collection, tenant: number,
  ids: number[], active: SiteLocale, enabled: SiteLocale[],
): Promise<Map<number, ContentLanguageInfo>> {
  const result = new Map<number, ContentLanguageInfo>()
  if (!ids.length) return result
  const others = enabled.filter((locale) => locale !== active)
  const rows = await Promise.all(others.map(async (locale) => {
    const found = await payload.find({
      collection, locale, fallbackLocale: false, draft: true, depth: 0,
      limit: ids.length, overrideAccess: false, user,
      where: { and: [{ tenant: { equals: tenant } }, { id: { in: ids } }] },
    })
    return { locale, docs: found.docs }
  }))
  for (const { locale, docs } of rows) for (const doc of docs) {
    const title = doc.title?.trim()
    if (title && !result.has(doc.id)) result.set(doc.id, { title, locale, translated: true })
  }
  return result
}
