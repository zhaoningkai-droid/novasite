import {describe,expect,it,vi} from 'vitest'
import {connectSauAccount} from '../../src/platform/social/sau-connect'
import type {runSauBridge} from '../../src/platform/social/sau-bridge'

function fixture(previous?:{id:string;external_id:string;credential_ref:string}, changed=previous) {
  const query=vi.fn(async () => ({rows:previous ? [previous] : []}))
  const transaction=vi.fn(async (sql:string) => {
    if(sql.startsWith('SELECT pg_try')) return {rows:[{acquired:true}]}
    if(sql.startsWith('SELECT id')) return {rows:changed ? [changed] : []}
    return {rows:[]}
  })
  const release=vi.fn()
  const connect=vi.fn(async () => ({query:transaction,release}))
  return {pool:{query,connect},transaction,release}
}

describe('国内扫码绑定事务',()=>{
  it.each(['douyin','wechat','kuaishou','xiaohongshu'] as const)('%s 扫码期间不占用事务',async platform=>{
    const {pool,transaction,release}=fixture()
    const bridge=vi.fn(async request=>{
      expect(pool.connect).not.toHaveBeenCalled()
      return request.action==='login' ? {state:'connected'} :
        {state:'connected',externalId:'verified-id',nickname:'已核实账号'}
    }) as unknown as typeof runSauBridge
    const result=await connectSauAccount(pool as never,7,platform,'待核实',bridge)
    expect(result.identityPending).toBe(false)
    expect(transaction.mock.calls.map(([sql])=>sql)).toContain('COMMIT')
    expect(release).toHaveBeenCalledOnce()
  })
  it('扫码期间绑定变化时回滚且不覆盖新绑定',async()=>{
    const previous={id:'account',external_id:'pending:account',credential_ref:'old'}
    const {pool,transaction}=fixture(previous,{...previous,credential_ref:'new'})
    const bridge=vi.fn(async request=>request.action==='login' ? {state:'connected'} :
      {state:'connected',externalId:'verified-id',nickname:'账号'}) as unknown as typeof runSauBridge
    await expect(connectSauAccount(pool as never,7,'douyin','待核实',bridge)).rejects.toThrow('绑定已变更')
    expect(transaction.mock.calls.map(([sql])=>sql)).toContain('ROLLBACK')
    expect(transaction.mock.calls.some(([sql])=>sql.startsWith('UPDATE'))).toBe(false)
  })
  it('登录成功但身份未知时保留待核实状态',async()=>{
    const {pool,transaction}=fixture()
    const bridge=vi.fn(async request=>request.action==='login' ? {state:'connected'} :
      {state:'unknown'}) as unknown as typeof runSauBridge
    const result=await connectSauAccount(pool as never,7,'wechat','待核实',bridge)
    expect(result.identityPending).toBe(true)
    expect(transaction.mock.calls.some(([sql])=>sql.startsWith('INSERT'))).toBe(true)
  })
  it('扫码取消时不开始事务',async()=>{
    const {pool}=fixture()
    const bridge=vi.fn(async()=>({state:'expired'})) as unknown as typeof runSauBridge
    await expect(connectSauAccount(pool as never,7,'douyin','待核实',bridge)).rejects.toThrow('授权未完成')
    expect(pool.connect).not.toHaveBeenCalled()
  })
})
