import { afterEach, describe, expect, it, vi } from 'vitest'

const scope = vi.hoisted(() => ({query:vi.fn(),connect:vi.fn()}))
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks() })
vi.mock('../../src/platform/workspace-settings-api',() => ({workspaceSettingsScope:async () => ({
  company:{id:7},user:{id:9,roles:['editor']},payload:{db:{pool:scope}},
})}))

describe('通用补发入口保护',() => {
  it('拒绝未经过平台确认的补发，不读取或重置目标',async () => {
    vi.stubEnv('NEXT_PUBLIC_SERVER_URL','http://localhost')
    scope.query.mockResolvedValue({rows:[{table_name:'platform_social.plans'}]})
    const { handleSocialRequest } = await import('../../src/platform/social/api')
    const response = await handleSocialRequest(new Request('http://localhost/api/social',{
      method:'POST',headers:{'content-type':'application/json',origin:'http://localhost'},
      body:JSON.stringify({action:'retry',id:'00000000-0000-4000-8000-000000000001'}),
    }),'sample')
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({message:expect.stringContaining('单条补发确认')})
    expect(scope.query).toHaveBeenCalledTimes(1)
    expect(scope.connect).not.toHaveBeenCalled()
  })
})
