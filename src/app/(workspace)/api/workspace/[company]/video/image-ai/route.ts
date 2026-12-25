import { handleVideoImageAIAPI } from '@/platform/video/api'

type Params = { params: Promise<{ company: string }> }

export async function GET(request: Request, { params }: Params) {
  const { company } = await params
  return handleVideoImageAIAPI(request, company)
}

export async function PUT(request: Request, { params }: Params) {
  const { company } = await params
  return handleVideoImageAIAPI(request, company)
}

export async function POST(request: Request, { params }: Params) {
  const { company } = await params
  return handleVideoImageAIAPI(request, company)
}
