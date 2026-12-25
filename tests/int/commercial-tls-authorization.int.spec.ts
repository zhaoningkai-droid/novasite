// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
const state=vi.hoisted(()=>({query:vi.fn(),find:vi.fn(),ownership:vi.fn()}))
vi.mock('@payload-config',()=>({default:{}}))
vi.mock('payload',()=>({getPayload:async()=>({db:{pool:{query:state.query}},find:state.find})}))
vi.mock('@/platform/commercial/domains',()=>({verifyDomainOwnership:state.ownership}))
import { GET } from '@/app/(workspace)/api/platform/tls-authorization/route'
const request=(domain:string,host='app:3000')=>new Request('http://app:3000/api/platform/tls-authorization?domain='+encodeURIComponent(domain),{headers:{host}})
beforeEach(()=>{
 vi.resetAllMocks()
 vi.stubEnv('PLATFORM_DOMAINS_ENABLED','true');vi.stubEnv('PLATFORM_ROOT_DOMAIN','example.org');vi.stubEnv('PLATFORM_ADMIN_HOST','admin.example.org')
 vi.stubEnv('PLATFORM_CUSTOM_DOMAINS','');vi.stubEnv('NOVASITE_COMMERCIAL_V1','true')
 state.find.mockResolvedValue({docs:[{id:1}]})
 state.ownership.mockResolvedValue([{address:'8.8.8.8',family:4}])
 state.query.mockImplementation(async(sql:string,params:any[]=[])=>sql.includes('to_regclass')?{rows:[{name:'platform_commercial.domains'}]}:{rows:params[0]==='customer.example.com'?[{verification_token:'synthetic-proof'}]:[]})
})
afterEach(()=>vi.unstubAllEnvs())
describe('a newly registered customer domain can obtain its first certificate',()=>{
 it('allows the template showcase subdomain of the configured platform',async()=>{
  expect((await GET(request('demo.example.org'))).status).toBe(200)
  expect(state.ownership).not.toHaveBeenCalled()
 })
 it('authorizes a registered customer only after DNS ownership and ingress checks, without a circular TLS check',async()=>{
  expect((await GET(request('customer.example.com'))).status).toBe(200)
  expect(state.ownership).toHaveBeenCalledWith('customer.example.com','synthetic-proof')
 })
 it('does not approve an arbitrary domain or a public call to the internal authorization endpoint',async()=>{
  expect((await GET(request('unknown.example.com'))).status).toBe(403)
  expect((await GET(request('customer.example.com','admin.example.org'))).status).toBe(403)
  expect(state.ownership).not.toHaveBeenCalled()
 })
 it('does not approve a customer when DNS proof has been removed or changed',async()=>{
  state.ownership.mockRejectedValue(new Error('ownership missing'))
  expect((await GET(request('customer.example.com'))).status).toBe(503)
 })
 it('keeps the old tenant certificate flow when the commercial feature is off',async()=>{
  vi.stubEnv('NOVASITE_COMMERCIAL_V1','false')
  expect((await GET(request('old.example.org'))).status).toBe(200)
  expect((await GET(request('customer.example.com'))).status).toBe(403)
 })
 it.each(['https://customer.example.com','customer.example.com:443','customer.example.com/path'])('rejects invalid certificate authority %s',async domain=>{
  expect((await GET(request(domain))).status).toBe(403)
 })
})
