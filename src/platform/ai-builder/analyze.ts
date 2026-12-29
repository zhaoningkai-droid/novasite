import {
  type AiSiteDraft,
  type RecommendedTemplate,
  type UploadedImageAsset,
} from './schema'
import { matchUploadedImages } from './rules'

export interface AvailableTemplateInfo {
  id: number
  key: string
  name: string
  description?: string | null
}

function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return cleaned || `site-${Date.now().toString(36)}`
}

function isValidImageUrl(url: string, images: UploadedImageAsset[]): boolean {
  if (!url) return false
  if (images.some((img) => img.url === url)) return true
  return false
}

function normalizeDraft(
  rawDraft: Partial<AiSiteDraft> | undefined,
  images: UploadedImageAsset[],
  defaultLocale = 'en',
): AiSiteDraft {
  const isChinese = defaultLocale === 'zh'
  const industry = String(rawDraft?.industry || (isChinese ? '待补充行业' : 'Industry to confirm')).trim()
  const companyName = String(rawDraft?.companyName || (isChinese ? '待补充企业名称' : 'Company name pending')).trim()
  const englishName = String(rawDraft?.englishName || companyName).trim()

  const rawBanners = Array.isArray(rawDraft?.homepage?.banners) ? rawDraft!.homepage!.banners : []
  const banners = (
    rawBanners.length
      ? rawBanners
      : [
          {
            title: companyName,
            description: rawDraft?.tagline || '',
            imageUrl: '',
          },
        ]
  )
    .slice(0, 3)
    .map((b) => {
      const candidate = String(b.imageUrl || '').trim()
      return {
        title: String(b.title || companyName).trim(),
        description: String(b.description || '').trim(),
        // 仅保留真实上传图片，否则留空由模板自带高清背景图兜底，绝不使用假路径覆盖模板背景
        imageUrl: isValidImageUrl(candidate, images) ? candidate : '',
      }
    })

  const rawProducts = Array.isArray(rawDraft?.products) ? rawDraft!.products : []
  const products = rawProducts
    .filter((p) => p && String(p.title || '').trim())
    .slice(0, 100)
    .map((p) => {
      const title = String(p.title).trim()
      const matched = matchUploadedImages(title, images)
      const rawUrl = String(p.imageUrl || '').trim()
      return {
        title,
        category: String(p.category || '主营产品').trim(),
        summary: String(p.summary || title).trim(),
        model: String(p.model || '').trim(),
        detailHtml: String(p.detailHtml || '').trim(),
        keywords: String(p.keywords || title).trim(),
        tags: Array.isArray(p.tags)
          ? p.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 5)
          : [String(p.category || '主营产品').trim()],
        featured: Boolean(p.featured),
        imageMediaIds: matched.map((item) => item.id),
        imageMediaId: matched[0]?.id,
        imageUrl: matched[0]?.url || (isValidImageUrl(rawUrl, images) ? rawUrl : ''),
        specs: Array.isArray(p.specs)
          ? p.specs
              .filter((s) => s && String(s.label || '').trim() && String(s.value || '').trim())
              .map((s) => ({
                group: String(s.group || '技术参数').trim(),
                label: String(s.label).trim(),
                value: String(s.value).trim(),
              }))
          : [],
      }
    })

  const categoryMap = new Map<string, string>()
  if (Array.isArray(rawDraft?.categories)) {
    for (const c of rawDraft.categories) {
      if (c && String(c.name || '').trim()) {
        categoryMap.set(String(c.name).trim(), String(c.description || '').trim())
      }
    }
  }
  for (const p of products) {
    if (!categoryMap.has(p.category)) categoryMap.set(p.category, `${p.category}系列产品`)
  }
  if (!categoryMap.size) categoryMap.set('待确认分类', '')

  const categories = [...categoryMap.entries()].map(([name, description]) => ({ name, description }))

  return {
    companyName,
    englishName,
    suggestedSlug: sanitizeSlug(String(rawDraft?.suggestedSlug || englishName)),
    industry,
    tagline: String(rawDraft?.tagline || '').trim(),
    primaryColor: /^#[0-9a-fA-F]{6}$/.test(String(rawDraft?.primaryColor || ''))
      ? String(rawDraft!.primaryColor)
      : '#0B3B60',
    accentColor: /^#[0-9a-fA-F]{6}$/.test(String(rawDraft?.accentColor || ''))
      ? String(rawDraft!.accentColor)
      : '#F97316',
    contact: {
      email: String(rawDraft?.contact?.email || '').trim(),
      phone: String(rawDraft?.contact?.phone || '').trim(),
      whatsapp: String(rawDraft?.contact?.whatsapp || '').trim(),
      address: String(rawDraft?.contact?.address || '').trim(),
    },
    homepage: {
      banners,
      advantagesTitle: String(rawDraft?.homepage?.advantagesTitle || '').trim(),
      advantages:
        Array.isArray(rawDraft?.homepage?.advantages) && rawDraft.homepage!.advantages.length
          ? rawDraft.homepage!.advantages.slice(0, 4).map((a) => ({
              title: String(a.title || '').trim(),
              description: String(a.description || '').trim(),
            }))
          : [],
      companyIntroTitle: String(rawDraft?.homepage?.companyIntroTitle || `关于 ${companyName}`).trim(),
      companyIntro: String(
        rawDraft?.homepage?.companyIntro || '',
      ).trim(),
      strengthTitle: String(rawDraft?.homepage?.strengthTitle || '').trim(),
      strengthItems:
        Array.isArray(rawDraft?.homepage?.strengthItems) && rawDraft.homepage!.strengthItems.length
          ? rawDraft.homepage!.strengthItems.slice(0, 4).map((s) => ({
              value: String(s.value || '').trim(),
              unit: String(s.unit || '').trim(),
              label: String(s.label || '').trim(),
            }))
          : [],
      casesTitle: String(rawDraft?.homepage?.casesTitle || '').trim(),
      categoriesTitle: String(rawDraft?.homepage?.categoriesTitle || '按分类选型').trim(),
      productsTitle: String(rawDraft?.homepage?.productsTitle || '推荐产品').trim(),
      newsTitle: String(rawDraft?.homepage?.newsTitle || '采购与交付指南').trim(),
      faqTitle: String(rawDraft?.homepage?.faqTitle || '常见问题').trim(),
      inquiryTitle: String(rawDraft?.homepage?.inquiryTitle || '提交需求获取选型与报价').trim(),
      inquiryDescription: String(
        rawDraft?.homepage?.inquiryDescription || '请留下产品名称、规格数量及收货国家，我们将在 24 小时内回复。',
      ).trim(),
    },
    about: {
      title: String(rawDraft?.about?.title || `关于 ${companyName}`).trim(),
      intro: String(
        rawDraft?.about?.intro || '',
      ).trim(),
      certificates: String(rawDraft?.about?.certificates || '').trim(),
    },
    seo: {
      titleSuffix: String(rawDraft?.seo?.titleSuffix || companyName).trim(),
      defaultDescription: String(
        rawDraft?.seo?.defaultDescription || '',
      ).trim(),
    },
    categories,
    products,
    cases: Array.isArray(rawDraft?.cases)
      ? rawDraft!.cases
          .filter((c) => c && String(c.title || '').trim())
          .slice(0, 8)
          .map((c) => ({
            title: String(c.title).trim(),
            summary: String(c.summary || c.title).trim(),
            industry: String(c.industry || industry).trim(),
            country: String(c.country || '').trim(),
          }))
      : [],
    faqs: Array.isArray(rawDraft?.faqs)
      ? rawDraft!.faqs
          .filter((f) => f && String(f.question || '').trim() && String(f.answer || '').trim())
          .slice(0, 12)
          .map((f) => ({
            question: String(f.question).trim(),
            answer: String(f.answer).trim(),
            category: String(f.category || '采购与交付').trim(),
          }))
      : [],
  }
}

