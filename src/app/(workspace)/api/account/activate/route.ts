import { getPayload } from 'payload'
import config from '@payload-config'
import { commercialPool } from '@/platform/commercial/catalog-public'
import { tokenDigest } from '@/platform/commercial/invites'
export async function POST(request: Request) {
  try {
    const origin = request.headers.get('origin')
    if (!origin || new URL(origin).host !== request.headers.get('host')) return Response.json({message:'请求来源无效'},{status:403})
    const {token,password} = await request.json()
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) || typeof password !== 'string' || password.length<10 || password.length>128)
      return Response.json({message:'链接或密码无效，密码至少 10 位'},{status:422})
    const pool = await commercialPool()
    if (!pool) return Response.json({message:'服务未启用'},{status:503})
    const claim = await pool.query(`UPDATE platform_commercial.invites SET used_at=now() WHERE token_digest=$1 AND used_at IS NULL
      AND revoked_at IS NULL AND expires_at>now() RETURNING user_id,tenant_id`,[tokenDigest(token)])
    if (!claim.rows[0]) return Response.json({message:'链接已失效，请联系管理员重发'},{status:410})
    const payload = await getPayload({config})
    const user = await payload.findByID({collection:'users',id:claim.rows[0].user_id,overrideAccess:true,depth:0})
    if (user.roles?.length!==1 || user.roles[0]!=='customer' || !user.tenants?.some(r=>(typeof r.tenant==='number'?r.tenant:r.tenant.id)===claim.rows[0].tenant_id))
      return Response.json({message:'账号权限已变更，请联系管理员'},{status:403})
    await payload.update({collection:'users',id:user.id,overrideAccess:true,data:{password,sessions:[]}})
    return Response.json({message:'密码已设置，请登录'})
  } catch { return Response.json({message:'设密失败，请联系管理员重发链接'},{status:503}) }
}
