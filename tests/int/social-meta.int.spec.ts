import { afterEach, describe, expect, it, vi } from 'vitest'
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { checkMetaIdentity, exchangeMetaLongLivedToken, listMetaChoices, publishMetaVideo } from '../../src/platform/social/meta-client'

const credential = {tenantId:1,platform:'instagram' as const,externalId:'456',pageId:'123',nickname:'Test',token:'fixture-token'}
const response = (data:unknown) => new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}})
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); vi.restoreAllMocks() })
describe('Meta integration contract, simulated responses only',() => {
  it('exchanges the login token before requesting page credentials',async () => {
    vi.stubEnv('SOCIAL_META_API_VERSION','v27.0'); vi.stubEnv('SOCIAL_META_APP_ID','123')
    vi.stubEnv('SOCIAL_META_APP_SECRET','fixture-secret')
    const fetcher = vi.fn(async (_url:string) => response({access_token:'long-token'}))
    const token = await exchangeMetaLongLivedToken('short-token',fetcher as unknown as typeof fetch)
    expect(token).toBe('long-token')
    const url = new URL(String(fetcher.mock.calls[0][0]))
    expect(url.origin + url.pathname).toBe('https://graph.facebook.com/v27.0/oauth/access_token')
    expect(Object.fromEntries(url.searchParams)).toMatchObject({grant_type:'fb_exchange_token',client_id:'123',
      client_secret:'fixture-secret',fb_exchange_token:'short-token'})
  })
  it('stops when long-lived exchange fails without exposing credentials',async () => {
    vi.stubEnv('SOCIAL_META_API_VERSION','v27.0'); vi.stubEnv('SOCIAL_META_APP_ID','123')
    vi.stubEnv('SOCIAL_META_APP_SECRET','fixture-secret')
    const fetcher = vi.fn(async () => { throw new Error('secret-bearing URL') })
    await expect(exchangeMetaLongLivedToken('short-token',fetcher as unknown as typeof fetch))
      .rejects.toThrow('Meta 长期授权兑换失败，请重新授权。')
  })
  it('offers only pages with content permission and linked professional accounts',async () => {
    vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
    const fetcher = vi.fn(async () => response({data:[
      {id:'123',name:'Page',access_token:'token',tasks:['CREATE_CONTENT'],instagram_business_account:{id:'456',username:'brick.factory'}},
      {id:'321',name:'New Page',access_token:'new-token',tasks:['PROFILE_PLUS_CREATE_CONTENT']},
      {id:'999',name:'Read only',access_token:'other',tasks:['ANALYZE']},
    ]})) as unknown as typeof fetch
    const choices = await listMetaChoices('user-token',fetcher)
    expect(choices.map(x => [x.platform,x.externalId])).toEqual([['facebook','123'],['instagram','456'],['facebook','321']])
    expect(choices[1].nickname).toBe('@brick.factory')
  })
  it('uses the Instagram ID rather than the Facebook Page name when username is unavailable',async () => {
    vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
    const fetcher = vi.fn(async (url:unknown) => {
      expect(new URL(String(url)).searchParams.get('fields')).toContain('instagram_business_account{id,username}')
      return response({data:[{id:'123',name:'Page',access_token:'token',tasks:['CREATE_CONTENT'],
        instagram_business_account:{id:'456'}}]})
    }) as unknown as typeof fetch
    expect((await listMetaChoices('user-token',fetcher,'instagram')).find(x=>x.platform === 'instagram')?.nickname)
      .toBe('Instagram · 456')
  })
  it('does not request Instagram permissions when connecting Facebook only',async () => {
    vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
    const fetcher = vi.fn(async (url:unknown) => {
      expect(new URL(String(url)).searchParams.get('fields')).toBe('id,name,access_token,tasks')
      return response({data:[{id:'123',name:'Page',access_token:'token',tasks:['CREATE_CONTENT']}]})
    }) as unknown as typeof fetch
    expect((await listMetaChoices('user-token',fetcher,'facebook')).map(x=>x.platform)).toEqual(['facebook'])
  })
  it('rejects a changed account identity',async () => {
    vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
    const fetcher = vi.fn(async () => response({id:'123',instagram_business_account:{id:'777'}})) as unknown as typeof fetch
    await expect(checkMetaIdentity(credential,fetcher)).rejects.toThrow('身份')
  })
  it('never makes a network call while publishing is disabled',async () => {
    vi.stubEnv('SOCIAL_META_ALLOW_PUBLISH','false')
    const fetcher = vi.fn()
    const result = await publishMetaVideo({credential,file:'/unused',caption:'test'},fetcher as unknown as typeof fetch)
    expect(result.state).toBe('failed'); expect(fetcher).not.toHaveBeenCalled()
  })
  it('stops Facebook AI video before any request when the file cannot be inspected',async () => {
    vi.stubEnv('SOCIAL_META_ALLOW_PUBLISH','true')
    const fetcher = vi.fn()
    const result = await publishMetaVideo({credential:{...credential,platform:'facebook',externalId:'123'},
      file:'/unused',caption:'test',aiGenerated:true},fetcher as unknown as typeof fetch)
    expect(result).toMatchObject({state:'failed',definitelyNotSubmitted:true})
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('submits a Facebook reel once and reads its receipt after processing',async () => {
    const dir = await mkdtemp(join(tmpdir(),'novasite-meta-test-'))
    try {
      const file = join(dir,'fixture.mp4')
      await promisify(execFile)('ffmpeg',['-v','error','-f','lavfi','-i','color=c=black:s=540x960:r=24',
        '-t','4','-c:v','libx264','-threads','1','-preset','ultrafast','-pix_fmt','yuv420p',file])
      vi.stubEnv('SOCIAL_META_ALLOW_PUBLISH','true'); vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
      const calls:string[] = []
      const timer = globalThis.setTimeout
      vi.spyOn(globalThis,'setTimeout').mockImplementation(((fn: (...args:unknown[]) => void, delay?:number, ...args:unknown[]) =>
        timer(fn,delay === 15000 ? 1 : delay,...args)) as typeof setTimeout)
      let statusChecks = 0
      const fetcher = vi.fn(async (url:unknown, options?:RequestInit) => {
        const path = String(url); calls.push(path)
        if (path.includes('/123?')) return response({id:'123'})
        if (path.endsWith('/123/video_reels')) {
          const body = options?.body as URLSearchParams
          if (body.get('upload_phase') === 'start') return response({video_id:'789'})
          expect(Object.fromEntries(body)).toMatchObject({upload_phase:'finish',video_id:'789',
            video_state:'PUBLISHED',is_ai_generated:'true',description:'正文'})
          return response({success:true})
        }
        if (path === 'https://rupload.facebook.com/video-upload/v27.0/789') {
          expect(new Headers(options?.headers).get('Authorization')).toBe('OAuth fixture-token')
          expect((options?.body as Blob).size).toBeGreaterThan(0)
          return response({success:true})
        }
        if (path.includes('/789?fields=id,from,status')) return response({id:'789',from:{id:'123'},
          status:{video_status:++statusChecks === 1 ? 'processing' : 'ready',
            publishing_phase:{status:statusChecks === 1 ? 'in_progress' : 'complete',publish_status:'published'}}})
        if (path.includes('/789?fields=permalink_url')) return response({permalink_url:'/reel/789/'})
        if (path.includes('/123/published_posts?')) return response({data:[]})
        throw Error('unexpected URL')
      }) as unknown as typeof fetch
      const result = await publishMetaVideo({credential:{...credential,platform:'facebook',externalId:'123'},
        file,caption:'正文',aiGenerated:true},fetcher)
      expect(result).toMatchObject({state:'published',externalJob:'789',url:'https://www.facebook.com/reel/789/'})
      expect(calls.filter(p => p.endsWith('/video_reels'))).toHaveLength(2)
      expect(statusChecks).toBe(2)
    } finally { await rm(dir,{recursive:true,force:true}) }
  },20000)
  it('requires a visible published video attachment on the selected Facebook Page',async () => {
    vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
    const fb = {...credential,platform:'facebook' as const,externalId:'123'}
    const {verifyMetaPublication} = await import('../../src/platform/social/meta-client')
    let hidden = false, owner = '123', attachment = '789'
    const fetcher = vi.fn(async (url:unknown) => {
      const path = String(url)
      if (path.includes('/123?')) return response({id:'123'})
      if (path.includes('/123/published_posts?')) return response({data:[{from:{id:owner},is_published:true,is_hidden:hidden,
        attachments:{data:[{type:'video',target:{id:attachment}}]},permalink_url:'https://www.facebook.com/123/videos/789'}]})
      throw Error('unexpected URL')
    }) as unknown as typeof fetch
    expect(await verifyMetaPublication(fb,'789',fetcher)).toMatchObject({state:'published'})
    hidden = true
    expect(await verifyMetaPublication(fb,'789',fetcher)).toMatchObject({state:'unknown'})
    hidden = false; owner = '999'
    expect(await verifyMetaPublication(fb,'789',fetcher)).toMatchObject({state:'unknown'})
    owner = '123'; attachment = '999'
    expect(await verifyMetaPublication(fb,'789',fetcher)).toMatchObject({state:'unknown'})
  })
  it('reconciles a Facebook reel only after publishing completes for the selected Page',async () => {
    vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
    const {verifyMetaPublication} = await import('../../src/platform/social/meta-client')
    const fb = {...credential,platform:'facebook' as const,externalId:'123'}
    let owner = '123', publishStatus = 'published', phase = 'complete'
    const fetcher = vi.fn(async (url:unknown) => {
      const path = String(url)
      if (path.includes('/123?')) return response({id:'123'})
      if (path.includes('/789?fields=id,from,status')) return response({id:'789',from:{id:owner},
        status:{video_status:'ready',publishing_phase:{status:phase,publish_status:publishStatus}}})
      if (path.includes('/789?fields=permalink_url')) return response({permalink_url:'/reel/789/'})
      if (path.includes('/123/published_posts?')) return response({data:[]})
      throw Error('unexpected URL')
    }) as unknown as typeof fetch
    expect(await verifyMetaPublication(fb,'789',fetcher)).toEqual({state:'published',url:'https://www.facebook.com/reel/789/',externalJob:'789'})
    owner = '999'
    expect(await verifyMetaPublication(fb,'789',fetcher)).toMatchObject({state:'unknown'})
    owner = '123'; publishStatus = 'draft'
    expect(await verifyMetaPublication(fb,'789',fetcher)).toMatchObject({state:'unknown'})
    publishStatus = 'published'; phase = 'in_progress'
    expect(await verifyMetaPublication(fb,'789',fetcher)).toMatchObject({state:'unknown'})
  })
  it('creates and publishes a reel only after the container is ready',async () => {
    vi.stubEnv('SOCIAL_META_ALLOW_PUBLISH','true'); vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
    const calls:string[] = []
    const fetcher = vi.fn(async (url:unknown,options?:RequestInit) => {
      const path = String(url); calls.push(path)
      if (path.includes('/123?')) return response({id:'123',instagram_business_account:{id:'456'}})
      if (path.endsWith('/456/media')) {
        expect((options?.body as URLSearchParams).get('is_ai_generated')).toBe('true')
        expect((options?.body as URLSearchParams).get('thumb_offset')).toBe('0')
        return response({id:'789'})
      }
      if (path.includes('/789?')) return response({status_code:'FINISHED'})
      if (path.endsWith('/456/media_publish')) return response({id:'888'})
      if (path.includes('/456/media?')) return response({data:[{id:'888',media_type:'VIDEO',permalink:'https://www.instagram.com/reel/test/'}]})
      throw new Error('unexpected URL')
    }) as unknown as typeof fetch
    const result = await publishMetaVideo({credential,file:'/unused',caption:'test',aiGenerated:true,publicVideoUrl:'https://media.example.test/video'},fetcher)
    expect(result).toMatchObject({state:'published',url:'https://www.instagram.com/reel/test/',externalJob:'888'})
    expect(calls).toHaveLength(6)
  })
  it('confirms a reel only when it appears on the selected account, including later pages',async () => {
    vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
    const fetcher = vi.fn(async (url:unknown) => {
      const path = String(url)
      if (path.includes('/123?')) return response({id:'123',instagram_business_account:{id:'456'}})
      if (path.includes('/456/media?') && !path.includes('after='))
        return response({data:[{id:'111',media_type:'VIDEO'}],paging:{next:'https://untrusted.test/',cursors:{after:'cursor'}}})
      if (path.includes('/456/media?') && path.includes('after=cursor'))
        return response({data:[{id:'888',media_type:'VIDEO',permalink:'https://www.instagram.com/reel/test/'}]})
      throw Error('unexpected URL')
    }) as unknown as typeof fetch
    const { verifyMetaPublication } = await import('../../src/platform/social/meta-client')
    expect(await verifyMetaPublication(credential,'888',fetcher)).toMatchObject({state:'published'})
    expect(await verifyMetaPublication(credential,'999',fetcher)).toMatchObject({state:'unknown'})
  })
  it('does not publish an unfinished container',async () => {
    vi.stubEnv('SOCIAL_META_ALLOW_PUBLISH','true'); vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
    const calls:string[] = []
    const fetcher = vi.fn(async (url:unknown) => {
      const path = String(url); calls.push(path)
      if (path.includes('/123?')) return response({id:'123',instagram_business_account:{id:'456'}})
      if (path.endsWith('/456/media')) return response({id:'789'})
      if (path.includes('/789?')) return response({status_code:'ERROR'})
      throw new Error('unexpected URL')
    }) as unknown as typeof fetch
    const result = await publishMetaVideo({credential,file:'/unused',caption:'test',publicVideoUrl:'https://media.example.test/video'},fetcher)
    expect(result).toMatchObject({state:'failed',definitelyNotSubmitted:true,retryable:false})
    expect(calls).toHaveLength(3)
  })
  it('waits for Instagram processing without creating or publishing a second container',async () => {
    vi.useFakeTimers()
    vi.stubEnv('SOCIAL_META_ALLOW_PUBLISH','true'); vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
    let checks = 0, creates = 0, publishes = 0
    const fetcher = vi.fn(async (url:unknown) => {
      const path = String(url)
      if (path.includes('/123?')) return response({id:'123',instagram_business_account:{id:'456'}})
      if (path.endsWith('/456/media')) { creates++; return response({id:'789'}) }
      if (path.includes('/789?')) return response({status_code:++checks === 1 ? 'IN_PROGRESS' : 'FINISHED'})
      if (path.endsWith('/456/media_publish')) { publishes++; return response({id:'888'}) }
      if (path.includes('/456/media?')) return response({data:[{id:'888',media_type:'VIDEO',permalink:'https://www.instagram.com/reel/test/'}]})
      throw Error('unexpected URL')
    }) as unknown as typeof fetch
    const result = publishMetaVideo({credential,file:'/unused',caption:'test',publicVideoUrl:'https://media.example.test/video'},fetcher)
    await vi.advanceTimersByTimeAsync(60000)
    expect(await result).toMatchObject({state:'published'})
    expect([creates,checks,publishes]).toEqual([1,2,1])
  })
})
