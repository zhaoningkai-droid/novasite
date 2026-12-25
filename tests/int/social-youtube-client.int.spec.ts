import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, copyFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { finishYoutubeCover, uploadYoutubeVideo, verifyYoutubeChannel, youtubeUploadURL } from '../../src/platform/social/youtube-client'

const channel = 'UC' + 'a'.repeat(22), video = 'abcdefghijk'
const channels = () => Response.json({items:[{id:channel,snippet:{title:'测试频道'}}]})
afterEach(() => vi.unstubAllEnvs())
describe('YouTube 官方上传适配',() => {
  it.each(['processed','processing','private','wrong-channel','cover-failed'])('已有作品补设首帧 %s',async state => {
    const calls:{url:string;method:string}[] = []
    const fetcher = vi.fn(async (url:unknown,options?:RequestInit) => {
      const address=String(url), method=options?.method || 'GET'
      calls.push({url:address,method})
      if (address.includes('/channels?')) return channels()
      if (address.includes('/thumbnails/set'))
        return state === 'cover-failed' ? new Response(null,{status:403}) : Response.json({items:[{}]})
      return Response.json({items:[{id:video,snippet:{channelId:state === 'wrong-channel' ? 'other' : channel},
        status:{privacyStatus:state === 'private' ? 'private' : 'public',uploadStatus:'processed'},
        processingDetails:{processingStatus:state === 'processing' ? 'processing' : 'succeeded'}}]})
    }) as unknown as typeof fetch
    const result=finishYoutubeCover({accessToken:'token',channelId:channel,videoId:video,
      file:path.resolve('tests/fixtures/social-manual/sample.mp4')},fetcher)
    if (state === 'processed') await expect(result).resolves.toMatchObject({state:'published'})
    else await expect(result).rejects.toThrow()
    expect(calls.filter(c => c.method !== 'GET')).toHaveLength(['processed','cover-failed'].includes(state) ? 1 : 0)
    expect(calls.filter(c => c.method !== 'GET').every(c => c.url.includes('/thumbnails/set'))).toBe(true)
  })
  it('拒绝非 Google 上传会话地址',() => {
    for (const url of ['https://evil.example/upload/youtube/v3/videos','http://www.googleapis.com/upload/youtube/v3/videos',
      'https://www.googleapis.com.evil.example/upload/youtube/v3/videos','https://www.googleapis.com/other'])
      expect(() => youtubeUploadURL(url)).toThrow()
  })
  it('频道不一致时不建立上传会话',async () => {
    const fetcher = vi.fn(async () => Response.json({items:[]}))
    await expect(verifyYoutubeChannel('token',channel,fetcher)).rejects.toThrow('不一致')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it.each(['processed','uploaded','interrupted','thumbnail-failed'])('单次上传与回执状态 %s',async status => {
    const dir = await mkdtemp(path.join(tmpdir(),'youtube-fixture-'))
    try {
      const file = path.join(dir,'video.mp4'); await copyFile(path.resolve('tests/fixtures/social-manual/sample.mp4'),file)
      const calls:string[] = []
      const fetcher = vi.fn(async (url:unknown,options?:RequestInit) => {
        const method = options?.method || 'GET'; calls.push(method)
        if (String(url).includes('/channels?')) return channels()
        if (String(url).includes('/thumbnails/set')) return status === 'thumbnail-failed' ? new Response(null,{status:403}) : Response.json({items:[{}]})
        if (method === 'POST') {
          const body = JSON.parse(String(options?.body))
          expect(body.status).toEqual({privacyStatus:'public',selfDeclaredMadeForKids:false,containsSyntheticMedia:true})
          return new Response(null,{status:200,headers:{location:'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=test'}})
        }
        if (method === 'PUT') return status === 'interrupted' ? new Response(null,{status:503}) : Response.json({id:video})
        return Response.json({items:[{id:video,snippet:{channelId:channel},status:{privacyStatus:'public',uploadStatus:status === 'thumbnail-failed' ? 'processed' : status},processingDetails:{processingStatus:'succeeded'}}]})
      }) as unknown as typeof fetch
      const result = await uploadYoutubeVideo({accessToken:'token',channelId:channel,file,caption:'测试标题\n#话题',
        madeForKids:false,aiGenerated:true},fetcher,0)
      expect(result.state).toBe(status === 'processed' ? 'published' : 'unknown')
      expect(calls.filter(x=>x==='POST')).toHaveLength(['processed','thumbnail-failed'].includes(status) ? 2 : 1)
      expect(calls.filter(x=>x==='PUT')).toHaveLength(1)
      if (status === 'uploaded') expect(result).toMatchObject({externalJob:video})
    } finally { await rm(dir,{recursive:true,force:true}) }
  })
  it('未声明儿童受众时不调用上传',async () => {
    const fetcher = vi.fn()
    const result = await uploadYoutubeVideo({accessToken:'token',channelId:channel,file:'video.mp4',caption:'测试',
      madeForKids:undefined as never,aiGenerated:false},fetcher)
    expect(result.state).toBe('failed'); expect(fetcher).not.toHaveBeenCalled()
  })
})
