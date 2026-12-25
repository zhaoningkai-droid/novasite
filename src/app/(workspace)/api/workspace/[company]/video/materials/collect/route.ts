import { handleVideoMaterialCollect } from '@/platform/video/api'

type Params = { params: Promise<{ company: string }> }

export async function POST(request: Request, { params }: Params) {
  const { company } = await params
  return handleVideoMaterialCollect(request, company)
}
