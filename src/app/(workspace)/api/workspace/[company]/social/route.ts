import { handleSocialRequest } from '@/platform/social/api'
export const runtime = 'nodejs'
export const maxDuration = 360
type Context = { params: Promise<{ company: string }> }
export async function GET(request: Request, { params }: Context) {
  return handleSocialRequest(request, (await params).company)
}
export async function POST(request: Request, { params }: Context) {
  return handleSocialRequest(request, (await params).company)
}
