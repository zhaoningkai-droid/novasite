import { getAiBuildAsset, getAiBuildSession } from '@/platform/ai-builder/store'
import { commercialAdmin, commercialResponse, CommercialError } from '@/platform/commercial/server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ assetID: string }> }) {
  try {
    await commercialAdmin()
    const { assetID } = await params
    const temporaryID = Number(assetID)
    const sessionId = new URL(request.url).searchParams.get('sessionId') || ''
    if (!/^-\d+$/.test(assetID) || !sessionId) throw new CommercialError('图片地址无效。', 404)
    const session = await getAiBuildSession(sessionId)
    if (!session || !session.uploadedImages.some((image) => image.id === temporaryID))
      throw new CommercialError('当前任务中找不到这张图片。', 404)
    const asset = await getAiBuildAsset(sessionId, temporaryID)
    if (!asset) throw new CommercialError('当前任务的图片已不存在。', 404)
    return new Response(new Uint8Array(asset.bytes), {
      headers: {
        'Content-Type': asset.mimeType,
        'Content-Disposition': 'inline; filename="' + encodeURIComponent(asset.filename) + '"',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    return commercialResponse(error)
  }
}
