export type AiBuilderStatus =
  | 'draft'
  | 'analyzed'
  | 'building'
  | 'preview'
  | 'confirmed'
  | 'delivered'

export interface UploadedImageAsset {
  id: number
  filename: string
  url: string
}

export interface RecommendedTemplate {
  key: string
  name: string
  reason: string
  score: number
}

export interface AiSiteDraft {
  companyName: string
  englishName: string
  suggestedSlug: string
  industry: string
  tagline: string
  primaryColor: string
  accentColor: string
  contact: {
    email: string
    phone: string
    whatsapp: string
    address: string
  }
  homepage: {
    banners: Array<{
      title: string
      description: string
      imageUrl: string
    }>
    advantagesTitle: string
    advantages: Array<{
      title: string
      description: string
    }>
    companyIntroTitle: string
    companyIntro: string
    strengthTitle: string
    strengthItems: Array<{
      value: string
      unit: string
      label: string
    }>
    casesTitle: string
    categoriesTitle: string
    productsTitle: string
    newsTitle: string
    faqTitle: string
    inquiryTitle: string
    inquiryDescription: string
  }
  about: {
    title: string
    intro: string
    certificates: string
  }
  seo: {
    titleSuffix: string
    defaultDescription: string
  }
  categories: Array<{
    name: string
    description: string
  }>
  products: Array<{
    title: string
    model?: string
    category: string
    summary: string
    detailHtml: string
    keywords: string
    tags: string[]
    featured: boolean
    imageMediaId?: number
    imageMediaIds?: number[]
    imageUrl?: string
    specs: Array<{
      group: string
      label: string
      value: string
    }>
  }>
  cases: Array<{
    title: string
    summary: string
    industry: string
    country: string
  }>
  faqs: Array<{
    question: string
    answer: string
    category: string
  }>
}

export interface AiBuildSummary {
  tenantId: number
  slug: string
  name: string
  previewUrl: string
  zhPreviewUrl: string
  createdCounts: {
    categories: number
    products: number
    cases: number
    faqs: number
  }
  translationSubmitted: number
  warnings: string[]
}

export interface AiBuilderSession {
  id: string
  tenantId: number | null
  status: AiBuilderStatus
  title: string
  rawText: string
  uploadedImages: UploadedImageAsset[]
  aiDraft: AiSiteDraft | null
  recommendedTemplates: RecommendedTemplate[]
  selectedTemplateKey: string
  targetLocales: string[]
  defaultLocale: string
  buildSummary: AiBuildSummary | null
  createdBy: number | null
  createdAt: string
  updatedAt: string
}
