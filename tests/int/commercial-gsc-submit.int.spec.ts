// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/platform/commercial/public-sitemap-request',()=>({requestPublicSitemap:(value:string,options?:RequestInit)=>fetch(value,options)}))
import { seal, submitGoogle } from '@/platform/commercial/search-console'
const property='https://customer.example/'
const sitemapXML='<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://customer.example/en</loc></url></urlset>'
let credential:string
beforeEach(()=>{
  vi.stubEnv('COMMERCIAL_GSC_ENCRYPTION_KEY',Buffer.alloc(32,7).toString('base64'))
  vi.stubEnv('COMMERCIAL_GSC_CLIENT_ID','test-client')
  vi.stubEnv('COMMERCIAL_GSC_CLIENT_SECRET','test-secret')
  vi.stubEnv('COMMERCIAL_GSC_CALLBACK_URL','https://admin.example/api/platform/search/callback')
  credential=seal({refresh:'test-refresh'})
})
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals()})
function fixture(last?:string) {
  const calls:{sql:string;params:unknown[]}[]=[]
  const query=vi.fn(async(sql:string,params:unknown[]=[])=>{
    calls.push({sql,params})
    if(sql.includes('SELECT d.hostname')) return {rows:[{hostname:'customer.example'}]}
    if(sql.includes('SELECT * FROM platform_commercial.search_connections')) return {rows:[{credential_ref:credential}]}
    if(sql.includes('SELECT seo_indexing_enabled')) return {rows:[{seo_indexing_enabled:true}]}
    if(sql.includes('pg_try_advisory_lock')) return {rows:[{locked:true}]}
    if(sql.includes('SELECT status,error_summary')) return {rows:last?[{status:last}]:[]}
    return {rows:[],rowCount:0}
  })
  const release=vi.fn()
  return {pool:{query,connect:async()=>({query,release})} as any,calls,release}
}
describe('Google sitemap submission',()=>{
  it('uses a DNS-verified Domain resource while keeping the sitemap on the current formal host',async()=>{
    credential=seal({refresh:'test-refresh',resource:'sc-domain:customer.example'})
    const {pool}=fixture()
    const fetcher=vi.fn().mockResolvedValueOnce(new Response(sitemapXML)).mockResolvedValueOnce(Response.json({access_token:'test'})).mockResolvedValueOnce(new Response(null,{status:204}))
    vi.stubGlobal('fetch',fetcher)
    expect((await submitGoogle(pool,1)).status).toBe('submitted')
    const address=decodeURIComponent(String(fetcher.mock.calls[2][0]))
    expect(address).toContain('/sites/sc-domain:customer.example/sitemaps/https://customer.example/sitemap.xml')
  })
  it('records success without asserting indexing',async()=>{
    const {pool,calls,release}=fixture()
    vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(new Response(sitemapXML)).mockResolvedValueOnce(Response.json({access_token:'test'})).mockResolvedValueOnce(new Response(null,{status:204})))
    expect(await submitGoogle(pool,1)).toEqual({status:'submitted',error:null,sitemap:property+'sitemap.xml'})
    expect(calls.some(c=>c.sql.includes('UPDATE platform_commercial.submissions') && c.params[1]==='submitted')).toBe(true)
    expect(release).toHaveBeenCalled()
  })
  it('records expired authorization before any sitemap request',async()=>{
    const {pool,calls}=fixture()
    const fetcher=vi.fn().mockResolvedValueOnce(new Response(sitemapXML)).mockResolvedValueOnce(new Response(null,{status:401}))
    vi.stubGlobal('fetch',fetcher)
    expect((await submitGoogle(pool,1)).status).toBe('failed')
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(calls.some(c=>c.sql.includes('UPDATE platform_commercial.submissions') && c.params[1]==='failed')).toBe(true)
  })
  it('requires explicit retry after an ambiguous request',async()=>{
    const {pool}=fixture('unknown')
    const fetcher=vi.fn()
    vi.stubGlobal('fetch',fetcher)
    await expect(submitGoogle(pool,1)).rejects.toThrow()
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('records a timeout after PUT as unknown',async()=>{
    const {pool}=fixture()
    vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(new Response(sitemapXML)).mockResolvedValueOnce(Response.json({access_token:'test'})).mockRejectedValueOnce(new Error('timeout')))
    expect((await submitGoogle(pool,1)).status).toBe('unknown')
  })
})
