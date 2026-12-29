import { isSiteLocale, type SiteLocale } from '@/platform/site-locales'
import type { UploadedImageAsset } from './schema'

export function resolvePublicLocales(
  targetLocales: readonly string[],
  defaultLocale: string,
): SiteLocale[] {
  const locales = [...new Set(targetLocales.filter(isSiteLocale))]
  if (!locales.length) throw new Error('至少选择一种网站公开语言。')
  if (!isSiteLocale(defaultLocale) || !locales.includes(defaultLocale))
    throw new Error('网站默认语言必须包含在已选择的公开语言中。')
  return locales
}

function normalizedAssetName(value: string): string {
  return value
    .replace(/\.[^.]+$/, '')
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export function matchUploadedImages(
  productTitle: string,
  images: readonly UploadedImageAsset[],
): UploadedImageAsset[] {
  const title = normalizedAssetName(productTitle)
  if (!title) return []
  const matches = images.filter((image) => {
    const filename = normalizedAssetName(image.filename)
    return filename === title || filename.startsWith(title + ' ') || filename.endsWith(' ' + title)
  })
  // Similar filenames are intentionally left for an operator to resolve.
  return matches.length === 1 ? [matches[0]] : []
}

export function sanitizeSessionImages(
  requested: readonly UploadedImageAsset[],
  sessionImages: readonly UploadedImageAsset[],
): UploadedImageAsset[] {
  const allowed = new Map(sessionImages.map((image) => [image.id, image]))
  const result: UploadedImageAsset[] = []
  for (const image of requested) {
    const owned = allowed.get(image.id)
    if (!owned || owned.url !== image.url || owned.filename !== image.filename)
      throw new Error('图片列表与当前建站任务不匹配，请重新选择当前任务中上传的图片。')
    if (!result.some((item) => item.id === owned.id)) result.push(owned)
  }
  return result
}
