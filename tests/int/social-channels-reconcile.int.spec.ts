import { describe, expect, it, vi } from 'vitest'
import { inspectChannelsResult } from '../../src/platform/social/domestic-reconcile'

const row = {caption:'测试文案',external_id:'channel-1',credential_ref:'00000000-0000-4000-8000-000000000001',
  account_snapshot:'account_snapshot:wechat:channel-1',submitted_at:new Date('2026-12-18T01:00:00Z')}
function setup(overrides = {}) {
  const pool = {query:vi.fn(async () => ({rows:[{...row,...overrides}]})),connect:vi.fn()}
  const bridge = vi.fn(async () => ({state:'public'}))
  return {pool,bridge}
}
describe('视频号结果只读核实',() => {
  it('按公司和原账号读取证据，不修改发布结果',async () => {
    const {pool,bridge} = setup()
    expect(await inspectChannelsResult(pool as never,7,'target',bridge)).toContain('人工确认')
    expect(pool.query).toHaveBeenCalledTimes(1)
    expect(pool.query.mock.calls[0]).toBeDefined()
    expect(String(pool.query.mock.calls[0])).not.toMatch(/UPDATE|INSERT|DELETE/i)
    expect(pool.connect).not.toHaveBeenCalled()
    expect(bridge).toHaveBeenCalledWith({tenantId:7,accountId:row.credential_ref,platform:'wechat',
      action:'inspect-result',expectedExternalId:'channel-1',caption:'测试文案',submittedAt:'2026-12-18T01:00:00.000Z'})
  })
  it.each([{account_snapshot:'account_snapshot:wechat:other'},{submitted_at:null},{credential_ref:null}])(
    '缺少可信身份或提交记录时不访问平台 %s',async overrides => {
      const {pool,bridge} = setup(overrides)
      await expect(inspectChannelsResult(pool as never,7,'target',bridge)).rejects.toThrow()
      expect(bridge).not.toHaveBeenCalled()
    })
  it('结果不明确时提示人工核实',async () => {
    const {pool,bridge} = setup()
    bridge.mockResolvedValue({state:'unknown'})
    expect(await inspectChannelsResult(pool as never,7,'target',bridge)).toContain('勿重复发布')
  })
})
