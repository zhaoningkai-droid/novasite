import { buildCustomerStaticSiteBundle, buildZipBuffer } from '@/platform/commercial/source-export'
import { commercialAdmin, commercialResponse, CommercialError } from '@/platform/commercial/server'
import { richTextToPlainText } from '@/platform/rich-text'

export async function GET(request: Request) {
  try {
    const { pool, payload, user } = await commercialAdmin()
    const tenantId = Number(new URL(request.url).searchParams.get('tenant'))
    if (!Number.isSafeInteger(tenantId) || tenantId < 1) {
      throw new CommercialError('公司编号无效')
    }

    const clientCheck = await pool.query(
      'SELECT tenant_id FROM platform_commercial.clients WHERE tenant_id = $1',
      [tenantId],
    )
    if (!clientCheck.rowCount) {
      throw new CommercialError('仅支持导出商业客户档案的数据包', 404)
    }

    const tenant = await payload.findByID({
      collection: 'tenants',
      id: tenantId,
      depth: 0,
      overrideAccess: false,
      user,
    })
    const locale = (tenant.defaultLocale || 'zh') as never

    const [categoriesRes, productsRes, casesRes, newsRes, faqsRes] = await Promise.all([
      payload.find({
        collection: 'product-categories',
        depth: 0,
        limit: 200,
        locale,
        overrideAccess: false,
        user,
        where: { tenant: { equals: tenantId } },
      }),
      payload.find({
        collection: 'products',
        depth: 1,
        limit: 500,
        locale,
        overrideAccess: false,
        user,
        where: { tenant: { equals: tenantId } },
      }),
      payload.find({
        collection: 'cases',
        depth: 0,
        limit: 200,
        locale,
        overrideAccess: false,
        user,
        where: { tenant: { equals: tenantId } },
      }),
      payload.find({
        collection: 'news',
        depth: 0,
        limit: 200,
        locale,
        overrideAccess: false,
        user,
        where: { tenant: { equals: tenantId } },
      }),
      payload.find({
        collection: 'faqs',
        depth: 0,
        limit: 200,
        locale,
        overrideAccess: false,
        user,
        where: { tenant: { equals: tenantId } },
      }),
    ])

    const catNameMap = new Map<number, string>(
      categoriesRes.docs.map((c) => [c.id, String(c.name || '')]),
    )

    const bundle = buildCustomerStaticSiteBundle({
      slug: tenant.slug,
      companyName: tenant.branding?.companyName || tenant.name,
      tagline: tenant.branding?.tagline || '',
      primaryColor: tenant.branding?.primaryColor || '#1d4ed8',
      accentColor: tenant.branding?.accentColor || '#f97316',
      defaultLocale: tenant.defaultLocale || 'zh',
      enabledLocales: Array.isArray(tenant.enabledLocales) ? tenant.enabledLocales : ['zh'],
      contact: {
        email: tenant.contact?.email || undefined,
        phone: tenant.contact?.phone || undefined,
        whatsapp: tenant.contact?.whatsapp || undefined,
        address: tenant.contact?.address || undefined,
      },
      categories: categoriesRes.docs.map((c) => ({
        id: c.id,
        name: String(c.name || ''),
        slug: String(c.slug || ''),
      })),
      products: productsRes.docs.map((p) => {
        const catId = typeof p.category === 'object' ? p.category?.id : p.category
        return {
          id: p.id,
          title: String(p.title || ''),
          model: p.model ? String(p.model) : undefined,
          categoryName: (typeof catId === 'number' && catNameMap.get(catId)) || '默认分类',
          summary: String(p.summary || ''),
          description: richTextToPlainText(p.description),
        }
      }),
      cases: casesRes.docs.map((item) => ({
        id: item.id,
        title: String(item.title || ''),
        summary: String(item.summary || ''),
      })),
      news: newsRes.docs.map((item) => ({
        id: item.id,
        title: String(item.title || ''),
        summary: String(item.summary || ''),
      })),
      faqs: faqsRes.docs.map((item) => ({
        id: item.id,
        question: String(item.question || ''),
        answer: richTextToPlainText(item.answer),
      })),
    })

    const zip = buildZipBuffer(bundle)
    const safeSlug = tenant.slug.replace(/[^a-z0-9-]/gi, '-')
    return new Response(new Uint8Array(zip), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="novasite-${safeSlug}-source.zip"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (e) {
    return commercialResponse(e)
  }
}
