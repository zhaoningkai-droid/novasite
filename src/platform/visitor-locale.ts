import { isSiteLocale, type SiteLocale } from './site-locales'

export const VISITOR_LOCALE_COOKIE = 'novasite-site-locale'

const COUNTRY_TO_LOCALE: Record<string, SiteLocale> = {
  CN: 'zh',
  TW: 'zh',
  HK: 'zh',
  MO: 'zh',
  US: 'en',
  GB: 'en',
  CA: 'en',
  AU: 'en',
  NZ: 'en',
  SG: 'en',
  IE: 'en',
  DE: 'de',
  AT: 'de',
  CH: 'de',
  ES: 'es',
  MX: 'es',
  AR: 'es',
  CO: 'es',
  CL: 'es',
  PE: 'es',
  VE: 'es',
  EC: 'es',
  FR: 'fr',
  BE: 'fr',
  LU: 'fr',
  PT: 'pt',
  BR: 'pt',
  RU: 'ru',
  BY: 'ru',
  KZ: 'ru',
  SA: 'ar',
  AE: 'ar',
  EG: 'ar',
  QA: 'ar',
  KW: 'ar',
  OM: 'ar',
  BH: 'ar',
  IQ: 'ar',
  JO: 'ar',
  MA: 'ar',
  DZ: 'ar',
  JP: 'ja',
  KR: 'ko',
  ID: 'id',
}

function readCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=')
    if (idx < 0) continue
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim())
    }
  }
  return null
}

export function resolveVisitorLocale(
  request: Request,
  enabledLocales: readonly string[],
  defaultLocale: SiteLocale,
): SiteLocale {
  const cookieLocale = readCookieValue(request.headers.get('cookie'), VISITOR_LOCALE_COOKIE)
  if (cookieLocale && isSiteLocale(cookieLocale) && enabledLocales.includes(cookieLocale)) {
    return cookieLocale
  }
  const country = (request.headers.get('cf-ipcountry') || '').trim().toUpperCase()
  const mapped = COUNTRY_TO_LOCALE[country]
  if (mapped && enabledLocales.includes(mapped)) {
    return mapped
  }
  return enabledLocales.includes(defaultLocale) ? defaultLocale : ((enabledLocales[0] as SiteLocale) || 'en')
}
