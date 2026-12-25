// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
vi.mock('@/platform/commercial/public-sitemap-request',()=>({requestPublicSitemap:(value:string,options?:RequestInit)=>fetch(value,options)}))
import { Pool } from 'pg'
import { commercialSQL } from '@/platform/commercial/schema'
const state=vi.hoisted(()=>({pool:undefined as unknown as Pool,verify:vi.fn()}))
vi.mock('@/platform/commercial/server',async()=>{
 const { CommercialError }=await import('@/platform/commercial/validation')
 return { CommercialError, commercialAdmin:async()=>({pool:state.pool,user:{id:1}}) }
})
vi.mock('@/platform/commercial/domains',async(importOriginal)=>({
 ...(await importOriginal<typeof import('@/platform/commercial/domains')>()),verifyDomain:state.verify,
}))
import { domainAction } from '@/platform/commercial/domain-service'
import { serviceAction } from '@/platform/commercial/lifecycle'
import { connectGoogle, submitGoogle } from '@/platform/commercial/search-console'
const url=process.env.TEST_COMMERCIAL_DATABASE_URL
const parsed=url?new URL(url):null
const isolated=!!parsed && ['localhost','127.0.0.1'].includes(parsed.hostname) && parsed.port==='63150' && /^\/commercial_test_[a-z0-9]+$/.test(parsed.pathname)
describe.skipIf(!isolated)('isolated commercial domain workflow',()=>{
 beforeAll(async()=>{
  state.pool=new Pool({connectionString:url})
  const existing=await state.pool.query("SELECT to_regclass('public.tenants') t,to_regnamespace('platform_commercial') c")
  if(existing.rows[0].t || existing.rows[0].c) throw new Error('Refusing nonempty test database')
  await state.pool.query(`CREATE TABLE public.tenants(id integer PRIMARY KEY,status text,primary_domain text,seo_indexing_enabled boolean);
    CREATE TABLE public.users(id integer PRIMARY KEY); CREATE TABLE public.templates(id integer PRIMARY KEY);
    INSERT INTO tenants(id,status) VALUES(1,'building'),(2,'building'); INSERT INTO users VALUES(1);`)
  await state.pool.query(commercialSQL)
  await state.pool.query("INSERT INTO platform_commercial.clients(tenant_id,plan) VALUES(1,'basic'),(2,'basic')")
 })
 afterAll(async()=>{await state.pool?.end()})
 it('requires verification, publishes, preserves bindings during pauses and isolates tenants',async()=>{
  const add={action:'domain-add',tenantId:1,hostname:'one.example.com',kind:'primary'}
  const binding=await domainAction(add)
  expect(binding.state).toBe('pending')
  await expect(domainAction({...add,action:'domain-publish'})).rejects.toThrow()
  await expect(domainAction({...add,tenantId:2})).rejects.toThrow()
  state.verify.mockRejectedValueOnce(new Error('DNS not ready'))
  await expect(domainAction({...add,action:'domain-verify'})).rejects.toThrow('DNS not ready')
  expect((await state.pool.query('SELECT last_error FROM platform_commercial.domains WHERE hostname=$1',[add.hostname])).rows[0].last_error).toBe('DNS not ready')
  state.verify.mockResolvedValue(true)
  await domainAction({...add,action:'domain-verify'})
  await domainAction({...add,action:'domain-publish'})
  expect((await state.pool.query('SELECT status,primary_domain,seo_indexing_enabled FROM tenants WHERE id=1')).rows[0])
   .toEqual({status:'published',primary_domain:add.hostname,seo_indexing_enabled:false})
  // Exercise authorization and submission against a simulated Google endpoint.
  vi.stubEnv('COMMERCIAL_GSC_CLIENT_ID','test-client')
  vi.stubEnv('COMMERCIAL_GSC_CLIENT_SECRET','test-secret')
  vi.stubEnv('COMMERCIAL_GSC_CALLBACK_URL','https://admin.example.com/api/platform/search/callback')
  vi.stubEnv('COMMERCIAL_GSC_ENCRYPTION_KEY',Buffer.alloc(32,7).toString('base64'))
  const requests:{url:string;method:string}[]=[]
  vi.stubGlobal('fetch',async(input:RequestInfo|URL,options?:RequestInit)=>{
   const url=String(input),method=options?.method || 'GET'
   requests.push({url,method})
   if(url==='https://one.example.com/sitemap.xml') return new Response('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://one.example.com/zh</loc></url></urlset>')
   if(url.includes('oauth2.googleapis.com/token')) return Response.json({access_token:'test-access',refresh_token:'test-refresh',expires_in:3600})
   if(url.endsWith('/sites')) return Response.json({siteEntry:[{siteUrl:'https://one.example.com/',permissionLevel:'siteOwner'}]})
   if(method==='PUT') return new Response(null,{status:204})
   throw new Error('Unexpected external request')
  })
  try {
   await connectGoogle(state.pool,1,'test-code')
   await expect(submitGoogle(state.pool,1)).rejects.toThrow('请先开启搜索收录')
   await state.pool.query('UPDATE tenants SET seo_indexing_enabled=true WHERE id=1')
   expect((await submitGoogle(state.pool,1)).status).toBe('submitted')
   expect((await submitGoogle(state.pool,1)).status).toBe('submitted')
   expect(requests.filter(r=>r.method==='PUT')).toHaveLength(1)
   expect((await state.pool.query('SELECT status FROM platform_commercial.submissions')).rows).toEqual([{status:'submitted'}])
  } finally {vi.unstubAllGlobals();vi.unstubAllEnvs()}
  const alias={action:'domain-add',tenantId:1,hostname:'alias.example.com',kind:'alias'}
  await domainAction(alias)
  await domainAction({...alias,action:'domain-verify'})
  await domainAction({...alias,action:'domain-alias'})
  await expect(domainAction({...alias,tenantId:2,action:'domain-disable'})).rejects.toThrow()
  await serviceAction(state.pool,{action:'pause',tenantId:1},1)
  expect((await state.pool.query('SELECT status FROM tenants WHERE id=1')).rows[0].status).toBe('suspended')
  await serviceAction(state.pool,{action:'resume',tenantId:1},1)
  expect((await state.pool.query('SELECT status FROM tenants WHERE id=1')).rows[0].status).toBe('published')
  await expect(domainAction({...add,action:'domain-disable'})).rejects.toThrow()
  await domainAction({...alias,action:'domain-disable'})
  expect((await state.pool.query('SELECT state FROM platform_commercial.domains WHERE hostname=$1',[alias.hostname])).rows[0].state).toBe('disabled')
 })
})
