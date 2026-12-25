import { describe, expect, it, vi } from 'vitest'
import { inspectDomesticResult } from '../../src/platform/social/domestic-reconcile'

const row = {caption:'测试文案',external_id:'douyin-1',credential_ref:'00000000-0000-4000-8000-000000000001',
  account_snapshot:'account_snapshot:douyin:douyin-1',submitted_at:new Date('2026-12-18T01:00:00Z')}
describe('抖音作品只读核实',() => {
  it('只返回候选提示，不写入成功状态',async () => {
    const pool = {query:vi.fn(async () => ({rows:[row]})),connect:vi.fn()}
    const bridge = vi.fn(async () => ({state:'matched'}))
    expect(await inspectDomesticResult(pool as never,7,'target','douyin',bridge)).toContain('候选作品')
    expect(pool.query).toHaveBeenCalledTimes(1)
    expect(pool.query.mock.calls[0]).toBeDefined()
    expect(pool.connect).not.toHaveBeenCalled()
    expect(bridge).toHaveBeenCalledWith({tenantId:7,accountId:row.credential_ref,platform:'douyin',
      action:'inspect-result',expectedExternalId:'douyin-1',caption:'测试文案',submittedAt:'2026-12-18T01:00:00.000Z'})
  })
  it('身份快照变化时拒绝访问平台',async () => {
    const pool = {query:vi.fn(async () => ({rows:[{...row,account_snapshot:'account_snapshot:douyin:other'}]}))}
    const bridge = vi.fn()
    await expect(inspectDomesticResult(pool as never,7,'target','douyin',bridge)).rejects.toThrow('原账号')
    expect(bridge).not.toHaveBeenCalled()
  })
})
