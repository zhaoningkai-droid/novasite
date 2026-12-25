import { randomBytes, randomUUID } from 'node:crypto'
import { cookies } from 'next/headers'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { SocialError } from './plans'
import { exchangeYoutubeCode, refreshYoutubeToken, youtubeChannels, verifyYoutubeChannel, type YoutubeCredential, type YoutubeChannel } from './youtube-client'
import { openYoutubeContext, sealYoutubeContext, saveYoutubeSecret, readYoutubeSecret, removeYoutubeSecret, youtubeSetupIssues } from './youtube-vault'

type Context = {tenant:number; actor:number; slug:string; nonce:string; expires:number; pending?:string}
type Pending = {tenant:number; actor:number; refreshToken:string; channels:YoutubeChannel[]}
const cookieName = 'novasite-social-youtube'
function redirectURI() {
  if (youtubeSetupIssues().length) throw new SocialError('YouTube 授权尚未配置。',503)
  return new URL(process.env.SOCIAL_YOUTUBE_REDIRECT_URI!).toString()
}
async function store(context:Context) {
  const jar = await cookies()
  jar.set(cookieName,sealYoutubeContext(context),{httpOnly:true,sameSite:'lax',secure:new URL(redirectURI()).protocol==='https:',path:'/',maxAge:600})
}
export async function clearYoutubeContext() { (await cookies()).delete(cookieName) }
export async function getYoutubeContext(tenant?:number,actor?:number) {
  let c:Context
  try { c = openYoutubeContext<Context>((await cookies()).get(cookieName)?.value || '') }
  catch { throw new SocialError('YouTube 授权已失效，请重新开始。',409) }
  if (c.expires < Date.now() || (tenant !== undefined && c.tenant !== tenant) || (actor !== undefined && c.actor !== actor))
    throw new SocialError('YouTube 授权归属无效。',403)
  return c
}
export async function startYoutubeAuthorization(tenant:number,actor:number,slug:string,origin:string) {
  const redirect = redirectURI()
  if (new URL(origin).origin !== new URL(redirect).origin) throw new SocialError('后台地址与 YouTube 回调地址不一致。',409)
  const context:Context = {tenant,actor,slug,nonce:randomBytes(24).toString('hex'),expires:Date.now()+600000}
  await store(context)
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({client_id:process.env.SOCIAL_YOUTUBE_CLIENT_ID!,redirect_uri:redirect,
    response_type:'code',scope:'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
    access_type:'offline',prompt:'consent',state:context.nonce}).toString()
  return url.toString()
}
export async function completeYoutubeAuthorization(code:string,state:string,tenant:number,actor:number) {
  const c = await getYoutubeContext(tenant,actor)
  if (!code || c.pending || !c.nonce || state !== c.nonce) throw new SocialError('YouTube 授权校验失败。',409)
  const token = await exchangeYoutubeCode(code,redirectURI())
  if (!token.refreshToken) throw new SocialError('未取得离线授权，请重新授权。',409)
  const channels = await youtubeChannels(token.accessToken)
  if (!channels.length) throw new SocialError('未找到可用 YouTube 频道。',409)
  const pending = await saveYoutubeSecret({tenant,actor,refreshToken:token.refreshToken,channels} satisfies Pending)
  try { await store({...c,pending,nonce:''}) } catch (error) { await removeYoutubeSecret(pending); throw error }
  return c.slug
}
async function pendingYoutube(tenant:number,actor:number) {
  const c = await getYoutubeContext(tenant,actor)
  if (!c.pending) throw new SocialError('请先完成 YouTube 授权。',409)
  const data = await readYoutubeSecret<Pending>(c.pending)
  if (data.tenant !== tenant || data.actor !== actor) throw new SocialError('授权归属无效。',403)
  return {c,data}
}
export async function youtubeOptions(tenant:number,actor:number) {
  return (await pendingYoutube(tenant,actor)).data.channels
}
export async function bindYoutubeAccount(pool:PostgresAdapter['pool'],tenant:number,actor:number,id:string) {
  const {c,data} = await pendingYoutube(tenant,actor)
  const channel = data.channels.find(x => x.channelId === id)
  if (!channel) throw new SocialError('请选择已授权的频道。',409)
  const access = await refreshYoutubeToken(data.refreshToken)
  await verifyYoutubeChannel(access,channel.channelId)
  const credential = await saveYoutubeSecret({...channel,tenantId:tenant,refreshToken:data.refreshToken} satisfies YoutubeCredential)
  const client = await pool.connect().catch(async error => {
    await removeYoutubeSecret(credential).catch(() => {})
    throw error
  })
  let commitStarted = false
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[tenant+':youtube'])
    const existing = await client.query("SELECT id,external_id FROM platform_social.accounts WHERE tenant_id=$1 AND platform='youtube' AND state<>'disabled' FOR UPDATE",[tenant])
    if (existing.rowCount && existing.rows[0].external_id !== id) throw new SocialError('请先解绑原 YouTube 频道。',409)
    if (existing.rowCount) await client.query("UPDATE platform_social.accounts SET credential_ref=$3,nickname=$4,state='connected',updated_at=now() WHERE tenant_id=$1 AND id=$2",
      [tenant,existing.rows[0].id,credential,channel.nickname])
    else await client.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,$2,'youtube',$3,$4,$5,'connected')",
      [randomUUID(),tenant,id,channel.nickname,credential])
    commitStarted = true
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    // A lost COMMIT response may still mean this credential is bound.
    if (!commitStarted) await removeYoutubeSecret(credential).catch(() => {})
    throw error
  } finally { client.release() }
  await clearYoutubeContext()
  await removeYoutubeSecret(c.pending!).catch(() => {})
}
