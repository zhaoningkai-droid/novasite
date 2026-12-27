import { extractDocumentText } from '@/platform/ai-builder/extract'
import { commercialAdmin, commercialResponse, CommercialError } from '@/platform/commercial/server'
import { requireSameOrigin } from '@/platform/commercial/validation'

const MAX_FILE_BYTES = 10 * 1024 * 1024

export async function POST(request: Request) {
  try {
    requireSameOrigin(request)
    const { payload } = await commercialAdmin()
    const form = await request.formData()
    const kind = String(form.get('kind') || 'auto')
    const files = form.getAll('files').filter((item): item is File => item instanceof File)
    if (!files.length) {
      const single = form.get('file')
      if (single instanceof File) files.push(single)
    }
    if (!files.length) throw new CommercialError('请先选择要上传的文件')

    const images: Array<{ id: number; filename: string; url: string }> = []
    const extractedTexts: string[] = []
    const warnings: string[] = []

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
        const media = await payload.create({
          collection: 'media',
          overrideAccess: true,
          data: {
            alt: file.name.replace(/\.[^.]+$/, ''),
          },
          file: {
            data: buffer,
            mimetype: file.type || 'image/jpeg',
            name: file.name,
            size: buffer.length,
          },
        })
        images.push({
          id: media.id,
          filename: file.name,
          url: media.url || `/api/media/file/${encodeURIComponent(String(media.filename || file.name))}`,
        })
      } else {
        const res = await extractDocumentText(file.name, buffer)
        extractedTexts.push(res.text)
        warnings.push(...res.warnings)
      }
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
