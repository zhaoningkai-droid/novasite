import { cookies } from 'next/headers'
import { isSiteLocale, type SiteLocale } from './site-locales'

export const WORKSPACE_LOCALE_COOKIE = 'payload-workspace-locale'

export async function resolveWorkspaceLocale(
  enabledLocales: readonly string[],
  siteDefaultLocale: SiteLocale,
): Promise<SiteLocale> {
  try {
    const raw = (await cookies()).get(WORKSPACE_LOCALE_COOKIE)?.value
    if (raw && isSiteLocale(raw) && enabledLocales.includes(raw)) {
      return raw
    }
  } catch {
    // Fallback when invoked outside a Next.js request scope
  }
  return siteDefaultLocale
}
