import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { commercialAdmin, CommercialError, requiredText } from './server'
export const tokenDigest = (token: string) => createHash('sha256').update(token).digest('hex')
export async function issueInvite(tenant: number, emailInput?: unknown) {
  const { pool, payload } = await commercialAdmin()
  const found = await pool.query('SELECT 1 FROM platform_commercial.clients WHERE tenant_id=$1',[tenant])
  if (!found.rowCount) throw new CommercialError('请先建立商业客户档案',404)
  const email = requiredText(emailInput,254).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new CommercialError('邮箱格式无效')
  const matches = await payload.find({collection:'users',where:{email:{equals:email}},limit:2,overrideAccess:true,depth:0})
  let account = matches.docs[0]
  if (account) {
    const tenants = account.tenants?.map(r=>typeof r.tenant==='number'?r.tenant:r.tenant.id) || []
    if (account.roles?.length!==1 || account.roles[0]!=='customer' || tenants.length!==1 || tenants[0]!==tenant)
      throw new CommercialError('该邮箱已用于其他账号',409)
  } else {
    account = await payload.create({ collection:'users', overrideAccess:true, data:{
      email, name:email, password:randomBytes(48).toString('base64url'), roles:['customer'], tenants:[{tenant}]
    } })
  }
  const token = randomBytes(32).toString('base64url')
  const conn = await pool.connect()
  try {
    await conn.query('BEGIN')
    await conn.query('SELECT tenant_id FROM platform_commercial.clients WHERE tenant_id=$1 FOR UPDATE',[tenant])
    await conn.query('UPDATE platform_commercial.invites SET revoked_at=now() WHERE user_id=$1 AND used_at IS NULL AND revoked_at IS NULL',[account.id])
    await conn.query("INSERT INTO platform_commercial.invites(id,tenant_id,user_id,token_digest,expires_at) VALUES($1,$2,$3,$4,now()+interval '24 hours')",[randomUUID(),tenant,account.id,tokenDigest(token)])
    await conn.query('COMMIT')
  } catch(e) { await conn.query('ROLLBACK'); throw e } finally { conn.release() }
  return { path:'/activate?token='+token, email }
}
