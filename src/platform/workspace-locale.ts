import { cookies } from 'next/headers'
import { isSiteLocale, type SiteLocale } from './site-locales'

export const WORKSPACE_LOCALE_COOKIE = 'payload-workspace-locale'

// The interface remains Chinese. This value selects the content being edited.
export async function resolveWorkspaceLocale(
  enabledLocales: readonly string[],
  siteDefaultLocale: SiteLocale,
): Promise<{ activeLocale: SiteLocale; managingLocale: SiteLocale }> {
  let activeLocale = enabledLocales.includes(siteDefaultLocale) ? siteDefaultLocale
    : enabledLocales.find(isSiteLocale) || siteDefaultLocale
  try {
    const raw = (await cookies()).get(WORKSPACE_LOCALE_COOKIE)?.value
    if (raw && isSiteLocale(raw) && enabledLocales.includes(raw)) activeLocale = raw
  } catch {
    // Outside a request, use the site's default content language.
  }
  return { activeLocale, managingLocale: activeLocale }
}
