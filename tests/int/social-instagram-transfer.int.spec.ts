import {randomBytes,randomUUID,createHash} from 'node:crypto'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach,expect,it,vi} from 'vitest'

const db=vi.hoisted(()=>({query:vi.fn(),find:vi.fn()}))
vi.mock('payload',()=>({getPayload:async()=>({db:{pool:{query:db.query}},find:db.find})}))
vi.mock('@payload-config',()=>({default:{}}))
import {GET,HEAD} from '../../src/app/api/social/media/[token]/route'
import {metaMediaURL} from '../../src/platform/social/publisher'
import {publishMetaVideo} from '../../src/platform/social/meta-client'
import {probeMetaMediaURL} from '../../src/platform/social/meta-media-config'

afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks()})
it('模拟 Instagram 读取真实签名地址和已锁定视频，拒绝跨公司与文件变更',async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'instagram-transfer-test-'))
  const target=randomUUID(),asset=randomUUID(),content=Buffer.from('approved video bytes')
  const file=path.join(dir,'video.mp4')
  try {
    vi.stubEnv('SOCIAL_META_PUBLIC_MEDIA_ENABLED','true')
    vi.stubEnv('SOCIAL_META_ALLOW_PUBLISH','false')
    vi.stubEnv('SOCIAL_META_MEDIA_ORIGIN','https://media.example.test')
    vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
    vi.stubEnv('SOCIAL_META_VAULT_DIRECTORY',path.join(dir,'vault'))
    vi.stubEnv('SOCIAL_META_VAULT_KEY',randomBytes(32).toString('base64'))
    vi.stubEnv('MEDIA_ACCESS_CONTROL_ENABLED','true')
    vi.stubEnv('MEDIA_PRIVATE_DIRECTORY',dir)
    vi.stubEnv('S3_ENABLED','false')
    await writeFile(file,content)
    const hash=createHash('sha256').update(content).digest('hex')
    db.query.mockImplementation(async (_sql:string,args:unknown[])=>({rows:
      args[0]===1 && args[1]===target && args[2]===asset
        ? [{media_id:42,file_sha256:hash,file_bytes:content.length}] : []}))
    db.find.mockResolvedValue({docs:[{filename:'video.mp4',mimeType:'video/mp4'}]})
    const read=async(url:string,method:'GET'|'HEAD',range?:string)=>{
      const token=new URL(url).pathname.split('/').at(-1)!
      const request=new Request(url,{method,headers:range?{range}:{}})
      for (let attempt=0;attempt<20;attempt++) {
        const response=await (method==='HEAD'?HEAD:GET)(request,{params:Promise.resolve({token})})
        if (response.status!==503) return response
        await new Promise(resolve=>setTimeout(resolve,10))
      }
      throw Error('Temporary video transfers did not finish')
    }
    const url=metaMediaURL(1,target,asset)
    const endpoint:typeof fetch=async (input,options) => {
      const method=options?.method === 'HEAD' ? 'HEAD' : 'GET'
      return read(String(input),method,new Headers(options?.headers).get('range') || undefined)
    }
    expect(await probeMetaMediaURL(url,content.length,endpoint)).toBe(true)
    expect((await read(metaMediaURL(2,target,asset),'GET')).status).toBe(404)
    expect((await read(url+'x','GET')).status).toBe(404)
    let creation=0,publication=0
    const graph:typeof fetch=async (input,options)=>{
      const u=new URL(String(input))
      if (u.pathname==='/v27.0/123') return Response.json({id:'123',instagram_business_account:{id:'456'}})
      if (u.pathname==='/v27.0/456/media' && options?.method==='POST') {
        creation++
        const mediaURL=new URLSearchParams(options.body as URLSearchParams).get('video_url')!
        expect(mediaURL).toBe(url)
        expect((await read(mediaURL,'HEAD')).headers.get('Content-Length')).toBe(String(content.length))
        const part=await read(mediaURL,'GET','bytes=0-7')
        expect(part.status).toBe(206)
        expect(await part.text()).toBe('approved')
        const full=await read(mediaURL,'GET')
        expect(Buffer.from(await full.arrayBuffer())).toEqual(content)
        return Response.json({id:'789'})
      }
      if (u.pathname==='/v27.0/789') return Response.json({status_code:'FINISHED'})
      if (u.pathname==='/v27.0/456/media_publish') {publication++;return Response.json({id:'987'})}
      if (u.pathname==='/v27.0/456/media') return Response.json({data:[
        {id:'987',media_type:'VIDEO',permalink:'https://www.instagram.com/reel/fixture/'}]})
      throw Error('Unexpected simulated request')
    }
    const result=await publishMetaVideo({credential:{tenantId:1,platform:'instagram',externalId:'456',
      pageId:'123',nickname:'fixture',token:'fixture'},file,caption:'测试',publicVideoUrl:url},graph)
    // Sending is disabled by default. Explicitly enable only this mocked transport.
    expect(result.state).toBe('failed')
    vi.stubEnv('SOCIAL_META_ALLOW_PUBLISH','true')
    const published=await publishMetaVideo({credential:{tenantId:1,platform:'instagram',externalId:'456',
      pageId:'123',nickname:'fixture',token:'fixture'},file,caption:'测试',publicVideoUrl:url},graph)
    expect(published).toEqual({state:'published',url:'https://www.instagram.com/reel/fixture/',externalJob:'987'})
    expect([creation,publication]).toEqual([1,1])
    await writeFile(file,Buffer.alloc(content.length,0))
    expect(await probeMetaMediaURL(url,content.length,endpoint)).toBe(false)
    expect((await read(url,'GET')).status).toBe(404)
    expect((await read(url,'HEAD')).status).toBe(404)
  } finally {await rm(dir,{recursive:true,force:true})}
})