export async function analyzeRawMaterials(input: {
  rawText: string
  uploadedImages: UploadedImageAsset[]
  templates: AvailableTemplateInfo[]
  defaultLocale?: string
}): Promise<{
  draft: AiSiteDraft
  recommendedTemplates: RecommendedTemplate[]
}> {
  if (input.rawText.length > 45_000)
    throw new Error(`资料共 ${input.rawText.length} 字符，超过 AI 单次分析 45000 字符上限。请按产品分批分析，避免末尾产品遗漏。`)
  const apiKey = process.env.DEEPSEEK_API_KEY
  if (!apiKey) {
    throw new Error('未配置 DEEPSEEK_API_KEY，无法调用 AI 智能分析')
  }
  const model = process.env.DEEPSEEK_MODEL || 'deepseek-chat'
  const outputLanguage = ({ en: 'English', zh: 'Simplified Chinese', es: 'Spanish', de: 'German', fr: 'French', ru: 'Russian', ja: 'Japanese', ko: 'Korean', ar: 'Arabic', pt: 'Portuguese' } as Record<string, string>)[input.defaultLocale || 'en'] || 'English'
  const templateListText = input.templates
    .map((t) => `- key: "${t.key}", name: "${t.name}"`)
    .join('\n')
  const imageNames = input.uploadedImages.map((img) => img.filename).join(', ')

  const systemPrompt = `你是资深 B2B 外贸独立站架构师。请根据用户提供的杂乱企业资料（文本、表格摘要、图片文件名），提取并生成一份结构完整、可直接建站的${outputLanguage}网站数据包（JSON）以及 Top 3 推荐模板。

除公司注册名称、品牌名、产品型号、标准名称等必须保留原文的专有信息外，所有面向访客的文案字段必须使用${outputLanguage}。不得在英文文案中夹带中文解释或括号翻译。内部 JSON 字段名及推荐模板 key/name 可以保持原格式。

严格要求：
1. 严禁虚构客户未提供的具体认证编号、专利号、虚假年份、虚构工厂面积或虚假合作客户名；若资料未提及具体数值，strengthItems 可留空数组 []，文案保持专业克制。
2. suggestedSlug 仅使用小写英文、数字和连字符（例如 "dexin-ancient-tile"）。
3. 为每个产品提取合理的分类（category）、一句列表摘要（summary）、规范详情 HTML（detailHtml，使用对应输出语言组织产品概览及主要特点小标题）以及规格参数数组（specs: [{group, label, value}]）。
4. 只抽取资料明确支持的事实。没有证据的产品规格、型号、材料、认证、交期、产能、工厂能力、客户案例和 FAQ 必须留空，不要补写常识性推测或销售承诺。
5. 从下方可用模板列表中推荐最匹配的 Top 3 模板（recommendedTemplates），给出推荐理由和 0-100 匹配分：
${templateListText}
6. banners[].imageUrl 必须输出空字符串 ""，严禁编造任何本地图片路径（例如 /images/banner-1.jpg）。

必须返回严格 JSON，格式如下：
{
  "draft": {
    "companyName": "", "englishName": "", "suggestedSlug": "", "industry": "", "tagline": "",
    "primaryColor": "#0B3B60", "accentColor": "#F97316",
    "contact": { "email": "", "phone": "", "whatsapp": "", "address": "" },
    "homepage": {
      "banners": [{ "title": "", "description": "", "imageUrl": "" }],
      "advantagesTitle": "", "advantages": [{ "title": "", "description": "" }],
      "companyIntroTitle": "", "companyIntro": "",
      "strengthTitle": "", "strengthItems": [{ "value": "", "unit": "", "label": "" }],
      "casesTitle": "", "categoriesTitle": "", "productsTitle": "", "newsTitle": "", "faqTitle": "",
      "inquiryTitle": "", "inquiryDescription": ""
    },
    "about": { "title": "", "intro": "", "certificates": "" },
    "seo": { "titleSuffix": "", "defaultDescription": "" },
    "categories": [{ "name": "", "description": "" }],
    "products": [{ "title": "", "model": "", "category": "", "summary": "", "detailHtml": "", "keywords": "", "tags": [""], "featured": true, "specs": [{ "group": "", "label": "", "value": "" }] }],
    "cases": [{ "title": "", "summary": "", "industry": "", "country": "" }],
    "faqs": [{ "question": "", "answer": "", "category": "" }]
  },
  "recommendedTemplates": [{ "key": "", "name": "", "reason": "", "score": 95 }]
}`

  const userPrompt = `【客户原始资料】\n${input.rawText.slice(0, 45_000)}\n\n【已上传图片文件名】\n${imageNames || '暂无上传图片（需运营人员稍后为产品补充或指定图片）'}`

  const response = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    cache: 'no-store',
    signal: AbortSignal.timeout(90_000),
    headers: {
      authorization: `Bearer ${apiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model,
      stream: false,
      response_format: { type: 'json_object' },
      max_tokens: 8192,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  })

  if (!response.ok) {
    throw new Error(`AI 服务请求失败（HTTP ${response.status}）`)
  }
  const payload = (await response.json()) as {
    choices?: Array<{ finish_reason?: string; message?: { content?: string } }>
  }
  if (payload.choices?.[0]?.finish_reason === 'length')
    throw new Error('AI 输出达到单次长度上限，草稿可能不完整。请分批整理产品资料后重试，不能直接发布该草稿。')
  const rawContent = payload.choices?.[0]?.message?.content
  if (!rawContent) {
    throw new Error('AI 未返回有效内容，请重试')
  }

  let parsed: {
    draft?: Partial<AiSiteDraft>
    recommendedTemplates?: Array<Partial<RecommendedTemplate>>
  }
  try {
    parsed = JSON.parse(rawContent)
  } catch {
    throw new Error('AI 返回格式解析失败，请重试')
  }

  const draft = normalizeDraft(parsed.draft, input.uploadedImages, input.defaultLocale || 'en')
  const validTemplateMap = new Map(input.templates.map((t) => [t.key, t]))
  const recommendedTemplates: RecommendedTemplate[] = []

  if (Array.isArray(parsed.recommendedTemplates)) {
    for (const item of parsed.recommendedTemplates) {
      const tpl = item?.key ? validTemplateMap.get(String(item.key)) : undefined
      if (tpl && !recommendedTemplates.some((r) => r.key === tpl.key)) {
        recommendedTemplates.push({
          key: tpl.key,
          name: tpl.name,
          reason: String(item.reason || '契合行业展示与产品规格呈现').trim(),
          score: Number(item.score) || 90,
        })
      }
    }
  }
  for (const tpl of input.templates) {
    if (recommendedTemplates.length >= 3) break
    if (!recommendedTemplates.some((r) => r.key === tpl.key)) {
      recommendedTemplates.push({
        key: tpl.key,
        name: tpl.name,
        reason: '通用外贸企业官网适配模板（支持随时无损切换）',
        score: 82 - recommendedTemplates.length * 4,
      })
    }
  }

  return { draft, recommendedTemplates: recommendedTemplates.slice(0, 3) }
}
