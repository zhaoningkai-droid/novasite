// @vitest-environment node
import { expect, it } from 'vitest'
import { commercialAdminOrigin, releaseReadiness } from '@/platform/commercial/release-readiness'
const env = {
  PLATFORM_ROOT_DOMAIN:'o669.com', PLATFORM_ADMIN_HOST:'admin.o669.com',
  NEXT_PUBLIC_SERVER_URL:'https://admin.o669.com', COMMERCIAL_ADMIN_URL:'https://admin.o669.com/',
  COMMERCIAL_SUPPORT_CONTACT:'Support', PLATFORM_DOMAINS_ENABLED:'true', COMMERCIAL_INGRESS_IPV4:'1.1.1.1',
  COMMERCIAL_GSC_CALLBACK_URL:'https://admin.o669.com/api/platform/search/callback',
  COMMERCIAL_GSC_CLIENT_ID:'fixture', COMMERCIAL_GSC_CLIENT_SECRET:'fixture-secret',
  COMMERCIAL_GSC_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64'),
}
it('checks the intended admin host, ingress and callback without contacting them',()=>{
  const checks=releaseReadiness(env)
  expect(checks.filter(c=>c.configured).map(c=>c.id)).toEqual(['domains','google','delivery'])
  expect(JSON.stringify(checks)).not.toContain('fixture-secret')
  expect(commercialAdminOrigin(env)).toBe('https://admin.o669.com')
})
it.each(['http://admin.o669.com','https://other.o669.com','https://admin.o669.com/?token=secret','https://x:y@admin.o669.com'])('excludes invalid delivery URL %s',url=>{
  expect(commercialAdminOrigin({...env,COMMERCIAL_ADMIN_URL:url})).toBeNull()
})
it('rejects invalid but populated settings',()=>{
  expect(releaseReadiness({...env,COMMERCIAL_INGRESS_IPV4:'127.0.0.1',COMMERCIAL_GSC_CALLBACK_URL:env.NEXT_PUBLIC_SERVER_URL,
    BACKUP_AUTOMATION_ENABLED:'true',BACKUP_JOB_DIRECTORY:'/public/files'}).filter(c=>c.configured).map(c=>c.id)).toEqual(['delivery'])
})
