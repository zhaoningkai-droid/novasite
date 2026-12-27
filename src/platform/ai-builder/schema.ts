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
      '/sites/sinotile/products/glazed-roof-tiles.webp',
      '/sites/sinotile/products/grey-clay-roof-tiles.webp',
      '/sites/sinotile/products/traditional-chinese-grey-bricks.webp',
      '/sites/sinotile/products/chinese-brick-carving.webp',
      '/sites/sinotile/products/chinese-screen-walls.webp',
      '/sites/sinotile/products/clay-lattice-windows.webp',
      '/sites/sinotile/products/roof-ridge-ornaments-and-beasts.webp',
      '/sites/sinotile/products/courtyard-roof.webp',
    ],
  },
  {
    keywords: /能源|光伏|储能|电气|电力|电源|锂电|环保|节能|水处理|机械|工业|装备|五金|紧固件|阀门|泵|模具|自动化|数控|农业|科技/,
    urls: [
      '/sites/allynav/product-gnss.png',
      '/sites/allynav/product-steer.png',
      '/sites/allynav/Precision-Agriculture-Solutions.png',
      '/sites/allynav/Geospatial-Solutions-c.png',
      '/sites/allynav/Orchard-Robots-2.png',
      '/sites/allynav/Agricultural-Robotics-1.png',
    ],
  },
]

const DEFAULT_PLACEHOLDERS = [
  '/sites/sinotile/products/courtyard-roof.webp',
  '/sites/allynav/Geospatial-Solutions-c.png',
  '/sites/sinotile/products/thin-grey-brick-veneer.webp',
  '/sites/allynav/Precision-Agriculture-Solutions.png',
]

/** 根据行业关键词挑选真实高清产品/场景占位图，绝不使用网页截图。 */
export function pickIndustryPlaceholder(industry: string, index = 0): string {
  const matched = INDUSTRY_PLACEHOLDERS.find((item) => item.keywords.test(industry || ''))
  const pool = matched?.urls || DEFAULT_PLACEHOLDERS
  return pool[Math.abs(index) % pool.length]
}
