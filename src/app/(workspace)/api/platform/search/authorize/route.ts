import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { commercialAdmin, commercialResponse, CommercialError } from '@/platform/commercial/server'
import { activeProperty, authorizationURL, seal } from '@/platform/commercial/search-console'
export async function GET(request:Request) {
  try {
    const {pool,user}=await commercialAdmin()
    const tenant=Number(new URL(request.url).searchParams.get('tenant'))
    if (!Number.isSafeInteger(tenant)||tenant<1) throw new CommercialError('公司编号无效')
    await activeProperty(pool,tenant)
    const state=randomBytes(32).toString('base64url')
    const response=NextResponse.redirect(authorizationURL(state))
    response.cookies.set('commercial-gsc-state',seal({state,tenant,actor:user.id,expires:Date.now()+600000}),{
      httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/api/platform/search/callback',maxAge:600})
    return response
  } catch(e) {return commercialResponse(e)}
}
