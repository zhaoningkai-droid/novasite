import { cookies } from 'next/headers'
import { isSiteLocale, type SiteLocale } from './site-locales'

export const WORKSPACE_LOCALE_COOKIE = 'payload-workspace-locale'

export async function resolveWorkspaceLocale(
  enabledLocales: readonly string[],
  _siteDefaultLocale: SiteLocale,
): Promise<{ activeLocale: SiteLocale; managingLocale: SiteLocale | null }> {
  try {
    const raw = (await cookies()).get(WORKSPACE_LOCALE_COOKIE)?.value
    if (raw && raw !== 'zh' && isSiteLocale(raw) && enabledLocales.includes(raw)) {
      return { activeLocale: raw, managingLocale: raw }
    }
  } catch {
    // Fallback when invoked outside a Next.js request scope
  }
  return { activeLocale: 'zh', managingLocale: null }
}
