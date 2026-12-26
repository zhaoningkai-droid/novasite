import { NextResponse } from 'next/server'
import { queueContentTranslations } from '@/platform/content-translation/jobs'
import type { TranslationResource } from '@/platform/content-translation/resources'
import { queueProductTranslations } from '@/platform/product-translation/jobs'
import { settingsEditorRoles, workspaceSettingsScope } from '@/platform/workspace-settings-api'

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ company: string }> },
) {
  const { company: slug } = await params
  const scope = await workspaceSettingsScope(slug, settingsEditorRoles)
  if ('error' in scope) return scope.error

  const { company: workspaceCompany, payload, user } = scope
  try {
    const company = await payload.findByID({
      collection: 'tenants',
      id: workspaceCompany.id,
      depth: 0,
      overrideAccess: false,
      user,
    })

    let submittedProducts = 0
    let submittedContents = 0
    let skipped = 0
    const errors: string[] = []

    const productsRes = await payload.find({
      collection: 'products',
      depth: 0,
      draft: true,
      limit: 500,
      overrideAccess: false,
      user,
      where: { tenant: { equals: company.id } },
    })
    const productIDs = productsRes.docs.map((doc) => doc.id)
    if (productIDs.length) {
      const res = await queueProductTranslations({ company, payload, user, productIDs })
      const data = (await res.json().catch(() => ({}))) as {
        accepted?: unknown[]
        skipped?: unknown[]
        message?: string
      }
      if (res.ok) {
        submittedProducts += Array.isArray(data.accepted) ? data.accepted.length : 0
        skipped += Array.isArray(data.skipped) ? data.skipped.length : 0
      } else if (data.message) {
        errors.push(`产品: ${data.message}`)
      }
    }

    const singletonResources: TranslationResource[] = ['homepage', 'about', 'navigation', 'settings']
    for (const resource of singletonResources) {
      const res = await queueContentTranslations({ payload, company, user, resource, ids: [company.id] })
      const data = (await res.json().catch(() => ({}))) as {
        accepted?: unknown[]
        skipped?: unknown[]
        message?: string
      }
      if (res.ok) {
        submittedContents += Array.isArray(data.accepted) ? data.accepted.length : 0
        skipped += Array.isArray(data.skipped) ? data.skipped.length : 0
      } else if (res.status !== 404 && data.message) {
        errors.push(`${resource}: ${data.message}`)
      }
    }

    const collectionTargets: Array<{ resource: TranslationResource; collection: 'product-categories' | 'case-categories' | 'news-categories' | 'categories' | 'cases' | 'news' | 'posts' | 'faqs' }> = [
      { resource: 'product-categories', collection: 'product-categories' },
      { resource: 'case-categories', collection: 'case-categories' },
      { resource: 'news-categories', collection: 'news-categories' },
      { resource: 'categories', collection: 'categories' },
      { resource: 'cases', collection: 'cases' },
      { resource: 'news', collection: 'news' },
      { resource: 'posts', collection: 'posts' },
      { resource: 'faqs', collection: 'faqs' },
    ]
    for (const item of collectionTargets) {
      const list = await payload.find({
        collection: item.collection,
        depth: 0,
        draft: true,
        limit: 500,
        overrideAccess: false,
        user,
        where: { tenant: { equals: company.id } },
      })
      const ids = list.docs.map((doc) => doc.id)
      if (!ids.length) continue
      const res = await queueContentTranslations({ payload, company, user, resource: item.resource, ids })
      const data = (await res.json().catch(() => ({}))) as {
        accepted?: unknown[]
        skipped?: unknown[]
        message?: string
      }
      if (res.ok) {
        submittedContents += Array.isArray(data.accepted) ? data.accepted.length : 0
        skipped += Array.isArray(data.skipped) ? data.skipped.length : 0
      } else if (data.message) {
        errors.push(`${item.resource}: ${data.message}`)
      }
    }

    const totalSubmitted = submittedProducts + submittedContents
    if (!totalSubmitted && errors.length) {
      return NextResponse.json({ ok: false, message: errors[0], errors }, { status: 422 })
    }
    return NextResponse.json({
      ok: true,
      submittedProducts,
      submittedContents,
      totalSubmitted,
      skipped,
      message: totalSubmitted
        ? `已将全站 ${totalSubmitted} 项待翻译内容（${submittedProducts} 个产品 + ${submittedContents} 项页面/分类/文章）加入后台翻译队列，可离开页面继续操作。`
        : '全站所有已开通语言内容均已翻译完成，暂无新增待翻译项。',
    })
  } catch (error) {
    return NextResponse.json(
      { message: error instanceof Error ? error.message : '全站一键翻译提交失败，请重试。' },
      { status: 500 },
    )
  }
}
