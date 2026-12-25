import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { commercialAdmin, commercialResponse, CommercialError } from '@/platform/commercial/server'
import { requireSameOrigin } from '@/platform/commercial/validation'
export async function POST(request: Request) {
  try {
    requireSameOrigin(request)
    const { pool } = await commercialAdmin()
    if (Number(request.headers.get('content-length') || 0) > 6 * 1024 * 1024) throw new CommercialError('图片过大')
    const file = (await request.formData()).get('file')
    if (!(file instanceof File) || file.size > 5 * 1024 * 1024 || !['image/png','image/jpeg','image/webp'].includes(file.type)) throw new CommercialError('请选择不超过 5MB 的 PNG、JPG 或 WebP')
    const bytes = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 25000000 }).rotate().webp({ quality: 88 }).toBuffer().catch(() => { throw new CommercialError('图片内容无效') })
    const id = randomUUID()
    await pool.query('INSERT INTO platform_commercial.assets(id,mime,bytes,approved) VALUES($1,$2,$3,true)',[id,'image/webp',bytes])
    return Response.json({ id })
  } catch(e) { return commercialResponse(e) }
}
