import { handleVideoProjectItem } from '@/platform/video/api'

type Params = { params: Promise<{ company: string; id: string }> }

export async function GET(request: Request, { params }: Params) {
  const { company, id } = await params
  return handleVideoProjectItem(request, company, id)
}

export async function PATCH(request: Request, { params }: Params) {
  const { company, id } = await params
  return handleVideoProjectItem(request, company, id)
}

export async function POST(request: Request, { params }: Params) {
  const { company, id } = await params
  return handleVideoProjectItem(request, company, id)
}

export async function DELETE(request: Request, { params }: Params) {
  const { company, id } = await params
  return handleVideoProjectItem(request, company, id)
}
