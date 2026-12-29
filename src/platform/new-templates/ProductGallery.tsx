'use client'

import { useState } from 'react'
import type { ProductImagePreview } from '@/platform/productImages'
import type { SiteLocale } from '@/platform/site-locales'
import { ImageZoom } from './ImageZoom'

export function ProductGallery({ images, title, locale = 'en', previews = {} }: { images: string[]; title: string; locale?: SiteLocale; previews?: Record<string, ProductImagePreview> }) {
  const [selected, setSelected] = useState(0)
  const active = selected < images.length ? selected : 0
  if (!images.length) return null

  return (
    <div className="nt-product-gallery">
      <ImageZoom src={images[active]} alt={title} locale={locale}>
        <span className="nt-gallery-main">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previews[images[active]]?.src || images[active]} srcSet={previews[images[active]]?.srcSet} sizes="(max-width: 760px) 100vw, 50vw" alt={`${title} ${active + 1}`} width="800" height="800" />
        </span>
      </ImageZoom>
      {images.length > 1 ? (
        <div className="nt-gallery-thumbnails" role="group" aria-label={title}>
          {images.map((image, index) => (
            <button type="button" key={`${image}-${index}`} aria-label={`${title} ${index + 1}`}
              aria-pressed={active === index} onClick={() => setSelected(index)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previews[image]?.thumbnail || image} alt="" width="100" height="100" loading="lazy" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
