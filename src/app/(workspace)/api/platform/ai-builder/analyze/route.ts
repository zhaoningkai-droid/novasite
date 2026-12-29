import { analyzeRawMaterials } from '@/platform/ai-builder/analyze'
import { createAiBuildSession, getAiBuildSession, updateAiBuildSession } from '@/platform/ai-builder/store'
import type { UploadedImageAsset } from '@/platform/ai-builder/schema'
import { sanitizeSessionImages } from '@/platform/ai-builder/rules'
import { commercialAdmin, commercialResponse, CommercialError } from '@/platform/commercial/server'
import { requireSameOrigin } from '@/platform/commercial/validation'

export const maxDuration = 120

export async function POST(request: Request) {
  try {
    requireSameOrigin(request)
    const { payload, user } = await commercialAdmin()
    const body = (await request.json()) as {
      sessionId?: string
      rawText?: string
      uploadedImages?: UploadedImageAsset[]
      targetLocales?: string[]
      defaultLocale?: string
    }
    const rawText = String(body.rawText || '').trim()
    if (rawText.length < 15) {
      throw new CommercialError('请至少输入 15 个字的企业或产品资料，以便 AI 准确提取信息')
    }

    let session = body.sessionId ? await getAiBuildSession(body.sessionId) : null
    if (body.sessionId && !session) throw new CommercialError('当前建站任务不存在，请刷新任务列表后重试。', 404)
    if (!session) {
      session = await createAiBuildSession({
        rawText,
        targetLocales: body.targetLocales,
        defaultLocale: body.defaultLocale,
        createdBy: user.id,
      })
    }

    const templatesRes = await payload.find({
      collection: 'templates',
      depth: 0,
      limit: 50,
      overrideAccess: true,
      where: { status: { equals: 'published' } },
    })
    const templates = templatesRes.docs.map((t) => ({
      id: t.id,
      key: t.key,
      name: t.name,
    }))
    if (!templates.length) {
      throw new CommercialError('当前没有已发布的可用模板，请先在后台发布模板')
    }

    const uploadedImages = sanitizeSessionImages(session.uploadedImages, session.uploadedImages)

    const { draft, recommendedTemplates } = await analyzeRawMaterials({
      rawText,
      uploadedImages,
      templates,
      defaultLocale: body.defaultLocale || session.defaultLocale || 'en',
    })

    const selectedTemplateKey =
      session.selectedTemplateKey && templates.some((t) => t.key === session!.selectedTemplateKey)
        ? session.selectedTemplateKey
        : recommendedTemplates[0]?.key || templates[0].key

    const updated = await updateAiBuildSession(session.id, {
      status: 'analyzed',
      title: draft.companyName,
      rawText,
      uploadedImages,
      aiDraft: draft,
      recommendedTemplates,
      selectedTemplateKey,
      targetLocales: body.targetLocales?.length ? body.targetLocales : session.targetLocales,
      defaultLocale: body.defaultLocale || session.defaultLocale,
    })

    return Response.json({ session: updated })
  } catch (error) {
    return commercialResponse(error)
  }
}
