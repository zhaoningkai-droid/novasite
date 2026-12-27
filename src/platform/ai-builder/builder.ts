import type { Payload, PayloadRequest } from 'payload'
import type { Tenant, User } from '@/payload-types'
import { safeImportSlug, textToLexical } from '@/platform/commercial/excel-import'
import { commercialPool } from '@/platform/commercial/catalog-public'
import { isSiteLocale, type SiteLocale } from '@/platform/site-locales'
import { queueProductTranslations } from '@/platform/product-translation/jobs'
import { queueContentTranslations } from '@/platform/content-translation/jobs'
import type { TranslationResource } from '@/platform/content-translation/resources'
import { pickIndustryPlaceholder, type AiBuildSummary, type AiSiteDraft } from './schema'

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
}): Promise<AiBuildSummary> {
  const { payload, user, draft } = input
  const warnings: string[] = []
  const enabledLocales = [
    ...new Set(['zh', ...input.targetLocales].filter(isSiteLocale)),
  ] as SiteLocale[]
  const defaultLocale: SiteLocale = isSiteLocale(input.defaultLocale)
    ? input.defaultLocale
    : enabledLocales.includes('en')
      ? 'en'
      : enabledLocales[0] || 'zh'

  const templatesRes = await payload.find({
    collection: 'templates',
    depth: 0,
    limit: 100,
    overrideAccess: true,
    where: { status: { equals: 'published' } },
  })
  const matchedTemplate =
    templatesRes.docs.find((t) => t.key === input.selectedTemplateKey) || templatesRes.docs[0]
  if (!matchedTemplate) {
    throw new Error('系统中暂无已发布模板，请先发布至少一套模板')
  }

  let tenant: Tenant
  if (input.existingTenantId && input.existingTenantId > 0) {
    tenant = await payload.findByID({
      collection: 'tenants',
      id: input.existingTenantId,
      depth: 0,
      overrideAccess: true,
    })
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
      locale: 'zh',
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

    // 同步建档到 platform_commercial.clients，保证超管控制台可管理
    try {
      const pool = await commercialPool()
      if (pool) {
        await pool.query(
          `INSERT INTO platform_commercial.clients (tenant_id, plan, project_stage, modules)
           VALUES ($1, 'standard', 'building', '{"website":true,"geo":false,"video":false,"social":false}'::jsonb)
           ON CONFLICT (tenant_id) DO NOTHING`,
          [tenant.id],
        )
      }
    } catch {
      warnings.push('商业客户档案自动同步跳过（可在超级管理员手动补充）。')
    }

    // 创建默认主导航
    try {
      await payload.create({
        collection: 'site-navigation',
        overrideAccess: true,
        data: {
          tenant: tenant.id,
          title: '主导航',
          localeCode: 'zh',
          footerIntro: draft.tagline,
          items: [
            { label: '首页', href: '/' },
            { label: '产品中心', href: '/products' },
            ...(draft.cases.length ? [{ label: '工程案例', href: '/cases' }] : []),
            { label: '关于我们', href: '/about' },
            ...(draft.faqs.length ? [{ label: '常见问题', href: '/faqs' }] : []),
            { label: '联系我们', href: '/contact' },
          ],
          quickLinks: [
            { label: '产品中心', href: '/products' },
            { label: '关于我们', href: '/about' },
            { label: '联系我们', href: '/contact' },
          ],
        },
      })
    } catch {
      warnings.push('默认导航创建跳过，请在后台导航栏手动保存一次。')
    }
  }

  // 1. 创建产品分类
  const categoryMap = new Map<string, number>()
  let createdCategories = 0
  for (const [idx, cat] of draft.categories.entries()) {
    const existing = await payload.find({
      collection: 'product-categories',
      depth: 0,
      limit: 1,
      locale: 'zh',
      overrideAccess: true,
      where: { and: [{ tenant: { equals: tenant.id } }, { name: { equals: cat.name } }] },
    })
    if (existing.docs[0]?.id) {
      categoryMap.set(cat.name, existing.docs[0].id)
      continue
    }
    const created = await payload.create({
      collection: 'product-categories',
      locale: 'zh',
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
      createdProductIDs.push(dup.docs[0].id)
      continue
    }

    const imageUrl = prod.imageUrl || pickIndustryPlaceholder(draft.industry, idx)
    const created = await payload.create({
      collection: 'products',
      locale: 'zh',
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
        ...(prod.imageMediaId
          ? { gallery: [prod.imageMediaId] }
          : { externalImages: [{ url: imageUrl, alt: prod.title }] }),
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
          localeCode: 'zh',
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
        locale: 'zh',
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
          locale: 'zh',
          overrideAccess: true,
          where: { and: [{ tenant: { equals: tenant.id } }, { title: { equals: item.title } }] },
        })
        if (dupCase.docs[0]?.id) {
          createdCases++
          continue
        }
        await payload.create({
          collection: 'cases',
          locale: 'zh',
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
        locale: 'zh',
        overrideAccess: true,
        where: { and: [{ tenant: { equals: tenant.id } }, { question: { equals: item.question } }] },
      })
      if (dupFaq.docs[0]?.id) {
        createdFaqs++
        continue
      }
      await payload.create({
        collection: 'faqs',
        locale: 'zh',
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
      }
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
        }
      } catch {
        // 单个模块异常不阻断建站结果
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
    warnings,
  }
}
