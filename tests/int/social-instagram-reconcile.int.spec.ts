import { afterEach, describe, expect, it, vi } from 'vitest'
import { instagramContainerPending, inspectInstagramContainer, type MetaCredential } from '../../src/platform/social/meta-client'

const vault = vi.hoisted(() => ({readMetaSecret:vi.fn()}))
vi.mock('../../src/platform/social/meta-vault',() => vault)

const credential:MetaCredential = {tenantId:1,platform:'instagram',externalId:'456',pageId:'123',nickname:'test',token:'fixture'}
afterEach(() => vi.unstubAllEnvs())

describe('Instagram 处理超时后的只读核实',() => {
  it('只读取原账号与容器状态，不调用发布接口',async () => {
    vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
    const calls:string[] = []
    const fetcher = vi.fn(async (input:unknown,options?:RequestInit) => {
      const url = new URL(String(input))
      calls.push(url.pathname)
      expect(options?.method || 'GET').toBe('GET')
      if (url.pathname === '/v27.0/123') return Response.json({id:'123',instagram_business_account:{id:'456'}})
      if (url.pathname === '/v27.0/789') {
        expect(url.searchParams.get('fields')).toBe('status_code')
        return Response.json({status_code:'FINISHED'})
      }
      throw Error('unexpected request')
    }) as unknown as typeof fetch
    expect(await inspectInstagramContainer(credential,'789',fetcher)).toBe('FINISHED')
    expect(calls).toEqual(['/v27.0/123','/v27.0/789'])
    expect(instagramContainerPending).toContain('容器')
  })

  it('账号已变化时不读取容器',async () => {
    vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
    const fetcher = vi.fn(async () => Response.json({id:'123',instagram_business_account:{id:'999'}}))
    await expect(inspectInstagramContainer(credential,'789',fetcher as unknown as typeof fetch)).rejects.toThrow('身份')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('已处理完成也不标记发布成功或写入记录',async () => {
    vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
    vault.readMetaSecret.mockResolvedValue(credential)
    const fetcher = vi.fn(async (input:unknown) => String(input).includes('/123?')
      ? Response.json({id:'123',instagram_business_account:{id:'456'}})
      : Response.json({status_code:'FINISHED'}))
    vi.stubGlobal('fetch',fetcher)
    try {
      const { reconcileSocialTarget } = await import('../../src/platform/social/reconcile')
      const pool = {query:vi.fn(async () => ({rows:[{external_job:'789',error:instagramContainerPending,
        account_id:'account',platform:'instagram',external_id:'456',credential_ref:'ref',
        account_snapshot:'account_snapshot:instagram:456'}]})),connect:vi.fn()}
      await expect(reconcileSocialTarget(pool as never,1,'target',2)).rejects.toThrow('尚无发表回执')
      expect(pool.query).toHaveBeenCalledTimes(1)
      expect(pool.connect).not.toHaveBeenCalled()
      expect(fetcher).toHaveBeenCalledTimes(2)
    } finally { vi.unstubAllGlobals() }
  })
})
