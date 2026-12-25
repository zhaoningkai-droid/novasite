import { createCipheriv, createDecipheriv, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import type { Pool } from 'pg'
import { CommercialError } from './validation'
import { checkPublicSitemap } from './sitemap-preflight'
function key() {
  const raw=Buffer.from(process.env.COMMERCIAL_GSC_ENCRYPTION_KEY || '', 'base64')
  if (raw.length!==32) throw new CommercialError('请配置 GSC 加密密钥',503)
  return raw
}
export function seal(value: unknown) {
  const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',key(),iv)
  const bytes=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()])
  return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64url')
}
export function unseal(value: string): any {
  const bytes=Buffer.from(value,'base64url'), decipher=createDecipheriv('aes-256-gcm',key(),bytes.subarray(0,12))
  decipher.setAuthTag(bytes.subarray(12,28))
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8'))
}
export function gscConfig() {
  const id=process.env.COMMERCIAL_GSC_CLIENT_ID, secret=process.env.COMMERCIAL_GSC_CLIENT_SECRET, callback=process.env.COMMERCIAL_GSC_CALLBACK_URL
  if (!id || !secret || !callback) throw new CommercialError('Google 授权尚未配置',503)
  key()
  return {id,secret,callback}
}
export function authorizationURL(state:string) {
  const c=gscConfig()
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search=new URLSearchParams({client_id:c.id,redirect_uri:c.callback,response_type:'code',scope:'https://www.googleapis.com/auth/webmasters',access_type:'offline',prompt:'consent',state}).toString()
  return url
}
export function equalState(a:string,b:string) {
  const x=Buffer.from(a),y=Buffer.from(b)
  return x.length===y.length && timingSafeEqual(x,y)
}
async function tokenRequest(data:Record<string,string>) {
  const c=gscConfig()
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({...data,client_id:c.id,client_secret:c.secret}),signal:AbortSignal.timeout(15000),cache:'no-store'})
  if (!r.ok) throw new CommercialError('Google 授权失败或已过期',502)
  return await r.json() as {access_token:string;refresh_token?:string;expires_in:number}
}
export async function activeProperty(pool:Pool, tenant:number) {
  const r=await pool.query(`SELECT d.hostname FROM platform_commercial.domains d JOIN public.tenants t ON t.id=d.tenant_id
    WHERE d.tenant_id=$1 AND d.kind='primary' AND d.state='active' AND t.status='published'`,[tenant])
  if (!r.rows[0]) throw new CommercialError('请先发布已核验的正式主域')
  return 'https://'+r.rows[0].hostname+'/'
}
/** URL-prefix resources and DNS-verified Domain resources can both authorize this host. */
export function matchingSearchProperty(entries: {siteUrl:string;permissionLevel:string}[], property:string) {
  const writable=entries.filter(e=>['siteOwner','siteFullUser'].includes(e.permissionLevel))
  if(writable.some(e=>e.siteUrl===property)) return property
  const hostname=new URL(property).hostname
  return writable.filter(e=>{
    if(!e.siteUrl.startsWith('sc-domain:')) return false
    const domain=e.siteUrl.slice(10).toLowerCase()
    return /^[a-z0-9.-]+$/.test(domain) && domain.includes('.') && !domain.startsWith('.') &&
      (hostname===domain || hostname.endsWith('.'+domain))
  }).sort((a,b)=>b.siteUrl.length-a.siteUrl.length)[0]?.siteUrl || null
}
export async function connectGoogle(pool:Pool, tenant:number, code:string) {
  const property=await activeProperty(pool,tenant)
  const c=gscConfig()
  const token=await tokenRequest({code,grant_type:'authorization_code',redirect_uri:c.callback})
  if (!token.refresh_token) throw new CommercialError('未获得离线授权，请重新授权')
  const sites=await fetch('https://www.googleapis.com/webmasters/v3/sites',{headers:{Authorization:'Bearer '+token.access_token},signal:AbortSignal.timeout(15000),cache:'no-store'})
  if (!sites.ok) throw new CommercialError('无法核验 Google 资源权限',502)
  const entries=(await sites.json()).siteEntry as {siteUrl:string;permissionLevel:string}[] | undefined
  const resource=matchingSearchProperty(entries || [],property)
  if (!resource) throw new CommercialError('请先在 Search Console 验证正式域名对应的网址前缀或域名资源，并授予完整权限')
  await pool.query(`INSERT INTO platform_commercial.search_connections(tenant_id,property_url,credential_ref,verified_at)
    VALUES($1,$2,$3,now()) ON CONFLICT(tenant_id) DO UPDATE SET property_url=excluded.property_url,credential_ref=excluded.credential_ref,verified_at=now()`,[tenant,property,seal({refresh:token.refresh_token,resource})])
}
export async function submitGoogle(pool:Pool, tenant:number, retryUnknown = false) {
  const property=await activeProperty(pool,tenant)
  const site=await pool.query('SELECT * FROM platform_commercial.search_connections WHERE tenant_id=$1 AND property_url=$2',[tenant,property])
  if (!site.rows[0]) throw new CommercialError('请先授权当前域名的 Search Console')
  const enabled=await pool.query('SELECT seo_indexing_enabled FROM public.tenants WHERE id=$1',[tenant])
  if (!enabled.rows[0]?.seo_indexing_enabled) throw new CommercialError('请先开启搜索收录')
  const connection=await pool.connect()
  const lockKey='commercial-gsc-'+tenant
  let locked=false
  try {
    locked=(await connection.query('SELECT pg_try_advisory_lock(hashtext($1)) AS locked',[lockKey])).rows[0].locked
    if (!locked) throw new CommercialError('已有提交正在处理，请稍后查看记录',409)
    const sitemap=property+'sitemap.xml'
    const recent=await connection.query(`SELECT status,error_summary FROM platform_commercial.submissions
      WHERE tenant_id=$1 AND sitemap_url=$2 ORDER BY submitted_at DESC LIMIT 1`,[tenant,sitemap])
    const last=recent.rows[0]
    if (last && ['queued','unknown'].includes(last.status) && !retryUnknown)
      throw new CommercialError('上次结果未知，请先在 Google 核实，再明确选择重试',409)
    const cooldown=await connection.query(`SELECT 1 FROM platform_commercial.submissions WHERE tenant_id=$1 AND sitemap_url=$2
      AND status='submitted' AND submitted_at>now()-interval '60 seconds' LIMIT 1`,[tenant,sitemap])
    if (cooldown.rowCount) return {status:'submitted',error:null,sitemap}
    const id=randomUUID()
    await connection.query("INSERT INTO platform_commercial.submissions(id,tenant_id,sitemap_url,status) VALUES($1,$2,$3,'queued')",[id,tenant,sitemap])
    let status='failed', error:string|null=null
    try {
      await checkPublicSitemap(sitemap)
      const credential=unseal(site.rows[0].credential_ref)
      const resource=credential.resource || property
      if(matchingSearchProperty([{siteUrl:resource,permissionLevel:'siteOwner'}],property)!==resource)
        throw new CommercialError('Google 授权资源与当前域名不匹配，请重新授权')
      const token=await tokenRequest({refresh_token:credential.refresh,grant_type:'refresh_token'})
      // Once the PUT starts, a timeout can leave delivery ambiguous.
      status='unknown'
      const response=await fetch('https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(resource)+'/sitemaps/'+encodeURIComponent(sitemap),{
        method:'PUT',headers:{Authorization:'Bearer '+token.access_token},signal:AbortSignal.timeout(15000),cache:'no-store'})
      status=response.ok?'submitted':'failed'
      if (!response.ok) error='Google HTTP '+response.status
    } catch (e) {
      error=status==='unknown'?'请求结果未知，请在 Search Console 核实':
        e instanceof CommercialError ? e.message : '授权刷新失败，请重新授权'
    }
    await connection.query('UPDATE platform_commercial.submissions SET status=$2,error_summary=$3 WHERE id=$1',[id,status,error])
    return {status,error,sitemap}
  } finally {
    if (locked) await connection.query('SELECT pg_advisory_unlock(hashtext($1))',[lockKey]).catch(()=>{})
    connection.release()
  }
}
