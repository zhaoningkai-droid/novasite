// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const dns=vi.hoisted(()=>({resolveTxt:vi.fn(),lookup:vi.fn(),connect:vi.fn()}))
vi.mock('node:dns/promises',()=>({resolveTxt:dns.resolveTxt,lookup:dns.lookup}))
vi.mock('node:tls',()=>({connect:dns.connect}))
import { verifyDomain } from '@/platform/commercial/domains'
beforeEach(()=>{
  vi.stubEnv('PLATFORM_DOMAINS_ENABLED','true')
  vi.stubEnv('COMMERCIAL_INGRESS_IPV4','8.8.8.8')
  dns.resolveTxt.mockResolvedValue([['proof']])
  dns.lookup.mockResolvedValue([{address:'8.8.8.8',family:4}])
  dns.connect.mockImplementation((_options,ready)=>{
    const socket={end:vi.fn(),setTimeout:vi.fn(),on:vi.fn()}
    queueMicrotask(ready)
    return socket
  })
})
afterEach(()=>{vi.clearAllMocks();vi.unstubAllEnvs()})
describe('domain verification',()=>{
  it('requires ownership, allowed ingress and valid TLS',async()=>{
    await expect(verifyDomain('customer.example','proof')).resolves.toBe(true)
    expect(dns.resolveTxt).toHaveBeenCalledWith('_novasite-verify.customer.example')
    expect(dns.connect).toHaveBeenCalledWith(expect.objectContaining({servername:'customer.example',rejectUnauthorized:true}),expect.any(Function))
  })
  it('rejects missing ownership before connecting',async()=>{
    await expect(verifyDomain('customer.example','wrong')).rejects.toThrow()
    expect(dns.connect).not.toHaveBeenCalled()
  })
  it('rejects unexpected or mixed ingress addresses',async()=>{
    dns.lookup.mockResolvedValue([{address:'8.8.8.8'},{address:'127.0.0.1'}])
    await expect(verifyDomain('customer.example','proof')).rejects.toThrow()
    expect(dns.connect).not.toHaveBeenCalled()
  })
  it('rejects disabled ingress',async()=>{
    vi.stubEnv('PLATFORM_DOMAINS_ENABLED','false')
    await expect(verifyDomain('customer.example','proof')).rejects.toThrow()
  })
})
