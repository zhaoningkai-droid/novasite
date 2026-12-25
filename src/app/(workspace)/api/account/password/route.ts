import { getPayload } from 'payload'
import config from '@payload-config'
import { getMeUser } from '@/utilities/getMeUser'
export async function POST(request:Request) {
  try {
    if (!request.headers.get('origin') || new URL(request.headers.get('origin')!).host!==request.headers.get('host')) return Response.json({message:'请求来源无效'},{status:403})
    const {user}=await getMeUser()
    if (!user) return Response.json({message:'请登录'},{status:401})
    const {current,password}=await request.json()
    if (typeof current!=='string' || typeof password!=='string' || password.length<10 || password.length>128)
      return Response.json({message:'密码格式无效'},{status:422})
    const payload=await getPayload({config})
    const auth=await payload.login({collection:'users',data:{email:user.email,password:current}})
    if (auth.user?.id!==user.id) throw new Error('invalid')
    await payload.update({collection:'users',id:user.id,overrideAccess:true,data:{password,sessions:[]}})
    return Response.json({message:'密码已更新，原登录已失效，请重新登录'}, {
      headers: {'Set-Cookie':'payload-token=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax'+(process.env.NODE_ENV==='production'?'; Secure':'')},
    })
  } catch {return Response.json({message:'当前密码错误或更新失败'},{status:403})}
}
