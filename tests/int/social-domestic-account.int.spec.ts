import { describe, expect, it, vi } from 'vitest'
import { manageDomesticAccount } from '../../src/platform/social/domestic-account'
import type { runSauBridge } from '../../src/platform/social/sau-bridge'

const ref = '00000000-0000-4000-8000-000000000001'
describe('国内平台账号保护',() => {
  it.each(['kuaishou','xiaohongshu'] as const)('%s 待核实身份需先展示候选，确认时重新核对',async platform => {
    const query = vi.fn(async (sql:string) => sql.includes('SELECT external_id')
      ? {rows:[{external_id:'pending:one',credential_ref:ref}]} : {rowCount:1})
    const pool = {query}
    const bridge = vi.fn(async () => ({state:'connected',externalId:'original123',nickname:'测试账号'})) as unknown as typeof runSauBridge
    const candidate = await manageDomesticAccount(pool as never,7,ref,platform,'check',bridge)
    expect(candidate).toMatchObject({identityPending:true,candidate:{externalId:'original123',nickname:'测试账号'}})
    expect(query).toHaveBeenCalledTimes(1)
    await expect(manageDomesticAccount(pool as never,7,ref,platform,'confirm',bridge,'different')).rejects.toThrow('账号已变更')
    expect(query).toHaveBeenCalledTimes(2)
    await expect(manageDomesticAccount(pool as never,7,ref,platform,'confirm',bridge,'original123'))
      .resolves.toMatchObject({ok:true,identityPending:false})
    expect(query.mock.calls.some(([sql])=>sql.includes('UPDATE platform_social.accounts'))).toBe(true)
  })
  it.each(['kuaishou','xiaohongshu'] as const)('%s 重新扫码身份不一致时保留原绑定',async platform => {
    const pool = {query:vi.fn(async () => ({rows:[{external_id:'original',credential_ref:ref}]}))}
    const bridge = vi.fn(async request => request.action === 'login' ? {state:'connected'} :
      {state:'connected',externalId:'other',nickname:'其他账号'}) as unknown as typeof runSauBridge
    await expect(manageDomesticAccount(pool as never,7,ref,platform,'renew',bridge)).rejects.toThrow('原绑定已保留')
    expect(pool.query).toHaveBeenCalledTimes(1)
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining('tenant_id=$1'),[7,ref,platform])
    expect(bridge).toHaveBeenCalledTimes(2)
  })
  it('身份未核实时不把登录当成绑定成功',async () => {
    const pool = {query:vi.fn(async () => ({rows:[{external_id:'pending:one',credential_ref:ref}]}))}
    const bridge = vi.fn(async () => ({state:'unknown'})) as unknown as typeof runSauBridge
    await expect(manageDomesticAccount(pool as never,7,ref,'kuaishou','check',bridge)).rejects.toThrow('无法核实')
    expect(pool.query).toHaveBeenCalledTimes(1)
  })
})
