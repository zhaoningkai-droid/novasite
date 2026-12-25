import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { commercialAdmin, commercialResponse, CommercialError } from '@/platform/commercial/server'
import { connectGoogle, equalState, unseal } from '@/platform/commercial/search-console'
export async function GET(request:Request) {
  const store=await cookies()
  const raw=store.get('commercial-gsc-state')?.value
  try {
    const {pool,user}=await commercialAdmin()
    const q=new URL(request.url).searchParams
    if (!raw || !q.get('state') || !q.get('code')) throw new CommercialError('授权取消或状态失效')
    const state=unseal(raw)
    if (!equalState(state.state,q.get('state')!) || state.actor!==user.id || state.expires<Date.now()) throw new CommercialError('授权状态失效',403)
    await connectGoogle(pool,state.tenant,q.get('code')!)
    return clearState(new NextResponse(null,{status:303,headers:{Location:'/showcase-admin?gsc=connected&tenant='+state.tenant}}))
  } catch(e) {return clearState(commercialResponse(e))}
}

function clearState(response:Response) {
  const headers=new Headers(response.headers)
  headers.append('Set-Cookie','commercial-gsc-state=; Path=/api/platform/search/callback; Max-Age=0; HttpOnly; SameSite=Lax'+(process.env.NODE_ENV==='production'?'; Secure':''))
  return new Response(response.body,{status:response.status,headers})
}
