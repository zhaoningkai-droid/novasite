import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { commercialAdmin, CommercialError, requiredText } from './server'
export const tokenDigest = (token: string) => createHash('sha256').update(token).digest('hex')
export async function issueInvite(tenant: number, emailInput?: unknown) {
  const { pool, payload } = await commercialAdmin()
  const found = await pool.query('SELECT plan,offer_snapshot FROM platform_commercial.clients WHERE tenant_id=$1',[tenant])
  if (!found.rowCount) throw new CommercialError('请先建立商业客户档案',404)
  if (found.rows[0].offer_snapshot?.offerId === 'landing') throw new CommercialError('单页不含客户独立后台账号')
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

export async function setCustomerCredentials(tenant: number, accountInput: unknown, passwordInput: unknown, emailInput?: unknown) {
  const { pool, payload } = await commercialAdmin()
  const found = await pool.query('SELECT plan,offer_snapshot FROM platform_commercial.clients WHERE tenant_id=$1', [tenant])
  if (!found.rowCount) throw new CommercialError('请先建立商业客户档案', 404)
  if (found.rows[0].offer_snapshot?.offerId === 'landing') throw new CommercialError('单页不含客户独立后台账号')
  const rawAccount = requiredText(accountInput, 120).trim()
  const password = requiredText(passwordInput, 120)
  if (password.length < 6) throw new CommercialError('密码长度不能少于 6 位')
  const isEmail = rawAccount.includes('@')
  const suppliedEmail = typeof emailInput === 'string' ? emailInput.trim().toLowerCase() : ''
  const email = suppliedEmail || (isEmail
    ? rawAccount.toLowerCase()
    : `${rawAccount.toLowerCase().replace(/[^a-z0-9._-]/g, '') || 'client'}-${tenant}@client.novasite`)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new CommercialError('邮箱格式无效')
  const displayName = isEmail ? rawAccount.split('@')[0] : rawAccount

  // 优先查找该租户是否已有 customer 账号
  const existingForTenant = await payload.find({
    collection: 'users',
    overrideAccess: true,
    depth: 0,
    limit: 20,
    where: { and: [{ roles: { contains: 'customer' } }, { 'tenants.tenant': { equals: tenant } }] },
  })
  const tenantUser = existingForTenant.docs.find((u) => {
    const tIds = u.tenants?.map((r) => (typeof r.tenant === 'number' ? r.tenant : r.tenant.id)) || []
    return u.roles?.length === 1 && u.roles[0] === 'customer' && tIds.length === 1 && tIds[0] === tenant
  })

  if (tenantUser) {
    await payload.update({
      collection: 'users',
      id: tenantUser.id,
      overrideAccess: true,
      data: {
        name: displayName,
        ...(isEmail || suppliedEmail ? { email } : {}),
        password,
      },
    })
    return { account: displayName, email: isEmail || suppliedEmail ? email : tenantUser.email, updated: true }
  }

  const dup = await payload.find({
    collection: 'users',
    where: { or: [{ email: { equals: email } }, { name: { equals: displayName } }] },
    limit: 2,
    overrideAccess: true,
    depth: 0,
  })
  if (dup.docs.length) throw new CommercialError('该账号或邮箱已被其他用户占用，请换一个', 409)

  const created = await payload.create({
    collection: 'users',
    overrideAccess: true,
    data: {
      email,
      name: displayName,
      password,
      roles: ['customer'],
      tenants: [{ tenant }],
    },
  })
  return { account: displayName, email: created.email, updated: false }
}
