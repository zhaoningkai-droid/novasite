import { randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { metaConfigured, openMetaContext, sealMetaContext, saveMetaSecret, readMetaSecret, removeMetaSecret } from './meta-vault'
import { exchangeMetaCode, exchangeMetaLongLivedToken, listMetaChoices, type MetaChoice } from './meta-client'
import { SocialError } from './plans'
import type { PostgresAdapter } from '@payloadcms/db-postgres'

type Context = { tenant:number; actor:number; slug:string; platform:'facebook'|'instagram'; nonce:string; expires:number; pending?:string }
const cookieName = 'novasite-social-meta'
function redirectURI() {
  if (!metaConfigured()) throw new SocialError('Meta 应用尚未配置。',503)
  const url = new URL(process.env.SOCIAL_META_REDIRECT_URI!)
  if (url.pathname !== '/api/social/meta/callback' || url.search || url.hash ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname))))
    throw new SocialError('Meta 回调地址配置无效。',503)
  return url.toString()
}
/** The authorization cookie is host-only. The callback must return to the
 * same public workspace origin that starts the authorization. */
export function assertMetaAuthorizationOrigin(origin:string) {
  const redirect = new URL(redirectURI())
  let source:URL
  try { source = new URL(origin) } catch { throw new SocialError('后台地址无效，请重新打开账号管理。',409) }
  if (source.origin !== redirect.origin)
    throw new SocialError('当前后台地址与 Meta 回调地址不一致。请从配置的回调域名打开 NovaSite 后重新授权，或联系管理员统一地址。',409)
}
async function storeContext(context:Context) {
  const jar = await cookies()
  jar.set(cookieName,sealMetaContext(context),{httpOnly:true,sameSite:'lax',
    secure:new URL(redirectURI()).protocol === 'https:',path:'/',maxAge:600})
}
export async function clearMetaContext() { (await cookies()).delete(cookieName) }
export async function getMetaContext(tenant?:number,actor?:number): Promise<Context> {
  const value = (await cookies()).get(cookieName)?.value
  let c:Context
  try { c = openMetaContext<Context>(value || '') } catch { throw new SocialError('授权已失效，请重新开始。',409) }
  if (c.expires < Date.now() || (tenant !== undefined && c.tenant !== tenant) ||
    (actor !== undefined && c.actor !== actor) || !['facebook','instagram'].includes(c.platform))
    throw new SocialError('授权上下文无效，请重新开始。',409)
  return c
}
export async function startMetaAuthorization(tenant:number,actor:number,slug:string,platform:'facebook'|'instagram',origin:string) {
  assertMetaAuthorizationOrigin(origin)
  const redirect = redirectURI()
  const context:Context = {tenant,actor,slug,platform,nonce:randomBytes(24).toString('hex'),expires:Date.now()+600000}
  await storeContext(context)
  const url = new URL('https://www.facebook.com/' + process.env.SOCIAL_META_API_VERSION + '/dialog/oauth')
  url.search = new URLSearchParams({client_id:process.env.SOCIAL_META_APP_ID!,redirect_uri:redirect,state:context.nonce,
    scope:platform === 'facebook' ? 'pages_show_list,pages_read_engagement,pages_manage_posts'
      : 'pages_show_list,pages_read_engagement,instagram_basic,instagram_content_publish'}).toString()
  return url.toString()
}
export async function completeMetaAuthorization(code:string,state:string,tenant:number,actor:number) {
  const context = await getMetaContext(tenant,actor)
  if (context.pending || !code || state !== context.nonce) throw new SocialError('授权校验失败。',409)
  const shortToken = await exchangeMetaCode(code,redirectURI())
  const token = await exchangeMetaLongLivedToken(shortToken)
  const choices = (await listMetaChoices(token,fetch,context.platform)).filter(c => c.platform === context.platform)
  if (!choices.length) throw new SocialError('没有找到具有发布权限的目标账号。',409)
  const pending = await saveMetaSecret({tenant,actor,choices})
  await storeContext({...context,pending,nonce:''})
  return context.slug
}
type Pending = { tenant:number; actor:number; choices:MetaChoice[] }
export async function metaOptions(tenant:number,actor:number) {
  const c = await getMetaContext(tenant,actor)
  if (!c.pending) throw new SocialError('请先完成 Meta 授权。',409)
  const data = await readMetaSecret<Pending>(c.pending)
  if (data.tenant !== tenant || data.actor !== actor) throw new SocialError('授权归属无效。',403)
  return data.choices.map(({externalId,nickname,platform}) => ({externalId,nickname,platform}))
}
export async function bindMetaAccount(pool:PostgresAdapter['pool'],tenant:number,actor:number,externalId:string) {
  const c = await getMetaContext(tenant,actor)
  if (!c.pending) throw new SocialError('请先完成授权。',409)
  const data = await readMetaSecret<Pending>(c.pending)
  if (data.tenant !== tenant || data.actor !== actor) throw new SocialError('授权归属无效。',403)
  const choice = data.choices.find(x => x.externalId === externalId && x.platform === c.platform)
  if (!choice) throw new SocialError('请选择授权列表中的账号。')
  const credential = await saveMetaSecret({...choice,tenantId:tenant})
  const client = await pool.connect().catch(async error => {
    await removeMetaSecret(credential).catch(() => {})
    throw error
  })
  let commitStarted = false
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[tenant + ':' + choice.platform])
    const existing = await client.query("SELECT id,external_id FROM platform_social.accounts WHERE tenant_id=$1 AND platform=$2 AND state<>'disabled' FOR UPDATE",[tenant,choice.platform])
    if (existing.rowCount && existing.rows[0].external_id !== choice.externalId)
      throw new SocialError('此平台已绑定其他账号，请先解绑。',409)
    if (existing.rowCount) await client.query("UPDATE platform_social.accounts SET credential_ref=$3,nickname=$4,state='connected',updated_at=now() WHERE tenant_id=$1 AND id=$2",[tenant,existing.rows[0].id,credential,choice.nickname])
    else {
      const { randomUUID } = await import('node:crypto')
      await client.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,$2,$3,$4,$5,$6,'connected')",
        [randomUUID(),tenant,choice.platform,choice.externalId,choice.nickname,credential])
    }
    commitStarted = true
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    // COMMIT may have succeeded even when its response was lost.
    if (!commitStarted) await removeMetaSecret(credential).catch(() => {})
    throw error
  } finally { client.release() }
  await clearMetaContext()
  await removeMetaSecret(c.pending).catch(() => {})
}
