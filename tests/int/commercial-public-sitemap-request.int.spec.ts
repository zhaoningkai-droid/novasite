// @vitest-environment node
import { EventEmitter } from 'node:events'
import { beforeEach, describe, expect, it, vi } from 'vitest'
const state=vi.hoisted(()=>({resolve:vi.fn(),request:vi.fn(),status:200}))
vi.mock('@/platform/geo/source-fetch',()=>({resolveGeoSourceAddresses:state.resolve}))
vi.mock('node:https',()=>({request:state.request}))
import { requestPublicSitemap } from '@/platform/commercial/public-sitemap-request'
beforeEach(()=>{
 vi.resetAllMocks();state.status=200
 state.resolve.mockResolvedValue([{address:'8.8.8.8',family:4}])
 state.request.mockImplementation((_url, _options, ready)=>{
  const req=new EventEmitter() as EventEmitter & {end:()=>void}
  req.end=()=>queueMicrotask(()=>{
   const res=Object.assign(new EventEmitter(),{statusCode:state.status,headers:{},destroy:vi.fn()})
   ready(res)
   queueMicrotask(()=>{res.emit('data',Buffer.from('<urlset/>'));res.emit('end')})
  })
  return req
 })
})
describe('sitemap HTTP requests stay on verified public addresses',()=>{
 it('pins DNS to the connection while retaining the original HTTPS hostname',async()=>{
  const response=await requestPublicSitemap('https://customer.example/sitemap.xml')
  expect(response.status).toBe(200)
  expect(await response.text()).toBe('<urlset/>')
  const [url,options]=state.request.mock.calls[0]
  expect(url.hostname).toBe('customer.example')
  expect(options.agent).toBe(false)
  expect(options.rejectUnauthorized).not.toBe(false)
  const callback=vi.fn()
  options.lookup('customer.example',{},callback)
  expect(callback).toHaveBeenCalledWith(null,'8.8.8.8',4)
 })
 it('never connects when public DNS validation rejects a private or mixed answer',async()=>{
  state.resolve.mockRejectedValue(new Error('private answer'))
  await expect(requestPublicSitemap('https://customer.example/sitemap.xml')).rejects.toThrow()
  expect(state.request).not.toHaveBeenCalled()
 })
 it('returns a redirect response without following it to a different host',async()=>{
  state.status=302
  expect((await requestPublicSitemap('https://customer.example/sitemap.xml')).status).toBe(302)
  expect(state.request).toHaveBeenCalledOnce()
 })
 it.each(['http://customer.example/map.xml','https://user:secret@customer.example/map.xml','https://customer.example:8443/map.xml'])('rejects nonstandard or credential-bearing addresses %s',async url=>{
  await expect(requestPublicSitemap(url)).rejects.toThrow()
  expect(state.request).not.toHaveBeenCalled()
 })
})
