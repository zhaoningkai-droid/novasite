// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/platform/commercial/public-sitemap-request',()=>({requestPublicSitemap:(value:string,options?:RequestInit)=>fetch(value,options)}))
import { checkPublicSitemap } from '@/platform/commercial/sitemap-preflight'
const url='https://customer.example/sitemap.xml'
const xml=(loc='https://customer.example/en/products/one?x=1&amp;y=2')=>`<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${loc}</loc></url></urlset>`
afterEach(()=>vi.unstubAllGlobals())
describe('public sitemap readiness before a Google submission',()=>{
 it('accepts a valid same-site sitemap and does not follow redirects',async()=>{
  const fetcher=vi.fn().mockResolvedValue(new Response(xml()))
  vi.stubGlobal('fetch',fetcher)
  expect(await checkPublicSitemap(url)).toEqual({count:1})
  expect(fetcher).toHaveBeenCalledWith(url,expect.objectContaining({redirect:'error',cache:'no-store'}))
 })
 it.each([xml('https://other.example/en'),xml('http://customer.example/en'),'<html><body>Login</body></html>','<urlset>','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>',xml().replace('<url><loc>','<url><extra/><loc>')+'broken',xml().replace('<loc>','<loc>https://customer.example/</loc><loc>')])('rejects invalid, empty, foreign or non-XML maps',async body=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(body)))
  await expect(checkPublicSitemap(url)).rejects.toThrow('站点地图')
 })
 it('rejects an unreachable map before Google receives any request',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('Unavailable',{status:503})))
  await expect(checkPublicSitemap(url)).rejects.toThrow('HTTP 503')
 })
 it('accepts a same-origin sitemap index',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>https://customer.example/sitemap.xml?part=1</loc></sitemap></sitemapindex>')))
  expect(await checkPublicSitemap(url)).toEqual({count:1})
 })
 it('rejects document type declarations',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('<!DOCTYPE urlset>'+xml().replace('<?xml version="1.0"?>',''))))
  await expect(checkPublicSitemap(url)).rejects.toThrow()
 })
})
