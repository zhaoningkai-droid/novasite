import { extractDocumentText } from '@/platform/ai-builder/extract'
import { createAiBuildAsset, getAiBuildSession, updateAiBuildSession } from '@/platform/ai-builder/store'
import { commercialAdmin, commercialResponse, CommercialError } from '@/platform/commercial/server'
import { requireSameOrigin } from '@/platform/commercial/validation'

const MAX_FILE_BYTES = 10 * 1024 * 1024

export async function POST(request: Request) {
  try {
    requireSameOrigin(request)
    const { payload } = await commercialAdmin()
    const form = await request.formData()
    const kind = String(form.get('kind') || 'auto')
    const sessionId = String(form.get('sessionId') || '')
    if (!sessionId) throw new CommercialError('请先创建建站任务，再上传资料。')
    const session = await getAiBuildSession(sessionId)
    if (!session) throw new CommercialError('当前建站任务不存在，请刷新任务列表后重试。', 404)
    const files = form.getAll('files').filter((item): item is File => item instanceof File)
    if (!files.length) {
      const single = form.get('file')
      if (single instanceof File) files.push(single)
    }
    if (!files.length) throw new CommercialError('请先选择要上传的文件')

    const images: Array<{ id: number; filename: string; url: string }> = []
    const extractedTexts: string[] = []
    const warnings: string[] = []

    if (files.length > 60) throw new CommercialError('单次最多上传 60 个文件，请分批上传。')

    for (const file of files) {
      if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
        warnings.push(`文件 ${file.name} 大小超出限制（最大 10MB），已跳过`)
        continue
      }
      const buffer = Buffer.from(await file.arrayBuffer())
      const isImage =
        kind === 'image' ||
        file.type.startsWith('image/') ||
        /\.(png|jpe?g|webp|gif|svg)$/i.test(file.name)

      if (isImage) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
          warnings.push(`文件 ${file.name} 格式不受支持，仅接受 JPG、PNG、WebP。`)
          continue
        }
        const id = await createAiBuildAsset({ sessionId: session.id, filename: file.name, mimeType: file.type, bytes: buffer })
        images.push({
          id,
          filename: file.name,
          url: `/api/platform/ai-builder/assets/${encodeURIComponent(String(id))}?sessionId=${encodeURIComponent(session.id)}`,
        })
      } else {
        const res = await extractDocumentText(file.name, buffer)
        extractedTexts.push(res.text)
        warnings.push(...res.warnings)
      }
    }

    if (images.length) {
      await updateAiBuildSession(session.id, {
        uploadedImages: [...session.uploadedImages, ...images].filter(
          (image, index, all) => all.findIndex((item) => item.id === image.id) === index,
        ),
      })
    }
    return Response.json({
      images,
      extractedText: extractedTexts.join('\n\n'),
      warnings,
    })
  } catch (error) {
    return commercialResponse(error)
  }
}
