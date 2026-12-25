// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
vi.mock('@/platform/commercial/public-sitemap-request',()=>({requestPublicSitemap:(value:string,options?:RequestInit)=>fetch(value,options)}))
import { Pool } from 'pg'

const state = vi.hoisted(() => ({pool:undefined as unknown as Pool,verify:vi.fn()}))
vi.mock('@/platform/commercial/server', async () => {
 const {CommercialError} = await import('@/platform/commercial/validation')
 return {CommercialError,commercialAdmin:async()=>({pool:state.pool,user:{id:1}})}
})
vi.mock('@/platform/commercial/domains', async importOriginal => ({
 ...(await importOriginal<typeof import('@/platform/commercial/domains')>()),verifyDomain:state.verify,
}))
import { domainAction } from '@/platform/commercial/domain-service'
import { connectGoogle, submitGoogle } from '@/platform/commercial/search-console'

const tenant = Number(process.env.TEST_DELIVERY_TENANT_ID)
const url = process.env.TEST_COMMERCIAL_DATABASE_URL
const parsed = url ? new URL(url) : null
const allowed = !!tenant && parsed?.hostname === '127.0.0.1' && parsed.port === '63150' && parsed.pathname === '/commercial_app'
describe.runIf(allowed)('isolated delivery domain stage', () => {
 it('publishes the synthetic tenant and submits its sitemap to a simulated Google endpoint', async () => {
  state.pool = new Pool({connectionString:url})
  try {
   const row = (await state.pool.query('SELECT slug,status FROM tenants WHERE id=$1',[tenant])).rows[0]
   expect(row?.slug).toMatch(/^delivery-[a-f0-9]{8}-[a-f0-9]{3}$/)
   const hostname = row.slug + '.example.com'
   vi.stubEnv('COMMERCIAL_GSC_CLIENT_ID','local-client')
   vi.stubEnv('COMMERCIAL_GSC_CLIENT_SECRET','local-secret')
   vi.stubEnv('COMMERCIAL_GSC_CALLBACK_URL','https://admin.example.test/api/platform/search/callback')
   vi.stubEnv('COMMERCIAL_GSC_ENCRYPTION_KEY',Buffer.alloc(32,8).toString('base64'))
   const submissions: string[] = []
   vi.stubGlobal('fetch',async (input:RequestInfo|URL, options?:RequestInit) => {
    const address = String(input)
    if (address === 'https://' + hostname + '/sitemap.xml') return new Response('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://' + hostname + '/zh</loc></url></urlset>')
    if (address.includes('oauth2.googleapis.com/token')) return Response.json({access_token:'local-access',refresh_token:'local-refresh',expires_in:3600})
    if (address.endsWith('/sites')) return Response.json({siteEntry:[{siteUrl:'https://' + hostname + '/',permissionLevel:'siteOwner'}]})
    if (options?.method === 'PUT' && address.includes('sitemaps')) { submissions.push(address); return new Response(null,{status:204}) }
    throw new Error('Unexpected network request in isolated test')
   })
   state.verify.mockResolvedValue(true)
   const binding = {tenantId:tenant,hostname,kind:'primary'}
   expect((await domainAction({...binding,action:'domain-add'})).state).toBe('pending')
   expect((await domainAction({...binding,action:'domain-verify'})).state).toBe('verified')
   expect((await domainAction({...binding,action:'domain-publish'})).state).toBe('active')
   await state.pool.query('UPDATE tenants SET seo_indexing_enabled=true WHERE id=$1 AND slug=$2',[tenant,row.slug])
   await connectGoogle(state.pool,tenant,'local-code')
   expect((await submitGoogle(state.pool,tenant)).status).toBe('submitted')
   expect((await submitGoogle(state.pool,tenant)).status).toBe('submitted')
   expect(submissions).toHaveLength(1)
   expect(decodeURIComponent(submissions[0])).toContain('https://' + hostname + '/sitemap.xml')
   // Resume the separate HTTP check of the indexing-disabled and enabled states.
   await state.pool.query('UPDATE tenants SET seo_indexing_enabled=false WHERE id=$1 AND slug=$2',[tenant,row.slug])
  } finally {
   vi.unstubAllGlobals()
   vi.unstubAllEnvs()
   await state.pool.end()
  }
 })
})
