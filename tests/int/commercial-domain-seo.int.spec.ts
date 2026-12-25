// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { validateBinding } from '@/platform/commercial/domains'
import { normalizeDomain } from '@/platform/commercial/rules'
afterEach(()=>vi.unstubAllEnvs())
describe('commercial domain boundaries',()=>{
  it('protects platform and legacy hosts',()=>{
    vi.stubEnv('PLATFORM_ROOT_DOMAIN','example.org')
    vi.stubEnv('PLATFORM_ADMIN_HOST','admin.example.org')
    vi.stubEnv('PLATFORM_CUSTOM_DOMAINS',JSON.stringify({old:{primary:'legacy.example.net'}}))
    expect(()=>validateBinding('admin.example.org')).toThrow()
    expect(()=>validateBinding('legacy.example.net')).toThrow()
    expect(validateBinding('www.customer.example')).toBe('www.customer.example')
  })
  it('rejects unsafe domain input',()=>{
    for (const host of ['127.0.0.1','localhost','example.org/path','user@example.org','a..org'])
      expect(()=>normalizeDomain(host)).toThrow()
  })
})
