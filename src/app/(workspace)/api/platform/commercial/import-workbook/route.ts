import { parseClientWorkbook, safeImportSlug, textToLexical } from '@/platform/commercial/excel-import'
import { commercialAdmin, commercialResponse, CommercialError } from '@/platform/commercial/server'
import { requireSameOrigin } from '@/platform/commercial/validation'

const MAX_FILE_BYTES = 5 * 1024 * 1024

export async function POST(request: Request) {
  try {
    requireSameOrigin(request)
    const { pool, payload, user } = await commercialAdmin()
    const form = await request.formData()
    const tenantId = Number(form.get('tenantId'))
    const file = form.get('file')

    if (!Number.isSafeInteger(tenantId) || tenantId < 1) {
      throw new CommercialError('请选择有效的商业客户')
    }
    if (!(file instanceof File) || !file.name.toLowerCase().endsWith('.xlsx')) {
      throw new CommercialError('请上传 .xlsx 格式的《客户建站资料收集表》')
    }
    if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
      throw new CommercialError('文件大小必须在 1B 至 5MB 之间')
    }

    const clientCheck = await pool.query(
      `SELECT t.id, t.default_locale FROM platform_commercial.clients c
       JOIN public.tenants t ON t.id = c.tenant_id WHERE c.tenant_id = $1`,
      [tenantId],
    )
    const tenant = clientCheck.rows[0]
    if (!tenant) {
      throw new CommercialError('未找到该商业客户档案', 404)
    }
    const locale = String(tenant.default_locale || 'zh')

    const buffer = Buffer.from(await file.arrayBuffer())
    const parsed = await parseClientWorkbook(buffer)
    const warnings = [...parsed.warnings]

    const categoryMap = new Map<string, number>()
    let createdCategories = 0
    let createdProducts = 0
    let createdFaqs = 0
    let skippedProducts = 0
    let skippedFaqs = 0

    const uniqueCategories = [...new Set(parsed.products.map((p) => p.category))]
    for (const catName of uniqueCategories) {
      const existing = await payload.find({
        collection: 'product-categories',
        depth: 0,
        limit: 1,
        locale: locale as never,
        overrideAccess: false,
        user,
        where: {
          and: [{ tenant: { equals: tenantId } }, { name: { equals: catName } }],
        },
      })
      if (existing.docs[0]?.id) {
        categoryMap.set(catName, existing.docs[0].id)
        continue
      }
      const created = await payload.create({
        collection: 'product-categories',
        locale: locale as never,
        overrideAccess: false,
        user,
        data: {
          tenant: tenantId,
          name: catName,
          slug: safeImportSlug(catName, 'cat'),
          sortOrder: categoryMap.size + 1,
        } as never,
      })
      categoryMap.set(catName, created.id)
      createdCategories++
    }

    for (let i = 0; i < parsed.products.length; i++) {
      const item = parsed.products[i]
      const categoryId = categoryMap.get(item.category)
      if (!categoryId) {
        skippedProducts++
        continue
      }
      try {
        await payload.create({
          collection: 'products',
          locale: locale as never,
          overrideAccess: false,
          user,
          data: {
            tenant: tenantId,
            title: item.title,
            model: item.model || undefined,
            slug: safeImportSlug(`${item.title}-${item.model}-${i + 1}`, 'prod'),
            category: categoryId,
            summary: item.summary || item.title,
            description: textToLexical(item.description),
            sortOrder: i + 1,
            _status: 'draft',
          } as never,
        })
        createdProducts++
      } catch (err) {
        skippedProducts++
        warnings.push(`产品「${item.title}」导入失败：${err instanceof Error ? err.message : '未知错误'}`)
      }
    }

    for (let i = 0; i < parsed.faqs.length; i++) {
      const faq = parsed.faqs[i]
      try {
        await payload.create({
          collection: 'faqs',
          locale: locale as never,
          overrideAccess: false,
          user,
          data: {
            tenant: tenantId,
            question: faq.question,
            answer: textToLexical(faq.answer),
            sortOrder: i + 1,
            enabled: true,
          } as never,
        })
        createdFaqs++
      } catch (err) {
        skippedFaqs++
        warnings.push(`FAQ「${faq.question.slice(0, 20)}」未导入：${err instanceof Error ? err.message : '达到上限或校验失败'}`)
      }
    }

    return Response.json({
      createdCategories,
      createdProducts,
      createdFaqs,
      skippedProducts,
      skippedFaqs,
      warnings,
    })
  } catch (e) {
    return commercialResponse(e)
  }
}
