import { handleVideoWorkerAPI } from '@/platform/video/api'

type Params = { params: Promise<{ action: string }> }

export async function POST(request: Request, { params }: Params) {
  const { action } = await params
  return handleVideoWorkerAPI(request, action)
}
