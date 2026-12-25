// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { matchingSearchProperty } from '@/platform/commercial/search-console'
describe('customer Google resources verified through DNS or URL-prefix verification',()=>{
 it('prefers the exact HTTPS URL-prefix resource when available',()=>{
  expect(matchingSearchProperty([{siteUrl:'sc-domain:customer.example',permissionLevel:'siteOwner'},{siteUrl:'https://www.customer.example/',permissionLevel:'siteFullUser'}],'https://www.customer.example/')).toBe('https://www.customer.example/')
 })
 it('accepts a writable Domain resource covering the formal host',()=>{
  expect(matchingSearchProperty([{siteUrl:'sc-domain:customer.example',permissionLevel:'siteOwner'}],'https://www.customer.example/')).toBe('sc-domain:customer.example')
 })
 it('rejects lookalike domains and read-only resources',()=>{
  expect(matchingSearchProperty([{siteUrl:'sc-domain:customer.example',permissionLevel:'siteOwner'}],'https://customer.example.evil.test/')).toBeNull()
  expect(matchingSearchProperty([{siteUrl:'sc-domain:customer.example',permissionLevel:'siteRestrictedUser'}],'https://www.customer.example/')).toBeNull()
 })
})
