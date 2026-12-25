import { cookies } from 'next/headers'
import { readFile } from 'node:fs/promises'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'

import config from '@payload-config'
import { getAccessibleWorkspaceCompanyBySlug } from '@/platform/workspace'
import { getMeUser } from '@/utilities/getMeUser'
import { userHasRole } from '@/access/roles'
import { MAX_PRODUCT_DATASHEET_BYTES, PRODUCT_DATASHEET_MIME } from '@/platform/storage/file-policy'
import { stageVideoChunk, VideoChunkError } from '@/platform/storage/video-chunks.server'

type Context = { params: Promise<{ company: string }> }

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/svg+xml', 'image/webp'])
const videoExtensions = new Set(['mp4', 'webm', 'mov', 'm4v', 'avi', 'mkv', 'mpeg', 'mpg', 'ogv', '3gp'])
const videoMimeByExtension: Record<string, string> = { '3gp': 'video/3gpp', avi: 'video/x-msvideo', m4v: 'video/mp4', mkv: 'video/x-matroska', mov: 'video/quicktime', mp4: 'video/mp4', mpeg: 'video/mpeg', mpg: 'video/mpeg', ogv: 'video/ogg', webm: 'video/webm' }
const maxImageSize = 500 * 1024
const formatSize = (bytes: number) => `${(bytes / 1024).toFixed(bytes >= 1024 * 1024 ? 1 : 0)}KB`

const workspaceRequest = async (slug: string) => {
  const cookieStore = await cookies()
  if (!cookieStore.get('payload-token')?.value) return { error: NextResponse.json({ message: '登录已失效，请重新登录。' }, { status: 401 }) }
  const { user } = await getMeUser()
  if (!user) return { error: NextResponse.json({ message: '登录已失效，请重新登录。' }, { status: 401 }) }
  const company = await getAccessibleWorkspaceCompanyBySlug(user, slug)
  if (!company || cookieStore.get('payload-tenant')?.value !== String(company.id)) return { error: NextResponse.json({ message: '当前工作公司已切换，请返回公司选择后重试。' }, { status: 409 }) }
  return { company, user }
}

export async function GET(request: Request, { params }: Context) {
  const { company: slug } = await params
  const access = await workspaceRequest(slug)
  if ('error' in access) return access.error
  const search = new URL(request.url).searchParams
  const query = search.get('query')?.trim().slice(0, 200) || ''
  const kind = search.get('type') || 'image'
  const rawPage = search.get('page') || '1'
  const page = Number(rawPage)
  if (!['image', 'video', 'pdf'].includes(kind) || !/^\d+$/.test(rawPage) ||
      !Number.isSafeInteger(page) || page < 1 || page > 1_000_000)
    return NextResponse.json({ message: '文件类型或页码无效。' }, { status: 422 })
  const payload = await getPayload({ config })
  const result = await payload.find({
    collection: 'media',
    depth: 0,
    limit: 48,
    page,
    locale: 'zh',
    overrideAccess: false,
    select: { alt: true, filename: true, filesize: true, mimeType: true, thumbnailURL: true, url: true, updatedAt: true },
    sort: '-updatedAt',
    user: access.user,
    where: {
      and: [
        { tenant: { equals: access.company.id } },
        kind === 'pdf' ? { mimeType: { equals: PRODUCT_DATASHEET_MIME } }
          : { mimeType: { contains: `${kind}/` } },
        ...(query ? [{ or: [{ filename: { contains: query } }, { alt: { contains: query } }] }] : []),
      ],
    },
  })
  return NextResponse.json({
    docs: result.docs, totalDocs: result.totalDocs, page: result.page,
    totalPages: result.totalPages, hasNextPage: result.hasNextPage,
  }, { headers: { 'Cache-Control': 'private, no-store' } })
}

