import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({query:vi.fn(), bridge:vi.fn(), role:'site-admin'}))
vi.mock('../../src/platform/workspace-settings-api',() => ({workspaceSettingsScope:async () => ({
  company:{id:7},user:{id:9,roles:[mocks.role]},payload:{db:{pool:mocks}},
})}))
vi.mock('../../src/platform/social/sau-bridge',() => ({runSauBridge:mocks.bridge}))

const id = '00000000-0000-4000-8000-000000000001'
const credential = '00000000-0000-4000-8000-000000000002'
async function inspect(platform:string) {
  const {handleSocialRequest} = await import('../../src/platform/social/api')
  return handleSocialRequest(new Request('http://localhost/api/social',{
    method:'POST',headers:{'content-type':'application/json',origin:'http://localhost'},
    body:JSON.stringify({action:'inspect-'+platform+'-result',id}),
  }),'sample')
}
beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SERVER_URL','http://localhost')
  vi.resetAllMocks()
  mocks.role='site-admin'
  mocks.query.mockImplementation(async (sql:string) => sql.includes('to_regclass')
    ? {rows:[{table_name:'platform_social.plans'}]} : {rows:[]})
})
afterEach(() => vi.unstubAllEnvs())
describe('国内作品查询接口',() => {
  it('记录计划筛选可翻页并找回链接指定的旧计划',async () => {
    const {handleSocialRequest}=await import('../../src/platform/social/api')
    const at='2026-12-18T13:23:45.123456Z'
    const rows=Array.from({length:501},(_,i)=>({id:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),cursor_at:at,name:'计划 '+i}))
    const selected='00000000-0000-4000-8000-999999999999'
    mocks.query.mockImplementation(async (sql:string,params?:unknown[]) => sql.includes('to_regclass')
      ? {rows:[{table_name:'platform_social.plans'}]} : sql.includes('AND p.id=$2')
      ? {rows:[{id:selected,name:'旧计划'}]} : {rows})
    const request=(suffix='')=>new Request('http://localhost/api/social?section=record-plans'+suffix)
    const body=await (await handleSocialRequest(request('&selected='+selected),'sample')).json()
    expect(body.items[0]).toEqual({id:selected,name:'旧计划'})
    expect(body.items).toHaveLength(501)
    expect(JSON.parse(Buffer.from(body.nextCursor,'base64url').toString())).toEqual([at,rows[499].id])
    expect((await handleSocialRequest(request('&cursor=invalid'),'sample')).status).toBe(422)
    expect((await handleSocialRequest(request('&selected=invalid'),'sample')).status).toBe(422)
    expect(mocks.query.mock.calls.some(([sql,params])=>sql.includes('AND p.id=$2') && params?.[0]===7 && params?.[1]===selected)).toBe(true)
  })
  it('记录分页保留筛选与精确游标，限制只读字段',async () => {
    const {handleSocialRequest}=await import('../../src/platform/social/api')
    const at='2026-12-18T13:23:45.123456Z'
    const rows=Array.from({length:501},(_,i)=>({id:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),
      cursor_at:at,updated_at:at,platform:'kuaishou',name:'记录 '+i}))
    mocks.role='viewer'
    mocks.query.mockImplementation(async (sql:string) => sql.includes('to_regclass')
      ? {rows:[{table_name:'platform_social.plans'}]} : {rows})
    const request=(cursor='')=>new Request('http://localhost/api/social?section=records&platform=kuaishou&state=unknown'+(cursor?'&cursor='+cursor:''))
    const body=await (await handleSocialRequest(request(),'sample')).json()
    expect(body.items).toHaveLength(500)
    expect(body.items[0]).not.toHaveProperty('cursor_at')
    expect(body.items[0]).not.toHaveProperty('updated_at')
    expect(JSON.parse(Buffer.from(body.nextCursor,'base64url').toString())).toEqual([at,rows[499].id])
    await handleSocialRequest(request(body.nextCursor),'sample')
    const call=mocks.query.mock.calls.find(([sql,params])=>sql.includes('page.updated_at') && params?.[7]===at)!
    expect(call[1]).toEqual([7,null,'kuaishou','unknown',null,null,false,at,rows[499].id])
    expect((await handleSocialRequest(request('invalid'),'sample')).status).toBe(422)
  })
  it('计划分页保留精确时间和编号并限制公司范围',async () => {
    const {handleSocialRequest}=await import('../../src/platform/social/api')
    const at='2026-12-18T13:23:45.123456Z'
    const rows=Array.from({length:201},(_,i)=>({id:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),cursor_at:at,name:'计划 '+i}))
    mocks.query.mockImplementation(async (sql:string) => sql.includes('to_regclass')
      ? {rows:[{table_name:'platform_social.plans'}]} : {rows})
    const response=await handleSocialRequest(new Request('http://localhost/api/social?section=plans'),'sample')
    const body=await response.json()
    expect(body.items).toHaveLength(200)
    expect(body.items[199]).not.toHaveProperty('cursor_at')
    expect(JSON.parse(Buffer.from(body.nextCursor,'base64url').toString())).toEqual([at,rows[199].id])
    await handleSocialRequest(new Request('http://localhost/api/social?section=plans&cursor='+body.nextCursor),'sample')
    const call=mocks.query.mock.calls.find(([sql,params])=>sql.includes('p.created_at,p.id') && params?.[1]===at)!
    expect(call[1]).toEqual([7,at,rows[199].id,201])
    expect((await handleSocialRequest(new Request('http://localhost/api/social?section=plans&cursor=invalid'),'sample')).status).toBe(422)
  })
  it('提交结果仅允许发布者查询本公司自己的请求',async () => {
    const {handleSocialRequest}=await import('../../src/platform/social/api')
    const request=()=>new Request('http://localhost/api/social?section=submission-status&key='+id)
    mocks.role='viewer'
    expect((await handleSocialRequest(request(),'sample')).status).toBe(403)
    mocks.role='editor'
    mocks.query.mockImplementation(async (sql:string) => sql.includes('to_regclass')
      ? {rows:[{table_name:'platform_social.plans'}]} : {rows:[{id:'plan',name:'原计划',state:'enabled'}]})
    const response=await handleSocialRequest(request(),'sample')
    expect(await response.json()).toEqual({plan:{id:'plan',name:'原计划',state:'enabled'}})
    const call=mocks.query.mock.calls.find(([sql])=>sql.includes('request_key=$2'))!
    expect(call[0]).toContain('tenant_id=$1 AND request_key=$2 AND actor_id=$3')
    expect(call[1]).toEqual([7,id,9])
  })
  it('账号页返回可读的服务阻碍，连接器缺失时不宣告发布就绪',async () => {
    vi.stubEnv('SOCIAL_SAU_ROOT','')
    vi.stubEnv('SOCIAL_SAU_STATE_ROOT','')
    vi.stubEnv('SOCIAL_WORKER_STATE_DIRECTORY','')
    const {handleSocialRequest}=await import('../../src/platform/social/api')
    const response=await handleSocialRequest(new Request('http://localhost/api/social?section=accounts'),'sample')
    expect(response.status).toBe(200)
    const body=await response.json()
    expect(body.domesticManualReady).toBe(false)
    expect(body.douyinManualReady).toBe(false)
    expect(body.channelsManualReady).toBe(false)
    expect(body.domesticServiceGuidance.join(' ')).toContain('连接器尚未就绪')
  })
  it.each(['douyin','channels','kuaishou','xiaohongshu'])('%s 拒绝编辑角色',async platform => {
    mocks.role='editor'
    expect((await inspect(platform)).status).toBe(403)
    expect(mocks.bridge).not.toHaveBeenCalled()
  })
  it.each(['douyin','channels','kuaishou','xiaohongshu'])('%s 无当前公司记录时不访问平台',async platform => {
    expect((await inspect(platform)).status).toBe(409)
    const [sql,params]=mocks.query.mock.calls[1]
    expect(sql).toContain('t.tenant_id=$1')
    expect(sql).toContain("t.state='unknown'")
    expect(params).toEqual([7,id,platform==='channels'?'wechat':platform])
    expect(mocks.bridge).not.toHaveBeenCalled()
  })
  it.each(['kuaishou','xiaohongshu'])('%s 仅查询候选且不写入状态',async platform => {
    mocks.query.mockImplementation(async (sql:string) => sql.includes('to_regclass')
      ? {rows:[{table_name:'platform_social.plans'}]} : {rows:[{
        caption:'测试文案',external_id:'creator-1',credential_ref:credential,
        account_snapshot:'account_snapshot:'+platform+':creator-1',submitted_at:'2026-12-18T01:00:00Z',
        finished_at:'2026-12-18T01:38:00Z',
      }]})
    mocks.bridge.mockResolvedValue({state:'matched'})
    const response=await inspect(platform)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({message:expect.stringContaining('人工确认')})
    expect(mocks.bridge).toHaveBeenCalledWith(expect.objectContaining({tenantId:7,platform,action:'inspect-result'}))
    expect(mocks.query.mock.calls.every(([sql])=>sql.trim().startsWith('SELECT'))).toBe(true)
  })
  it('身份暂不可读不报告为换号',async () => {
    mocks.query.mockImplementation(async (sql:string) => sql.includes('to_regclass')
      ? {rows:[{table_name:'platform_social.plans'}]} : {rows:[{
        caption:'测试文案',external_id:'creator-1',credential_ref:credential,
        account_snapshot:'account_snapshot:kuaishou:creator-1',submitted_at:'2026-12-18T01:00:00Z',
        finished_at:'2026-12-18T01:38:00Z',
      }]})
    mocks.bridge.mockResolvedValue({state:'identity-unverified'})
    const body=await (await inspect('kuaishou')).json()
    expect(body.message).toContain('暂时无法读取账号身份')
    expect(body.candidateUrl).toBeNull()
  })
  it.each([
    ['identity-unverified',undefined,'暂时无法读取账号身份'],
    ['identity-unverified','upload-unavailable','发布页面未加载'],
    ['identity-unverified','account-response-unavailable','未返回可核实的账号信息'],
    ['identity-unverified','account-response-unrecognized','账号信息格式无法识别'],
    ['identity-mismatch',undefined,'登录账号与原账号不一致'],
    ['unknown','title-not-found','未找到同名作品'],
    ['unknown','list-unavailable','作品列表未加载'],
    ['unknown','page-unavailable','作品页面读取失败'],
  ])('小红书核实提示 %s %s',async (state,reason,message) => {
    mocks.query.mockImplementation(async (sql:string) => sql.includes('to_regclass')
      ? {rows:[{table_name:'platform_social.plans'}]} : {rows:[{
        caption:'测试文案',external_id:'creator-1',credential_ref:credential,
        account_snapshot:'account_snapshot:xiaohongshu:creator-1',submitted_at:'2026-12-18T01:00:00Z',
        finished_at:'2026-12-18T01:38:00Z',
      }]})
    mocks.bridge.mockResolvedValue({state,reason})
    const body=await (await inspect('xiaohongshu')).json()
    expect(body.message).toContain(message)
    expect(body.candidateUrl).toBeNull()
    expect(mocks.query.mock.calls.every(([sql])=>sql.trim().startsWith('SELECT'))).toBe(true)
  })
  it.each([
    ['account-menu-unavailable','账号菜单无法读取'],['account-response-unavailable','未提供可核实的账号响应'],
    ['account-name-unverified','昵称与账号响应未能相互核实'],
  ])('快手身份核实提示具体步骤 %s',async (reason,message) => {
    mocks.query.mockImplementation(async (sql:string) => sql.includes('to_regclass')
      ? {rows:[{table_name:'platform_social.plans'}]} : {rows:[{
        caption:'测试文案',external_id:'creator-1',credential_ref:credential,
        account_snapshot:'account_snapshot:kuaishou:creator-1',submitted_at:'2026-12-18T01:00:00Z',
        finished_at:'2026-12-18T01:38:00Z',
      }]})
    mocks.bridge.mockResolvedValue({state:'identity-unverified',reason})
    const body=await (await inspect('kuaishou')).json()
    expect(body.message).toContain(message)
    expect(body.candidateUrl).toBeNull()
  })
  it.each([
    ['title-not-found','未找到同名作品'],['time-outside-window','时间不在本次操作范围'],
    ['multiple-matches','多条同名'],['card-fields-unrecognized','标题字段无法识别'],
    ['list-unavailable','列表未加载'],['page-unavailable','页面读取失败'],
    ['time-unrecognized','时间无法识别'],['untrusted-reason','未获得唯一可靠'],
  ])('快手核实显示可识别的原因 %s',async (reason,message) => {
    mocks.query.mockImplementation(async (sql:string) => sql.includes('to_regclass')
      ? {rows:[{table_name:'platform_social.plans'}]} : {rows:[{
        caption:'测试文案',external_id:'creator-1',credential_ref:credential,
        account_snapshot:'account_snapshot:kuaishou:creator-1',submitted_at:'2026-12-18T01:00:00Z',
        finished_at:'2026-12-18T01:38:00Z',
      }]})
    mocks.bridge.mockResolvedValue({state:'unknown',reason})
    const body=await (await inspect('kuaishou')).json()
    expect(body.message).toContain(message)
    expect(body.candidateUrl).toBeNull()
    expect(mocks.query.mock.calls.every(([sql])=>sql.trim().startsWith('SELECT'))).toBe(true)
  })
  it.each([
    ['kuaishou','https://www.kuaishou.com/short-video/abc123',true],
    ['xiaohongshu','https://www.xiaohongshu.com/explore/abc123',true],
    ['kuaishou','https://www.kuaishou.com.evil.example/short-video/abc123',false],
    ['xiaohongshu','javascript:alert(1)',false],
  ])('限制 %s 候选作品链接 %s',async (platform,url,valid) => {
    mocks.query.mockImplementation(async (sql:string) => sql.includes('to_regclass')
      ? {rows:[{table_name:'platform_social.plans'}]} : {rows:[{
        caption:'测试文案',external_id:'creator-1',credential_ref:credential,
        account_snapshot:'account_snapshot:'+platform+':creator-1',submitted_at:'2026-12-18T01:00:00Z',
        finished_at:'2026-12-18T01:38:00Z',
      }]})
    mocks.bridge.mockResolvedValue({state:'matched',candidateUrl:url})
    const body=await (await inspect(platform)).json()
    expect(body.candidateUrl).toBe(valid ? url : null)
    expect(body.message).toContain('人工确认')
    expect(mocks.query.mock.calls.every(([sql])=>sql.trim().startsWith('SELECT'))).toBe(true)
  })
})
