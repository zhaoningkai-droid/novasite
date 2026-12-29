import { describe, expect, it } from 'vitest'
import { productImagePreviews } from '@/platform/productImages'
import { productWhatsAppURL } from '@/platform/inquiry/product-whatsapp'
import { siteFallbackLocale } from '@/platform/site-locales'
import { inquiryRequiredFields } from '@/platform/inquiry/required-fields'

describe('stage 03 product experience', () => {
  it('uses existing media sizes and retains the original as the lookup key', () => {
    const previews = productImagePreviews({gallery: [
      {url:'/original.png',sizes:{thumbnail:{url:'/thumb.png'},small:{url:'/small.png',width:600},
        medium:{url:'/medium.png',width:900},large:{url:'/large.png',width:1400}}},
      {url:'/legacy.png'},
    ]})
    expect(previews['/original.png']).toEqual({src:'/small.png',thumbnail:'/thumb.png',
      srcSet:'/small.png 600w, /medium.png 900w, /large.png 1400w'})
    expect(previews['/legacy.png']).toBeUndefined()
  })
  it('does not create a WhatsApp link without a valid configured number', () => {
    expect(productWhatsAppURL('','Bolt','en')).toBeUndefined()
    expect(productWhatsAppURL('unknown','Bolt','en')).toBeUndefined()
    const url = new URL(productWhatsAppURL('+1 202 555 0123','Bolt & nut','en','https://site.test/product')!)
    expect(url.pathname).toBe('/12025550123')
    expect(url.searchParams.get('text')).toContain('Bolt & nut')
    expect(url.searchParams.get('text')).toContain('https://site.test/product')
  })
  it('uses the site source language and respects explicit phone requirements', () => {
    expect(siteFallbackLocale('zh')).toBe('zh')
    expect(siteFallbackLocale('invalid')).toBe('en')
    expect(inquiryRequiredFields().phone).toBe(false)
    expect(inquiryRequiredFields({phone:true}).phone).toBe(true)
  })
})
