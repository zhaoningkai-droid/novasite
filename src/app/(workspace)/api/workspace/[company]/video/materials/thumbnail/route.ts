import { handleVideoMaterialThumbnail } from '@/platform/video/api'

type Params = { params: Promise<{ company: string }> }

export async function GET(request: Request, { params }: Params) {
  const { company } = await params
  return handleVideoMaterialThumbnail(request, company)
}
