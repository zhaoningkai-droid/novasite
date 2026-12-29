import { resolvePublicLocales, sanitizeSessionImages } from '@/platform/ai-builder/rules'
import { buildSiteFromDraft } from '@/platform/ai-builder/builder'
import { claimAiBuildSession, getAiBuildSession, updateAiBuildSession } from '@/platform/ai-builder/store'
import type { AiSiteDraft } from '@/platform/ai-builder/schema'
import { sanitizeRichHTML } from '@/platform/sanitizeRichHTML'
import { commercialAdmin, commercialResponse, CommercialError } from '@/platform/commercial/server'
import { requireSameOrigin } from '@/platform/commercial/validation'

export const maxDuration = 120

export async function POST(request: Request) {
  try {
    requireSameOrigin(request)
    const { payload, user } = await commercialAdmin()
    const body = (await request.json()) as {
      sessionId?: string
      draft?: AiSiteDraft
      selectedTemplateKey?: string
      targetLocales?: string[]
      defaultLocale?: string
      existingTenantId?: number | null
      autoTranslate?: boolean
    }
    if (!body.sessionId) throw new CommercialError('缺少建站任务 ID')
    const session = await getAiBuildSession(body.sessionId)
    if (!session) throw new CommercialError('未找到该建站任务', 404)

    const draft = body.draft || session.aiDraft
    if (!draft) throw new CommercialError('请先完成 AI 资料分析生成草稿')

    if (session.status === 'building') throw new CommercialError('该建站任务正在生成，请勿重复提交。')
    if (session.status === 'delivered') throw new CommercialError('已交付的网站不能通过 AI 填站重新覆盖。')
    if (session.tenantId) throw new CommercialError('当前任务已经生成网站预览。为避免重复导入或覆盖客户资料，请在企业后台继续修改。', 409)
    if (body.existingTenantId && session.tenantId && body.existingTenantId !== session.tenantId)
      throw new CommercialError('当前任务已经关联其他企业，不能更换为另一家企业。')
    const selectedTemplateKey = body.selectedTemplateKey || session.selectedTemplateKey
    const targetLocales = body.targetLocales?.length ? body.targetLocales : session.targetLocales
    const defaultLocale = body.defaultLocale || session.defaultLocale
    try { resolvePublicLocales(targetLocales, defaultLocale) } catch (error) {
      throw new CommercialError(error instanceof Error ? error.message : '公开语言配置无效。')
    }
    const uploadedImages = sanitizeSessionImages(session.uploadedImages, session.uploadedImages)
    const allowedImageIDs = new Set(uploadedImages.map((image) => image.id))
    const safeDraft: AiSiteDraft = {
      ...draft,
      homepage: {
        ...draft.homepage,
        banners: draft.homepage.banners.map((banner) => ({ ...banner, imageUrl: '' })),
      },
      products: draft.products.map((product) => {
        const requested = product.imageMediaIds?.length ? product.imageMediaIds : product.imageMediaId ? [product.imageMediaId] : []
        if (requested.some((id) => !allowedImageIDs.has(id)))
          throw new CommercialError(`产品“${product.title}”关联了当前任务以外的图片，请重新匹配。`)
        const imageMediaIds = [...new Set(requested)].slice(0, 5)
        return {
          ...product,
          detailHtml: sanitizeRichHTML(product.detailHtml || ''),
          imageMediaIds,
          imageMediaId: imageMediaIds[0],
          imageUrl: imageMediaIds.length
            ? uploadedImages.find((image) => image.id === imageMediaIds[0])?.url || ''
            : '',
        }
      }),
    }

    const claimed = await claimAiBuildSession(session.id)
    if (!claimed) throw new CommercialError('该任务状态已变化或正在生成，请刷新任务后再试。', 409)
    await updateAiBuildSession(session.id, {
      aiDraft: draft,
      selectedTemplateKey,
      targetLocales,
      defaultLocale,
    })

    try {
    const summary = await buildSiteFromDraft({
      payload,
      user,
      draft: safeDraft,
      selectedTemplateKey,
      targetLocales,
      defaultLocale,
      existingTenantId: body.existingTenantId ?? session.tenantId,
      autoTranslate: body.autoTranslate === true,
      sessionId: session.id,
      uploadedImages,
      onTenantReady: async (tenantId) => { await updateAiBuildSession(session.id, { tenantId }) },
    })

    const updated = await updateAiBuildSession(session.id, {
      tenantId: summary.tenantId,
      status: 'preview',
      title: summary.name,
      buildSummary: summary,
    })

    return Response.json({ session: updated, summary })
    } catch (error) {
      await updateAiBuildSession(session.id, { status: 'analyzed' })
      throw error
    }
  } catch (error) {
    return commercialResponse(error)
  }
}
