type MediaLike = { url?: string | null }
type ProductLike = { gallery?: unknown; externalImages?: unknown }

export const productImageURLs = (product: ProductLike): string[] => {
  const galleryUrls = Array.isArray(product.gallery)
    ? product.gallery.flatMap((item) =>
        typeof item === 'object' && item && typeof (item as MediaLike).url === 'string'
          ? [(item as MediaLike).url as string]
          : [],
      )
    : []
  const externalUrls = Array.isArray(product.externalImages)
    ? product.externalImages.flatMap((item) =>
        typeof item === 'object' && item && typeof (item as MediaLike).url === 'string' && (item as MediaLike).url
          ? [(item as MediaLike).url as string]
          : [],
      )
    : []
  return [...new Set([...galleryUrls, ...externalUrls])]
}

export const productCoverURL = (product: ProductLike, fallback: string) => productImageURLs(product)[0] || fallback

type MediaVariant = { url?: string | null; width?: number | null }
export type ProductImagePreview = { src: string; srcSet?: string; thumbnail?: string }

/** Use existing Payload image sizes for display, retaining the original for zoom. */
export function productImagePreviews(product: ProductLike): Record<string, ProductImagePreview> {
  const previews: Record<string, ProductImagePreview> = {}
  if (!Array.isArray(product.gallery)) return previews
  for (const entry of product.gallery) {
    if (!entry || typeof entry !== 'object') continue
    const media = entry as { url?: string; sizes?: Record<string, MediaVariant | null> }
    if (!media.url || !media.sizes) continue
    const sizes = media.sizes
    const variants = [sizes.small, sizes.medium, sizes.large]
      .filter((item): item is MediaVariant & { url: string; width: number } =>
        Boolean(item?.url && item.width && item.width > 0))
    if (!variants.length) continue
    const unique = [...new Map(variants.map(item => [item.width, item])).values()]
    previews[media.url] = {
      src: unique[0].url,
      srcSet: unique.map(item => `${item.url} ${item.width}w`).join(', '),
      thumbnail: sizes.thumbnail?.url || unique[0].url,
    }
  }
  return previews
}
