import { handleVideoTtsConfig } from '@/platform/video/tts-api'

export const runtime = 'nodejs'
type Context = { params: Promise<{ company: string }> }
export async function GET(request: Request, { params }: Context) {
  return handleVideoTtsConfig(request, (await params).company)
}
export async function PUT(request: Request, { params }: Context) {
  return handleVideoTtsConfig(request, (await params).company)
}