export async function POST(request: Request, { params }: Context) {
  const { company: slug } = await params
  const access = await workspaceRequest(slug)
  if ('error' in access) return access.error
  if (!userHasRole(access.user, ['super-admin', 'site-admin', 'editor', 'customer']))
    return NextResponse.json({ message: '当前账号只有查看权限，不能上传文件。' }, { status: 403 })
  if (Number(request.headers.get('content-length') || 0) > 257 * 1024 * 1024)
    return NextResponse.json({ message: '上传内容过大。' }, { status: 413 })
  const form = await request.formData().catch(() => null)
  const file = form?.get('file')
  const alt = typeof form?.get('alt') === 'string' ? String(form.get('alt')).trim() : ''
  const productImage = form?.get('productImage') === 'true'
  const homepageBanner = form?.get('homepageBanner') === 'true'
  const homepageVideo = form?.get('homepageVideo') === 'true'
  const productDatasheet = form?.get('productDatasheet') === 'true'
  if ([productImage, homepageBanner, homepageVideo, productDatasheet].filter(Boolean).length > 1)
    return NextResponse.json({ message: '一次上传只能用于一种文件类型。' }, { status: 422 })
  const fileExtension = file instanceof File ? file.name.split('.').pop()?.toLowerCase() || '' : ''
  const resolvedMimeType = file instanceof File && file.type ? file.type : videoMimeByExtension[fileExtension] || ''
  const isVideo = Boolean(resolvedMimeType.startsWith('video/') || videoExtensions.has(fileExtension))
  if (!(file instanceof File)) return NextResponse.json({ message: '请选择要上传的文件。' }, { status: 422 })
  if (!alt) return NextResponse.json({ message: '请输入文件说明。' }, { status: 422 })
  if (productDatasheet && (fileExtension !== 'pdf' ||
      !['', PRODUCT_DATASHEET_MIME, 'application/octet-stream'].includes(file.type)))
    return NextResponse.json({ message: '产品资料仅支持 PDF 文件。' }, { status: 422 })
  if (!productDatasheet && (homepageVideo ? !isVideo : !imageTypes.has(file.type) || ((productImage || homepageBanner) && file.type === 'image/svg+xml'))) return NextResponse.json({ message: homepageVideo ? '请选择视频文件。推荐 MP4 或 WebM，其他常见视频格式也可上传。' : productImage || homepageBanner ? '图片仅支持 JPG、PNG 或 WebP。' : '仅支持 JPG、PNG、WebP 或 SVG 图片。' }, { status: 422 })
  const limit = productDatasheet ? MAX_PRODUCT_DATASHEET_BYTES : homepageVideo ? 256 * 1024 * 1024 : maxImageSize
  if (file.size === 0 || file.size > limit) return NextResponse.json({
    message: productDatasheet
      ? 'PDF 文件须大于 0 且不超过 10MB。'
      : homepageVideo
      ? '本地视频大小须大于 0 且不超过 256MB。'
      : file.size === 0
        ? '图片文件为空，请重新选择。'
        : `图片大小为 ${formatSize(file.size)}，超过单张 500KB 限制，请压缩后重新上传。`,
  }, { status: 422 })

  let buffer = Buffer.from(await file.arrayBuffer())
  let uploadName = file.name, uploadSize = file.size
  let cleanup: (() => Promise<void>) | undefined
  if (form?.has('videoUploadId')) {
    if (!homepageVideo) return NextResponse.json({ message: '仅视频支持分段上传。' }, { status: 422 })
    try {
      const staged = await stageVideoChunk({
        company: access.company.id, user: access.user.id,
        id: String(form.get('videoUploadId') || ''), index: String(form.get('chunkIndex') || ''),
        count: String(form.get('chunkCount') || ''), total: String(form.get('totalSize') || ''),
        name: file.name, mime: resolvedMimeType, data: buffer,
      })
      if (!staged.complete) return NextResponse.json({ message: '视频分段已接收。' }, { status: 202 })
      cleanup = staged.cleanup
      buffer = await readFile(staged.assembled)
      uploadName = staged.name
      uploadSize = staged.size
    } catch (error) {
      await cleanup?.()
      return NextResponse.json({ message: error instanceof VideoChunkError ? error.message : '视频合并失败，请重新上传。' }, { status: error instanceof VideoChunkError ? error.status : 500 })
    }
  }
  if (productDatasheet && buffer.subarray(0, 5).toString('ascii') !== '%PDF-')
    return NextResponse.json({ message: '文件内容不是有效的 PDF，请重新选择。' }, { status: 422 })

  try {
    const payload = await getPayload({ config })
    const media = await payload.create({
      collection: 'media',
      data: { alt, tenant: access.company.id },
      file: { data: buffer, mimetype: productDatasheet ? PRODUCT_DATASHEET_MIME : resolvedMimeType || file.type, name: uploadName, size: uploadSize },
      depth: 0,
      locale: 'zh',
      // The multi-tenant plugin restricts direct creates to platform admins.
      // This endpoint has already checked the role, assigned company and active tenant.
      overrideAccess: true,
      user: access.user,
    })
    return NextResponse.json({ media, message: productDatasheet ? 'PDF 已上传，保存产品后应用。' : homepageVideo ? '视频已上传成功。' : '图片已上传成功。' }, { status: 201 })
  } catch (error) {
    console.error('[workspace-media-upload]', error)
    return NextResponse.json({ message: productDatasheet ? 'PDF 上传失败，请稍后重试。' : homepageVideo ? '视频上传失败，请确认文件为常见视频格式且不超过 256MB。' : '图片上传失败，请稍后重试。' }, { status: 500 })
  } finally { await cleanup?.() }
}
