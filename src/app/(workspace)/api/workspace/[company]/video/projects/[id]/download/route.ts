import { handleVideoDownload } from '@/platform/video/api'

type Params = { params: Promise<{ company: string; id: string }> }

export async function GET(request: Request, { params }: Params) {
  const { company, id } = await params
  return handleVideoDownload(request, company, id)
}
