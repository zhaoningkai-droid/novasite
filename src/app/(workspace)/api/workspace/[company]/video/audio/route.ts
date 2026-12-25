import { handleVideoAudioAPI } from '@/platform/video/api'

type Params = { params: Promise<{ company: string }> }

export async function GET(request: Request, { params }: Params) {
  const { company } = await params
  return handleVideoAudioAPI(request, company)
}

export async function POST(request: Request, { params }: Params) {
  const { company } = await params
  return handleVideoAudioAPI(request, company)
}
