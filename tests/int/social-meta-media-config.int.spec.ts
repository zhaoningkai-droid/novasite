import { afterEach, describe, expect, it, vi } from 'vitest'
import { metaMediaConfigured, probeMetaMediaURL } from '../../src/platform/social/meta-media-config'
afterEach(() => vi.unstubAllEnvs())
describe('Instagram 视频传输配置',() => {
  it('必须启用且使用无凭据的 HTTPS 根地址',() => {
    vi.stubEnv('SOCIAL_META_PUBLIC_MEDIA_ENABLED','false')
    vi.stubEnv('SOCIAL_META_MEDIA_ORIGIN','https://media.example.test')
    expect(metaMediaConfigured()).toBe(false)
    vi.stubEnv('SOCIAL_META_PUBLIC_MEDIA_ENABLED','true')
    for (const origin of ['http://media.example.test','https://user:pass@media.example.test',
      'https://media.example.test/path','https://media.example.test/?token=x','invalid']) {
      vi.stubEnv('SOCIAL_META_MEDIA_ORIGIN',origin)
      expect(metaMediaConfigured()).toBe(false)
    }
    vi.stubEnv('SOCIAL_META_MEDIA_ORIGIN','https://media.example.test')
    expect(metaMediaConfigured()).toBe(true)
  })
  it('创建作品前核对签名地址的完整长度和分段读取',async () => {
    vi.stubEnv('SOCIAL_META_PUBLIC_MEDIA_ENABLED','true')
    vi.stubEnv('SOCIAL_META_MEDIA_ORIGIN','https://media.example.test')
    const url = 'https://media.example.test/api/social/media/signed_token'
    const fetcher = vi.fn(async (_url:unknown, options?:RequestInit) => {
      expect(options?.redirect).toBe('error')
      expect(options?.credentials).toBe('omit')
      if (options?.method === 'HEAD') return new Response(null,{headers:{'content-type':'video/mp4','content-length':'42'}})
      expect(new Headers(options?.headers).get('range')).toBe('bytes=0-0')
      return new Response(new Uint8Array([1]),{status:206,headers:{'content-type':'video/mp4','content-length':'1','content-range':'bytes 0-0/42'}})
    }) as unknown as typeof fetch
    expect(await probeMetaMediaURL(url,42,fetcher)).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(await probeMetaMediaURL('https://other.example.test/api/social/media/token',42,fetcher)).toBe(false)
    expect(await probeMetaMediaURL(url+'?redirect=other',42,fetcher)).toBe(false)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
  it('拒绝不可达、错误长度、非视频及不支持分段的地址',async () => {
    vi.stubEnv('SOCIAL_META_PUBLIC_MEDIA_ENABLED','true')
    vi.stubEnv('SOCIAL_META_MEDIA_ORIGIN','https://media.example.test')
    const url = 'https://media.example.test/api/social/media/token'
    const failed = vi.fn(async () => { throw Error('offline') }) as unknown as typeof fetch
    expect(await probeMetaMediaURL(url,42,failed)).toBe(false)
    for (const headers of [{'content-type':'text/html','content-length':'42'},
      {'content-type':'video/mp4','content-length':'41'}]) {
      const fetcher = vi.fn(async () => new Response(null,{headers})) as unknown as typeof fetch
      expect(await probeMetaMediaURL(url,42,fetcher)).toBe(false)
      expect(fetcher).toHaveBeenCalledTimes(1)
    }
    const noRange = vi.fn(async (_url:unknown, options?:RequestInit) =>
      options?.method === 'HEAD'
        ? new Response(null,{headers:{'content-type':'video/mp4','content-length':'42'}})
        : new Response('ignored',{headers:{'content-type':'video/mp4'}})) as unknown as typeof fetch
    expect(await probeMetaMediaURL(url,42,noRange)).toBe(false)
  })
})
