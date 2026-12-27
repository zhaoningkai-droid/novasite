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
    category: string
    summary: string
    detailHtml: string
    keywords: string
    tags: string[]
    featured: boolean
    imageMediaId?: number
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

const INDUSTRY_PLACEHOLDERS: Array<{ keywords: RegExp; urls: string[] }> = [
  {
    keywords: /建筑|建材|瓦|砖|古建|石材|门窗|装修|陶瓷|瓷砖/,
    urls: [
      '/images/showcase-external/k607.webp',
      '/images/showcase-external/k608.webp',
      '/images/showcase-external/k635.webp',
      '/images/showcase-external/k672.webp',
    ],
  },
  {
    keywords: /能源|光伏|储能|电气|电力|电源|锂电|环保|节能|水处理/,
    urls: [
      '/images/showcase-external/655.webp',
      '/images/showcase-external/704.webp',
      '/images/showcase-external/k712.webp',
      '/images/showcase-external/k717.webp',
    ],
  },
  {
    keywords: /机械|工业|装备|五金|紧固件|阀门|泵|模具|自动化|数控|农业|科技/,
    urls: [
      '/images/showcase-external/535.webp',
      '/images/showcase-external/571.webp',
      '/images/showcase-external/575.webp',
      '/images/showcase-external/705.webp',
    ],
  },
  {
    keywords: /家居|轻工|玩具|礼品|纺织|服装|包装|日用|消费/,
    urls: [
      '/images/showcase-external/710.webp',
      '/images/showcase-external/714.webp',
      '/images/showcase-external/715.webp',
      '/images/showcase-external/k520.webp',
    ],
  },
]

const DEFAULT_PLACEHOLDERS = [
  '/images/showcase-external/default.webp',
  '/images/showcase-external/721.webp',
  '/images/showcase-external/247.webp',
  '/images/showcase-external/k675.webp',
]

/** 根据行业关键词挑选内置静态占位图，保证无图产品与 Banner 也可完整预览。 */
export function pickIndustryPlaceholder(industry: string, index = 0): string {
  const matched = INDUSTRY_PLACEHOLDERS.find((item) => item.keywords.test(industry || ''))
  const pool = matched?.urls || DEFAULT_PLACEHOLDERS
  return pool[Math.abs(index) % pool.length]
}
