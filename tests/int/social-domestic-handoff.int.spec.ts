import { describe, expect, it, vi } from 'vitest'
import { domesticHandoffFinishRequested, finishDomesticHandoff } from '../../src/platform/social/domestic-handoff'

describe('国内辅助窗口结束',() => {
  it('按公司和目标记录结束请求，绑定当前执行租约',async () => {
    const pool = {query:vi.fn(async () => ({rowCount:1}))}
    await finishDomesticHandoff(pool as never,7,'target',3)
    const [sql,args] = pool.query.mock.calls[0] as unknown as [string,unknown[]]
    expect(sql).toContain("t.tenant_id=$1")
    expect(sql).toContain("t.state='running'")
    expect(sql).toContain('t.lease_until>clock_timestamp()')
    expect(sql).toContain("a.platform IN ('kuaishou','xiaohongshu')")
    expect(sql).toContain("'等待本人修正平台标题或文案','等待核实账号身份'")
    expect(sql).toContain('domestic_handoff_finish:')
    expect(args).toEqual([7,'target',3])
    expect(await domesticHandoffFinishRequested(pool as never,7,'target','lease')).toBe(true)
    expect((pool.query.mock.calls[1] as unknown as [string,unknown[]])[1]).toEqual([7,'target','lease'])
  })
  it('窗口未就绪或租约失效时拒绝',async () => {
    const pool = {query:vi.fn(async () => ({rowCount:0}))}
    await expect(finishDomesticHandoff(pool as never,7,'target',3)).rejects.toThrow('尚未准备好')
    expect(await domesticHandoffFinishRequested(pool as never,7,'target','lease')).toBe(false)
  })
})
