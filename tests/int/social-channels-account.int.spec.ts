import { describe, expect, it, vi } from 'vitest'
import { manageChannelsAccount } from '@/platform/social/channels-account'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import type { runSauBridge } from '@/platform/social/sau-bridge'

const ref = '11111111-1111-4111-8111-111111111111'
function setup(external = 'original') {
  const query = vi.fn(async (sql:string) => sql.includes('SELECT')
    ? {rows:[{external_id:external,credential_ref:ref}],rowCount:1}
    : {rows:[],rowCount:1})
  return {query,pool:{query} as unknown as PostgresAdapter['pool']}
}
function connector(...results:Record<string,unknown>[]) {
  return vi.fn(async () => results.shift()!) as unknown as typeof runSauBridge
}
describe('视频号账号身份保护', () => {
  it('待核实账号先展示身份，明确确认后重新核对并绑定',async () => {
    const {pool,query} = setup('pending:123')
    await expect(manageChannelsAccount(pool,7,ref,'check',connector(
      {state:'connected',externalId:'original',nickname:'主页'}))).resolves.toMatchObject({identityPending:true,
        candidate:{externalId:'original',nickname:'主页'}})
    expect(query).toHaveBeenCalledTimes(1)
    await expect(manageChannelsAccount(pool,7,ref,'confirm',connector(
      {state:'connected',externalId:'original',nickname:'主页'}),'original')).resolves.toMatchObject({identityPending:false})
    expect(query.mock.calls[0][0]).toContain('tenant_id=$1')
    expect(query.mock.calls[2][0]).toContain("platform='wechat'")
  })
  it('确认期间登录号变化或已绑定时不写入',async () => {
    const pending = setup('pending:123')
    await expect(manageChannelsAccount(pending.pool,7,ref,'confirm',connector(
      {state:'connected',externalId:'other',nickname:'其他'}),'original')).rejects.toThrow('已变更')
    expect(pending.query).toHaveBeenCalledTimes(1)
    const bound = setup('original')
    await expect(manageChannelsAccount(bound.pool,7,ref,'confirm',connector(
      {state:'connected',externalId:'original',nickname:'主页'}),'original')).rejects.toThrow('已变更')
    expect(bound.query).toHaveBeenCalledTimes(1)
  })
  it('重新扫码身份不一致时保留原绑定',async () => {
    const {pool,query} = setup()
    await expect(manageChannelsAccount(pool,7,ref,'renew',connector(
      {state:'connected'},{state:'connected',externalId:'other',nickname:'其他'}))).rejects.toThrow('原绑定')
    expect(query).toHaveBeenCalledTimes(1)
  })
  it('身份未知时不改变已有状态',async () => {
    const {pool,query} = setup()
    await expect(manageChannelsAccount(pool,7,ref,'check',connector({state:'unknown'}))).rejects.toThrow('原状态')
    expect(query).toHaveBeenCalledTimes(1)
  })
  it('明确失效时保留身份并标记失效',async () => {
    const {pool,query} = setup()
    await expect(manageChannelsAccount(pool,7,ref,'check',connector({state:'expired'}))).rejects.toThrow('登录已失效')
    expect(query.mock.calls[1][0]).toContain('UPDATE')
  })
  it('重新授权使用独立凭据并核对原身份',async () => {
    const {pool,query} = setup()
    await expect(manageChannelsAccount(pool,7,ref,'renew',connector(
      {state:'connected'},{state:'connected',externalId:'original',nickname:'主页'}))).resolves.toMatchObject({ok:true})
    expect(query).toHaveBeenCalledTimes(2)
  })
})
