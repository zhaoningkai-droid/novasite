import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({query:vi.fn(),find:vi.fn(),verify:vi.fn(),probe:vi.fn(),issue:vi.fn()}))
vi.mock('../../src/platform/workspace-settings-api',() => ({workspaceSettingsScope:async () => ({
  company:{id:7},user:{id:9,roles:['editor']},payload:{db:{pool:mocks},find:mocks.find},
})}))
vi.mock('../../src/platform/social/asset-version',async importOriginal => ({
  ...await importOriginal<typeof import('../../src/platform/social/asset-version')>(),verifyAssetVersion:mocks.verify,
}))
vi.mock('../../src/platform/social/video-preflight',async importOriginal => {
  const actual = await importOriginal<typeof import('../../src/platform/social/video-preflight')>()
  return {...actual,probeSocialVideo:mocks.probe,
    socialVideoIssue:(...args:Parameters<typeof actual.socialVideoIssue>) => {
      mocks.issue(...args)
      return actual.socialVideoIssue(...args)
    }}
})

const account = '00000000-0000-4000-8000-000000000001'
const asset = '00000000-0000-4000-8000-000000000002'
async function check(body:Record<string,unknown>) {
  const {handleSocialRequest} = await import('../../src/platform/social/api')
  return handleSocialRequest(new Request('http://localhost/api/social',{
    method:'POST',headers:{'content-type':'application/json',origin:'http://localhost'},
    body:JSON.stringify({action:'check-domestic-video',accountIds:[account],assetId:asset,caption:'短',...body}),
  }),'sample')
}
beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SERVER_URL','http://localhost')
  vi.resetAllMocks()
  mocks.query.mockImplementation(async (sql:string) => {
    if (sql.includes('to_regclass')) return {rows:[{table_name:'platform_social.plans'}]}
    if (sql.includes('SELECT id,platform')) return {rowCount:1,rows:[{id:account,platform:'wechat'}]}
    if (sql.includes('FROM platform_social.assets')) return {rowCount:1,rows:[{media_id:42,file_bytes:100,file_sha256:'hash'}]}
    throw new Error('Unexpected query')
  })
  mocks.find.mockResolvedValue({docs:[{filename:'video.mp4',mimeType:'video/mp4'}]})
  mocks.verify.mockResolvedValue({file:'/private/video.mp4'})
  mocks.probe.mockResolvedValue({format:{duration:'12',size:'100'},streams:[
    {codec_type:'video',width:1080,height:1920},
  ]})
})
afterEach(() => vi.unstubAllEnvs())
describe('国内发布前只读预检接口',() => {
  it('跨平台预检保留逐平台问题且不创建计划',async () => {
    vi.stubEnv('SOCIAL_META_PUBLIC_MEDIA_ENABLED','false')
    const second='00000000-0000-4000-8000-000000000004'
    mocks.query.mockImplementation(async (sql:string,params:unknown[]) => {
      if (sql.includes('to_regclass')) return {rows:[{table_name:'platform_social.plans'}]}
      if (sql.includes('SELECT id,platform')) {
        expect(params).toEqual([7,[account,second]])
        return {rowCount:2,rows:[{id:account,platform:'youtube'},{id:second,platform:'instagram'}]}
      }
      if (sql.includes('FROM platform_social.assets')) return {rows:[{media_id:42,file_bytes:100,file_sha256:'hash'}]}
      throw new Error('Unexpected query')
    })
    const response=await check({action:'check-platform-video',accountIds:[account,second]})
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({items:[
      {id:account,platform:'youtube',issue:null},{id:second,platform:'instagram',issue:expect.stringContaining('视频传输尚未配置')},
    ]})
    expect(mocks.query.mock.calls.every(([sql])=>sql.trim().startsWith('SELECT'))).toBe(true)
  })
  it('成片和已登记素材只返回 AI 标记，不返回云剪内部记录',async () => {
    const {handleSocialRequest} = await import('../../src/platform/social/api')
    mocks.query.mockImplementation(async (sql:string) => sql.includes('to_regclass')
      ? {rows:[{table_name:'platform_social.plans'}]}
      : {rows:[{id:'clip',media_id:42,manifest:{shots:[{aiImage:{fileName:'scene.png'}}],privateNote:'private'}}]})
    mocks.find.mockResolvedValue({docs:[{id:42,filename:'video.mp4',url:'/api/media/file/video.mp4'}]})
    for (const section of ['clips','assets']) {
      const response = await handleSocialRequest(new Request('http://localhost/api/social?section='+section),'sample')
      expect(response.status).toBe(200)
      const {items} = await response.json()
      expect(items[0].ai_generated).toBe(true)
      expect(items[0]).not.toHaveProperty('manifest')
      expect(JSON.stringify(items)).not.toContain('privateNote')
    }
  })
  it('已登记的云剪素材即使未勾选也按 AI 画面预检',async () => {
    const project = '00000000-0000-4000-8000-000000000003'
    mocks.query.mockImplementation(async (sql:string,params:unknown[]) => {
      if (sql.includes('to_regclass')) return {rows:[{table_name:'platform_social.plans'}]}
      if (sql.includes('SELECT id,platform')) return {rowCount:1,rows:[{id:account,platform:'wechat'}]}
      if (sql.includes('FROM platform_social.assets')) return {rows:[{media_id:42,file_bytes:100,file_sha256:'hash',video_project_id:project}]}
      if (sql.includes('SELECT manifest FROM platform_video.projects')) {
        expect(params).toEqual([7,project])
        return {rows:[{manifest:{shots:[{aiImage:{fileName:'scene.png'}}]}}]}
      }
      throw new Error('Unexpected query')
    })
    expect((await check({aiGenerated:false})).status).toBe(200)
    expect(mocks.issue).toHaveBeenCalledWith(expect.anything(),'wechat','短',true)
  })
  it('按公司验证素材并返回平台问题，不创建计划',async () => {
    const response = await check({})
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({items:[{id:account,platform:'wechat',issue:expect.stringMatching(/视频号/)}]})
    expect(mocks.find).toHaveBeenCalledWith(expect.objectContaining({overrideAccess:false,
      where:{and:[{id:{equals:42}},{tenant:{equals:7}}]}}))
    expect(mocks.verify).toHaveBeenCalledWith('video.mp4',expect.objectContaining({file_sha256:'hash'}))
    expect(mocks.query.mock.calls.every(([sql]) => sql.trim().startsWith('SELECT'))).toBe(true)
  })
  it('拒绝不属于当前公司的账号并停止读取视频',async () => {
    mocks.query.mockImplementation(async (sql:string) => sql.includes('to_regclass')
      ? {rows:[{table_name:'platform_social.plans'}]} : {rowCount:0,rows:[]})
    expect((await check({})).status).toBe(409)
    expect(mocks.find).not.toHaveBeenCalled()
    expect(mocks.probe).not.toHaveBeenCalled()
  })
})
