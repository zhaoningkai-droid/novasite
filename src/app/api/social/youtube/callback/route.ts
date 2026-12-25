import { NextResponse } from 'next/server'
import { getYoutubeContext, completeYoutubeAuthorization, clearYoutubeContext } from '@/platform/social/youtube-oauth'
import { workspaceSettingsScope } from '@/platform/workspace-settings-api'
export const runtime = 'nodejs'
export async function GET(request:Request) {
  try {
    const c = await getYoutubeContext()
    const scope = await workspaceSettingsScope(c.slug,['super-admin','site-admin'])
    if (scope.error || scope.company.id !== c.tenant || scope.user.id !== c.actor) throw new Error()
    const params = new URL(request.url).searchParams
    await completeYoutubeAuthorization(params.get('code') || '',params.get('state') || '',c.tenant,c.actor)
    const destination = new URL('/workspace/'+encodeURIComponent(c.slug)+'/social/accounts',process.env.SOCIAL_YOUTUBE_REDIRECT_URI)
    destination.searchParams.set('youtube','select')
    return NextResponse.redirect(destination)
  } catch {
    await clearYoutubeContext()
    return new Response('YouTube 授权未完成，请返回账号管理重试。',{status:400,headers:{'Cache-Control':'no-store'}})
  }
}
