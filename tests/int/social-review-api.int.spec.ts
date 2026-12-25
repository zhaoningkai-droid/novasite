import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({query:vi.fn(),find:vi.fn(),verify:vi.fn(),role:'site-admin'}))
vi.mock('../../src/platform/workspace-settings-api',() => ({workspaceSettingsScope:async () => ({
  company:{id:7},user:{id:9,roles:[mocks.role]},payload:{db:{pool:mocks},find:mocks.find},
})}))
vi.mock('../../src/platform/social/asset-version',async importOriginal => ({
  ...await importOriginal<typeof import('../../src/platform/social/asset-version')>(),verifyAssetVersion:mocks.verify,
}))
const id = '00000000-0000-4000-8000-000000000001'
async function review() {
  const {handleSocialRequest} = await import('../../src/platform/social/api')
  return handleSocialRequest(new Request('http://localhost/api/social?section=review&target='+id),'sample')
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.role = 'site-admin'
  mocks.query.mockImplementation(async (sql:string) => sql.includes('to_regclass')
    ? {rows:[{table_name:'platform_social.plans'}]}
    : {rows:[{caption:'江南园林',media_id:42,submitted_at:'2026-12-18T03:00:00Z'}]})
  mocks.find.mockResolvedValue({docs:[{filename:'test.mp4',url:'/api/media/file/test.mp4'}]})
  mocks.verify.mockResolvedValue({file:'/private/test.mp4'})
})
describe('人工核实原发布内容',() => {
  it('只读取当前公司待核实记录和有权限的视频',async () => {
    const response = await review()
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({caption:'江南园林',url:'/api/media/file/test.mp4'})
    expect(mocks.query.mock.calls[1][1]).toEqual([7,id])
    expect(mocks.query.mock.calls[1][0]).toContain("t.state='unknown'")
    expect(mocks.find).toHaveBeenCalledWith(expect.objectContaining({overrideAccess:false,
      where:{and:[{id:{equals:42}},{tenant:{equals:7}}]}}))
  })
  it('只读人员和其他公司的记录无法读取核实详情',async () => {
    mocks.role = 'viewer'
    expect((await review()).status).toBe(403)
    mocks.role = 'site-admin'
    mocks.query.mockImplementation(async (sql:string) => sql.includes('to_regclass')
      ? {rows:[{table_name:'platform_social.plans'}]} : {rows:[]})
    expect((await review()).status).toBe(404)
    expect(mocks.find).not.toHaveBeenCalled()
  })
  it('视频版本变更时保留文案并隐藏预览',async () => {
    mocks.verify.mockRejectedValue(new Error('changed'))
    const response = await review()
    expect(await response.json()).toMatchObject({caption:'江南园林',url:null})
  })
})
