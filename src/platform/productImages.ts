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
