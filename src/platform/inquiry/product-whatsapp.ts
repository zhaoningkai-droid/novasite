import type { SiteLocale } from '@/platform/site-locales'

const introductions: Record<SiteLocale, string> = {
  en: 'Hello, I would like to inquire about this product.',
  zh: '您好，我想咨询这个产品。',
  es: 'Hola, quisiera consultar sobre este producto.',
  fr: 'Bonjour, je souhaite me renseigner sur ce produit.',
  de: 'Hallo, ich möchte mich nach diesem Produkt erkundigen.',
  pt: 'Olá, gostaria de consultar sobre este produto.',
  ru: 'Здравствуйте, я хотел бы узнать об этом товаре.',
  ar: 'مرحباً، أود الاستفسار عن هذا المنتج.',
  ja: 'こんにちは。この製品について問い合わせたいです。',
  ko: '안녕하세요. 이 제품에 대해 문의하고 싶습니다.',
  id: 'Halo, saya ingin bertanya tentang produk ini.',
}

export function whatsappDigits(phone: string | null | undefined) {
  const digits = (phone || '').replace(/\D/g, '')
  return /^\d{7,15}$/.test(digits) ? digits : undefined
}

export function productWhatsAppURL(phone: string | null | undefined, product: string, locale: SiteLocale, page?: string) {
  const digits = whatsappDigits(phone)
  if (!digits) return undefined
  const message = [introductions[locale], product, page].filter(Boolean).join('\n')
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
}
