import { handleVideoProjects } from '@/platform/video/api'

type Params = { params: Promise<{ company: string }> }

export async function GET(request: Request, { params }: Params) {
  const { company } = await params
  return handleVideoProjects(request, company)
}

export async function POST(request: Request, { params }: Params) {
  const { company } = await params
  return handleVideoProjects(request, company)
}
