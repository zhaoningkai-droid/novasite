import type { Payload, PayloadRequest } from 'payload'
import type { Tenant, User } from '@/payload-types'
import { safeImportSlug, textToLexical } from '@/platform/commercial/excel-import'
import type { SiteLocale } from '@/platform/site-locales'
import { queueProductTranslations } from '@/platform/product-translation/jobs'
import { queueContentTranslations } from '@/platform/content-translation/jobs'
import type { TranslationResource } from '@/platform/content-translation/resources'
import { type AiBuildSummary, type AiSiteDraft } from './schema'
import { resolvePublicLocales } from './rules'
import { getAiBuildAsset } from './store'
import type { UploadedImageAsset } from './schema'

function isUniqueSafeSlug(slug: string, existingSlugs: Set<string>): string {
  const base = slug
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42) || `site-${Date.now().toString(36)}`
  if (!existingSlugs.has(base)) return base
  for (let i = 2; i < 100; i++) {
    const candidate = `${base}-${i}`
    if (!existingSlugs.has(candidate)) return candidate
  }
  return `${base}-${Date.now().toString(36)}`
}

export async function buildSiteFromDraft(input: {
  payload: Payload
  user: User
  draft: AiSiteDraft
  selectedTemplateKey: string
  targetLocales: string[]
  defaultLocale: string
  existingTenantId?: number | null
  autoTranslate?: boolean
  onTenantReady?: (tenantId: number) => Promise<void>
  sessionId?: string
  uploadedImages?: UploadedImageAsset[]
}): Promise<AiBuildSummary> {
  const { payload, user, draft } = input
  const warnings: string[] = []
  const enabledLocales = resolvePublicLocales(input.targetLocales, input.defaultLocale)
  const defaultLocale = input.defaultLocale as SiteLocale

  const templatesRes = await payload.find({
    collection: 'templates',
    depth: 0,
    limit: 100,
    overrideAccess: true,
    where: { status: { equals: 'published' } },
  })
  const matchedTemplate = templatesRes.docs.find((t) => t.key === input.selectedTemplateKey)
  if (!matchedTemplate) {
    throw new Error('所选模板不存在或已停止使用，请重新选择可用模板。')
  }

  let tenant: Tenant
  if (input.existingTenantId && input.existingTenantId > 0) {
    tenant = await payload.findByID({
      collection: 'tenants',
      id: input.existingTenantId,
      depth: 0,
      overrideAccess: true,
    })
    if (!['building', 'draft'].includes(String(tenant.status)))
      throw new Error('为避免影响已上线网站，AI 填站只允许继续处理“搭建中/草稿”企业。')
    if (tenant.defaultLocale !== defaultLocale || !enabledLocales.every((locale) => tenant.enabledLocales?.includes(locale)) ||
      (tenant.enabledLocales || []).some((locale) => !enabledLocales.includes(locale)))
      throw new Error('现有企业的公开语言与当前任务不一致，请先核对语言配置后再继续。')
  } else {
    const allTenants = await payload.find({
      collection: 'tenants',
      depth: 0,
      limit: 500,
      overrideAccess: true,
    })
    const existingSlugs = new Set(allTenants.docs.map((t) => t.slug))
    const slug = isUniqueSafeSlug(draft.suggestedSlug || draft.englishName, existingSlugs)

    const fixedHomepage = {
      heroEyebrow: draft.industry,
      heroTitle: draft.homepage.banners[0]?.title || draft.companyName,
      heroDescription: draft.homepage.banners[0]?.description || draft.tagline,
      companyIntroTitle: draft.homepage.companyIntroTitle,
      companyIntro: draft.homepage.companyIntro,
      inquiryTitle: draft.homepage.inquiryTitle,
      inquiryDescription: draft.homepage.inquiryDescription,
      showStrength: draft.homepage.strengthItems.length > 0,
      strengthItems: draft.homepage.strengthItems,
      showCompanyIntro: true,
      showCases: draft.cases.length > 0,
      showFeaturedProducts: true,
      showNews: false,
      banners: draft.homepage.banners.map((b, idx) => ({
        title: b.title,
        description: b.description,
        desktopImage: b.imageUrl || '',
        mobileImage: b.imageUrl || '',
        sortOrder: idx,
      })),
      executiveHome: {
        advantagesTitle: draft.homepage.advantagesTitle,
        advantages: draft.homepage.advantages,
        strengthTitle: draft.homepage.strengthTitle,
        casesTitle: draft.homepage.casesTitle,
        categoriesTitle: draft.homepage.categoriesTitle,
        productsTitle: draft.homepage.productsTitle,
        newsTitle: draft.homepage.newsTitle,
        faqTitle: draft.homepage.faqTitle,
        introButtonLabel: '查看企业介绍',
      },
    }

    tenant = await payload.create({
      collection: 'tenants',
      locale: defaultLocale,
      overrideAccess: true,
      data: {
        name: draft.companyName,
        slug,
        status: 'building',
        defaultLocale,
        enabledLocales,
        selectedTemplate: matchedTemplate.id,
        templateVersion: matchedTemplate.version || '1.0.0',
        branding: {
          companyName: draft.companyName,
          headerText: draft.companyName,
          tagline: draft.tagline,
          primaryColor: draft.primaryColor,
          accentColor: draft.accentColor,
          heroImageURL: draft.homepage.banners[0]?.imageUrl || '',
        },
        contact: {
          email: draft.contact.email || undefined,
          phone: draft.contact.phone || undefined,
          whatsapp: draft.contact.whatsapp || undefined,
          address: draft.contact.address || undefined,
        },
        seo: {
          titleSuffix: draft.seo.titleSuffix || draft.companyName,
          defaultDescription: draft.seo.defaultDescription || draft.tagline,
        },
        fixedPages: {
          homepage: fixedHomepage as never,
          about: {
            title: draft.about.title || `关于 ${draft.companyName}`,
            intro: draft.about.intro || draft.homepage.companyIntro,
            certificates: draft.about.certificates || undefined,
          },
        },
      },
    })

    // A preview draft is not a commercial order. Do not assign a default plan or create a paid-client record before quote confirmation.
    warnings.push('预览草稿未绑定套餐和商业订单；报价确认后请在超级管理员商业管理中完成客户建档及开通。')

    // 创建默认主导航
    try {
      await payload.create({
        collection: 'site-navigation',
        overrideAccess: true,
        data: {
          tenant: tenant.id,
          title: defaultLocale === 'zh' ? '主导航' : 'Main navigation',
          localeCode: defaultLocale,
          footerIntro: draft.tagline,
          items: [
            { label: defaultLocale === 'zh' ? '首页' : 'Home', href: '/' },
            { label: defaultLocale === 'zh' ? '产品中心' : 'Products', href: '/products' },
            ...(draft.cases.length ? [{ label: defaultLocale === 'zh' ? '工程案例' : 'Projects', href: '/cases' }] : []),
            { label: defaultLocale === 'zh' ? '关于我们' : 'About us', href: '/about' },
            ...(draft.faqs.length ? [{ label: defaultLocale === 'zh' ? '常见问题' : 'FAQs', href: '/faqs' }] : []),
            { label: defaultLocale === 'zh' ? '联系我们' : 'Contact', href: '/contact' },
          ],
          quickLinks: [
            { label: defaultLocale === 'zh' ? '产品中心' : 'Products', href: '/products' },
            { label: defaultLocale === 'zh' ? '关于我们' : 'About us', href: '/about' },
            { label: defaultLocale === 'zh' ? '联系我们' : 'Contact', href: '/contact' },
          ],
        },
      })
    } catch {
      warnings.push('默认导航创建跳过，请在后台导航栏手动保存一次。')
    }
  }

  await input.onTenantReady?.(tenant.id)

  // Keep pre-build uploads private to their task, then materialize them inside
  // the new tenant's library once that tenant exists.
  const imageIDMap = new Map<number, number>()
  for (const image of input.uploadedImages || []) {
    if (image.id > 0) {
      imageIDMap.set(image.id, image.id)
      continue
    }
    const asset = input.sessionId ? await getAiBuildAsset(input.sessionId, image.id) : null
    if (!asset) {
      warnings.push(`图片“${image.filename}”暂存文件不存在，已跳过。`)
      continue
    }
    const media = await payload.create({
      collection: 'media',
      locale: defaultLocale,
      overrideAccess: true,
      user,
      data: { alt: image.filename.replace(/\.[^.]+$/, ''), tenant: tenant.id },
      file: { data: asset.bytes, mimetype: asset.mimeType, name: asset.filename, size: asset.bytes.length },
    })
    imageIDMap.set(image.id, Number(media.id))
  }

  // 1. 创建产品分类
  const categoryMap = new Map<string, number>()
  let createdCategories = 0
  for (const [idx, cat] of draft.categories.entries()) {
    const existing = await payload.find({
      collection: 'product-categories',
      depth: 0,
      limit: 1,
      locale: defaultLocale,
      overrideAccess: true,
      where: { and: [{ tenant: { equals: tenant.id } }, { name: { equals: cat.name } }] },
    })
    if (existing.docs[0]?.id) {
      categoryMap.set(cat.name, existing.docs[0].id)
      continue
    }
    const created = await payload.create({
      collection: 'product-categories',
      locale: defaultLocale,
      overrideAccess: true,
      data: {
        tenant: tenant.id,
        name: cat.name,
        slug: `${tenant.slug}-${safeImportSlug(cat.name, `cat-${idx + 1}`)}`,
        description: cat.description || undefined,
        sortOrder: idx + 1,
      },
    })
    categoryMap.set(cat.name, created.id)
    createdCategories++
  }

  // 2. 创建产品与规格参数
  let createdProducts = 0
  const createdProductIDs: number[] = []
  const productsMissingImages = draft.products.filter((product) => !product.imageMediaIds?.length && !product.imageMediaId).length
  const productsMissingFacts = draft.products.filter((product) => !product.model && !product.specs.length).length
  for (const [idx, prod] of draft.products.entries()) {
    const catId = categoryMap.get(prod.category) || [...categoryMap.values()][0]
    if (!catId) continue

    const prodSlug = `${tenant.slug}-${safeImportSlug(prod.title, `prod-${idx + 1}`)}`
    const dup = await payload.find({
      collection: 'products',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      where: { and: [{ tenant: { equals: tenant.id } }, { slug: { equals: prodSlug } }] },
    })
    if (dup.docs[0]?.id) {
      continue
    }

    const created = await payload.create({
      collection: 'products',
      locale: defaultLocale,
      overrideAccess: true,
      data: {
        tenant: tenant.id,
        title: prod.title,
        slug: prodSlug,
        category: catId,
        summary: prod.summary || prod.title,
        description: textToLexical(prod.summary || prod.title) as never,
        detailHTML: prod.detailHtml || undefined,
        keywords: prod.keywords || prod.title,
        tags: prod.tags.map((label) => ({ label })),
        featured: prod.featured,
        sortOrder: idx + 1,
        _status: 'published',
        ...(prod.model ? { model: prod.model } : {}),
        ...(() => {
          const requested = prod.imageMediaIds?.length ? prod.imageMediaIds : prod.imageMediaId ? [prod.imageMediaId] : []
          const gallery = requested.map((id) => imageIDMap.get(id)).filter((id): id is number => typeof id === 'number').slice(0, 5)
          return gallery.length ? { gallery } : {}
        })(),
      },
    })
    createdProducts++
    createdProductIDs.push(created.id)

    if (prod.specs.length) {
      await payload.create({
        collection: 'product-specifications',
        overrideAccess: true,
        data: {
          tenant: tenant.id,
          product: created.id,
          localeCode: defaultLocale,
          title: `${prod.title} · 选型参数`,
          items: prod.specs,
        },
      })
    }
  }

  // 3. 创建案例
  let createdCases = 0
  if (draft.cases.length) {
    let caseCategoryId: number | undefined
    const existingCaseCat = await payload.find({
      collection: 'case-categories',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      where: { tenant: { equals: tenant.id } },
    })
    if (existingCaseCat.docs[0]?.id) {
      caseCategoryId = existingCaseCat.docs[0].id
    } else {
      const cc = await payload.create({
        collection: 'case-categories',
        locale: defaultLocale,
        overrideAccess: true,
        data: {
          tenant: tenant.id,
          name: '工程案例',
          slug: `${tenant.slug}-cases`,
          sortOrder: 0,
        },
      })
      caseCategoryId = cc.id
    }

    for (const [idx, item] of draft.cases.entries()) {
      try {
        const dupCase = await payload.find({
          collection: 'cases',
          depth: 0,
          limit: 1,
          locale: defaultLocale,
          overrideAccess: true,
          where: { and: [{ tenant: { equals: tenant.id } }, { title: { equals: item.title } }] },
        })
        if (dupCase.docs[0]?.id) {
          createdCases++
          continue
        }
        await payload.create({
          collection: 'cases',
          locale: defaultLocale,
          overrideAccess: true,
          data: {
            tenant: tenant.id,
            title: item.title,
            slug: `${tenant.slug}-case-${idx + 1}-${Date.now().toString(36).slice(-4)}`,
            category: caseCategoryId,
            summary: item.summary,
            content: textToLexical(item.summary) as never,
            industry: item.industry || draft.industry,
            country: item.country || undefined,
            featured: idx < 3,
            sortOrder: idx + 1,
            _status: 'published',
          },
        })
        createdCases++
      } catch {
        warnings.push(`案例《${item.title}》导入跳过`)
      }
    }
  }

  // 4. 创建 FAQ（按 question 去重，避免多次建站重复堆积）
  let createdFaqs = 0
  for (const [idx, item] of draft.faqs.entries()) {
    try {
      const dupFaq = await payload.find({
        collection: 'faqs',
        depth: 0,
        limit: 1,
        locale: defaultLocale,
        overrideAccess: true,
        where: { and: [{ tenant: { equals: tenant.id } }, { question: { equals: item.question } }] },
      })
      if (dupFaq.docs[0]?.id) {
        createdFaqs++
        continue
      }
      await payload.create({
        collection: 'faqs',
        locale: defaultLocale,
        overrideAccess: true,
        data: {
          tenant: tenant.id,
          question: item.question,
          answer: textToLexical(item.answer) as never,
          category: item.category || '采购与交付',
          sortOrder: idx + 1,
          enabled: true,
        },
      })
      createdFaqs++
    } catch {
      warnings.push(`FAQ 导入跳过`)
    }
  }

  // 5. 自动触发全站多语言翻译
  let translationSubmitted = 0
  const translationWarnings: string[] = []
  if (input.autoTranslate !== false && enabledLocales.length > 1) {
    const freshTenant = await payload.findByID({
      collection: 'tenants',
      id: tenant.id,
      depth: 0,
      overrideAccess: true,
    })
    if (createdProductIDs.length) {
      const res = await queueProductTranslations({
        company: freshTenant,
        payload,
        user,
        productIDs: createdProductIDs,
      })
      if (res.ok) {
        const d = (await res.json().catch(() => ({}))) as { accepted?: unknown[] }
        translationSubmitted += Array.isArray(d.accepted) ? d.accepted.length : 0
      } else translationWarnings.push('产品翻译任务未能提交，请到产品翻译任务页面检查后重试。')
    }

    const resources: TranslationResource[] = [
      'homepage',
      'about',
      'navigation',
      'settings',
      'product-categories',
      'cases',
      'faqs',
    ]
    for (const resource of resources) {
      try {
        let ids: number[] = [tenant.id]
        if (!['homepage', 'about', 'navigation', 'settings'].includes(resource)) {
          const list = await payload.find({
            collection: resource as never,
            depth: 0,
            limit: 200,
            overrideAccess: true,
            where: { tenant: { equals: tenant.id } },
          })
          ids = list.docs.map((d) => Number((d as { id: number }).id)).filter(Boolean)
        }
        if (!ids.length) continue
        const res = await queueContentTranslations({
          payload,
          company: freshTenant,
          user,
          resource,
          ids,
        })
        if (res.ok) {
          const d = (await res.json().catch(() => ({}))) as { accepted?: unknown[] }
          translationSubmitted += Array.isArray(d.accepted) ? d.accepted.length : 0
        } else translationWarnings.push(`${resource} 翻译任务未能提交，请在对应内容页核对。`)
      } catch {
        translationWarnings.push(`${resource} 翻译任务提交异常，请在对应内容页核对。`)
      }
    }
  }

  return {
    tenantId: tenant.id,
    slug: tenant.slug,
    name: tenant.name,
    previewUrl: `/s/${tenant.slug}/${defaultLocale}`,
    zhPreviewUrl: `/s/${tenant.slug}/zh`,
    createdCounts: {
      categories: Math.max(createdCategories, categoryMap.size),
      products: Math.max(createdProducts, createdProductIDs.length),
      cases: createdCases,
      faqs: createdFaqs,
    },
    translationSubmitted,
    warnings: [
      ...warnings,
      ...(draft.companyName.includes('pending') || draft.companyName.includes('待补充') ? ['企业名称缺失，请先补充真实企业名称再交付。'] : []),
      ...(productsMissingImages ? [`${productsMissingImages} 款产品没有已确认的客户图片，已保留为空图；请运营人员补配或确认后再交付。`] : []),
      ...(productsMissingFacts ? [`${productsMissingFacts} 款产品缺少型号和规格数据，请对照客户原始资料补充或标记待确认。`] : []),
      ...(enabledLocales.length > 1 && input.autoTranslate === false ? ['已启用多个公开语言，但未提交翻译任务；正式交付前请完成非默认语言翻译并逐页复核。'] : []),
      ...translationWarnings,
    ],
  }
}
