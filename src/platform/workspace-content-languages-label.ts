import { localeOptions, type SiteLocale } from './site-locales'
export const contentLanguageName = (locale: SiteLocale) =>
  localeOptions.find((item) => item.code === locale)?.label || locale
