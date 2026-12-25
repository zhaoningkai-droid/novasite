// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { requireSameOrigin } from '@/platform/commercial/validation'
import { safeNext } from '@/platform/commercial/rules'
import { buildReceiptsTotal } from '@/platform/commercial/currency'
import { releaseReadiness } from '@/platform/commercial/release-readiness'

describe('V1 delivery rules from the confirmed plan', () => {
  it('accepts browser operations from this management host, including a local port', () => {
    for (const host of ['localhost:3100','admin.example.com']) {
      expect(() => requireSameOrigin(new Request('http://localhost/api', {headers:{host,origin:'https://'+host}}))).not.toThrow()
    }
  })
  it.each([null,'null','https://other.example','https://admin.example.com.evil.test','https://admin.example.com/path'])('rejects untrusted mutation origin %s', origin => {
    const headers=new Headers({host:'admin.example.com'})
    if(origin!==null) headers.set('origin',origin)
    expect(() => requireSameOrigin(new Request('https://admin.example.com/api',{headers}))).toThrow('请求来源无效')
  })
  it('keeps login return links within the management site', () => {
    for(const value of ['//other.example','/\\other.example','/\t/other.example','/\n/other.example'])
      expect(safeNext(value)).toBe('/workspace/companies')
    expect(safeNext('/workspace/example/website/analytics?x=1')).toBe('/workspace/example/website/analytics?x=1')
  })
  it('does not count a renewal or its reversal toward the build price', () => {
    const rows=[{id:'build',kind:'build',amount_fen:5000},{id:'renew',kind:'renewal',amount_fen:19900}]
    expect(buildReceiptsTotal(rows)).toBe(5000)
    expect(buildReceiptsTotal([...rows,{id:'reversal',kind:'reversal',amount_fen:19900,reversal_of:'renew'}])).toBe(5000)
    expect(buildReceiptsTotal([...rows,{id:'reversal',kind:'reversal',amount_fen:5000,reversal_of:'build'}])).toBe(0)
  })
  it('never confuses local feature enablement with production acceptance or exposes a secret', () => {
    const checks=releaseReadiness({NOVASITE_COMMERCIAL_V1:'true',SMTP_PASSWORD:'private-secret'})
    expect(checks.every(c=>!c.configured)).toBe(true)
    expect(JSON.stringify(checks)).not.toContain('private-secret')
    expect(checks.find(c=>c.id==='google')?.detail).toContain('不代表已收录')
  })
})
