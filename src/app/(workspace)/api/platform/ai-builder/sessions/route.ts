import {
  createAiBuildSession,
  deleteAiBuildSession,
  getAiBuildSession,
  listAiBuildSessions,
  updateAiBuildSession,
} from '@/platform/ai-builder/store'
import { commercialAdmin, commercialResponse, CommercialError } from '@/platform/commercial/server'
import { requireSameOrigin } from '@/platform/commercial/validation'

export async function GET(request: Request) {
  try {
    await commercialAdmin()
    const id = new URL(request.url).searchParams.get('id')
    if (id) {
      const session = await getAiBuildSession(id)
      if (!session) throw new CommercialError('未找到该建站任务', 404)
      return Response.json({ session })
    }
    const sessions = await listAiBuildSessions()
    return Response.json({ sessions })
  } catch (error) {
    return commercialResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request)
    const { user } = await commercialAdmin()
    const body = (await request.json().catch(() => ({}))) as {
      title?: string
      rawText?: string
      targetLocales?: string[]
      defaultLocale?: string
      selectedTemplateKey?: string
    }
    const session = await createAiBuildSession({
      title: body.title,
      rawText: body.rawText,
      targetLocales: body.targetLocales,
      defaultLocale: body.defaultLocale,
      selectedTemplateKey: body.selectedTemplateKey,
      createdBy: user.id,
    })
    return Response.json({ session }, { status: 201 })
  } catch (error) {
    return commercialResponse(error)
  }
}

export async function PATCH(request: Request) {
  try {
    requireSameOrigin(request)
    await commercialAdmin()
    const body = (await request.json()) as {
      id?: string
      title?: string
      rawText?: string
      uploadedImages?: never[]
      aiDraft?: never
      selectedTemplateKey?: string
      targetLocales?: string[]
      defaultLocale?: string
      status?: never
    }
    if (!body.id) throw new CommercialError('缺少任务 ID')
    const session = await updateAiBuildSession(body.id, {
      title: body.title,
      rawText: body.rawText,
      uploadedImages: body.uploadedImages,
      aiDraft: body.aiDraft,
      selectedTemplateKey: body.selectedTemplateKey,
      targetLocales: body.targetLocales,
      defaultLocale: body.defaultLocale,
      status: body.status,
    })
    if (!session) throw new CommercialError('未找到该建站任务', 404)
    return Response.json({ session })
  } catch (error) {
    return commercialResponse(error)
  }
}

export async function DELETE(request: Request) {
  try {
    requireSameOrigin(request)
    await commercialAdmin()
    const id = new URL(request.url).searchParams.get('id')
    if (!id) throw new CommercialError('缺少任务 ID')
    const ok = await deleteAiBuildSession(id)
    if (!ok) throw new CommercialError('未找到该建站任务', 404)
    return Response.json({ ok: true })
  } catch (error) {
    return commercialResponse(error)
  }
}
