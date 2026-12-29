export const locales = ['zh', 'en', 'es', 'fr', 'de', 'pt', 'ru', 'ar', 'ja', 'ko', 'id'] as const

export type SiteLocale = (typeof locales)[number]

export const localeOptions: ReadonlyArray<{ code: SiteLocale; label: string }> = [
  { code: 'zh', label: '简体中文' },
  { code: 'en', label: '英语' },
  { code: 'es', label: '西班牙语' },
  { code: 'fr', label: '法语' },
  { code: 'de', label: '德语' },
  { code: 'pt', label: '葡萄牙语' },
  { code: 'ru', label: '俄语' },
  { code: 'ar', label: '阿拉伯语' },
  { code: 'ja', label: '日语' },
  { code: 'ko', label: '韩语' },
  { code: 'id', label: '印尼语' },
]

export const productTranslationTargets = [
  'en',
  'es',
  'fr',
  'de',
  'pt',
  'ru',
  'ar',
  'ja',
  'ko',
  'id',
] as const satisfies readonly SiteLocale[]

export const localeEnglishNames: Record<SiteLocale, string> = {
  zh: 'Simplified Chinese',
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  pt: 'Portuguese',
  ru: 'Russian',
  ar: 'Arabic',
  ja: 'Japanese',
  ko: 'Korean',
  id: 'Indonesian',
}

export const isSiteLocale = (value: string): value is SiteLocale =>
  locales.includes(value as SiteLocale)

/** Translation starts from the site's configured source/default language. Existing Chinese-first sites keep zh here. */
export function companyTranslationSourceLocale(company: {
  defaultLocale?: string | null
  enabledLocales?: readonly string[] | null
}): SiteLocale {
  return company.defaultLocale && isSiteLocale(company.defaultLocale)
    ? company.defaultLocale
    : 'en'
}

/** Translation follows this company's enabled sites; it never opens new language sites. */
export function companyTranslationTargets(company: {
  defaultLocale?: string | null
  enabledLocales?: readonly string[] | null
}): SiteLocale[] {
  const sourceLocale = companyTranslationSourceLocale(company)
  return [...new Set(company.enabledLocales || [])].filter(
    (locale): locale is SiteLocale => isSiteLocale(locale) && locale !== sourceLocale,
  )
}

/** Missing translations use the company's source language for display. */
export function siteFallbackLocale(value?: string | null): SiteLocale {
  return value && isSiteLocale(value) ? value : 'en'
}
