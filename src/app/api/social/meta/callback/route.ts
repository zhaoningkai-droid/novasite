import { NextResponse } from 'next/server'
import { getMetaContext, completeMetaAuthorization, clearMetaContext } from '@/platform/social/meta-oauth'
import { workspaceSettingsScope } from '@/platform/workspace-settings-api'
export const runtime = 'nodejs'
export async function GET(request:Request) {
  try {
    const context = await getMetaContext()
    const scope = await workspaceSettingsScope(context.slug,['super-admin','site-admin'])
    if (scope.error || scope.company.id !== context.tenant || scope.user.id !== context.actor)
      throw new Error('Invalid session')
    const params = new URL(request.url).searchParams
    await completeMetaAuthorization(params.get('code') || '',params.get('state') || '',scope.company.id,scope.user.id)
    const destination = new URL('/workspace/' + encodeURIComponent(context.slug) + '/social/accounts',process.env.SOCIAL_META_REDIRECT_URI)
    destination.searchParams.set('meta','select')
    return NextResponse.redirect(destination)
  } catch {
    await clearMetaContext()
    return new Response('Meta 授权未完成，请返回账号管理重新授权。',{status:400,headers:{'Cache-Control':'no-store'}})
  }
}
