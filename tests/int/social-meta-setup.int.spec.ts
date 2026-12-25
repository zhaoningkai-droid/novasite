import { afterEach, describe, expect, it, vi } from 'vitest'
import { metaConfigured, metaSetupIssues } from '../../src/platform/social/meta-vault'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const cookieJar = vi.hoisted(() => new Map<string,string>())
vi.mock('next/headers',() => ({cookies:async () => ({
  get:(name:string) => cookieJar.has(name) ? {value:cookieJar.get(name)} : undefined,
  set:(name:string,value:string) => cookieJar.set(name,value), delete:(name:string) => cookieJar.delete(name),
})}))

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); cookieJar.clear() })
describe('Meta 授权配置检查',() => {
  it('指出缺项且不返回密钥或路径',() => {
    for (const key of ['SOCIAL_META_APP_ID','SOCIAL_META_APP_SECRET','SOCIAL_META_API_VERSION',
      'SOCIAL_META_REDIRECT_URI','SOCIAL_META_VAULT_DIRECTORY','SOCIAL_META_VAULT_KEY']) vi.stubEnv(key,'')
    expect(metaConfigured()).toBe(false)
    expect(metaSetupIssues()).toHaveLength(5)
  })
  it('校验回调地址和私有存储配置',() => {
    vi.stubEnv('SOCIAL_META_APP_ID','123')
    vi.stubEnv('SOCIAL_META_APP_SECRET','fixture-secret')
    vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
    vi.stubEnv('SOCIAL_META_REDIRECT_URI','https://example.test/api/social/meta/callback')
    vi.stubEnv('SOCIAL_META_VAULT_DIRECTORY','/private/novasite-meta-test')
    vi.stubEnv('SOCIAL_META_VAULT_KEY',Buffer.alloc(32,1).toString('base64'))
    expect(metaConfigured()).toBe(true)
    vi.stubEnv('SOCIAL_META_REDIRECT_URI','http://example.test/api/social/meta/callback')
    expect(metaSetupIssues()).toEqual(['配置有效的 Meta 授权回调地址'])
    expect(JSON.stringify(metaSetupIssues())).not.toContain('fixture-secret')
  })
})

it('Meta 授权回调核对公司和随机状态，使用长期令牌读取主页',async () => {
  const directory = await mkdtemp(path.join(tmpdir(),'novasite-meta-oauth-test-'))
  try {
    vi.stubEnv('SOCIAL_META_APP_ID','123'); vi.stubEnv('SOCIAL_META_APP_SECRET','fixture-secret')
    vi.stubEnv('SOCIAL_META_API_VERSION','v27.0')
    vi.stubEnv('SOCIAL_META_REDIRECT_URI','https://example.test/api/social/meta/callback')
    vi.stubEnv('SOCIAL_META_VAULT_DIRECTORY',directory)
    vi.stubEnv('SOCIAL_META_VAULT_KEY',Buffer.alloc(32,2).toString('base64'))
    const calls:string[] = []
    vi.stubGlobal('fetch',vi.fn(async (input:unknown,options?:RequestInit) => {
      const url = new URL(String(input)); calls.push(url.pathname)
      if (url.pathname.endsWith('/oauth/access_token') && options?.method === 'POST')
        return Response.json({access_token:'short-token'})
      if (url.pathname.endsWith('/oauth/access_token') && url.searchParams.get('fb_exchange_token') === 'short-token')
        return Response.json({access_token:'long-token'})
      if (url.pathname.endsWith('/me/accounts') && new Headers(options?.headers).get('Authorization') === 'Bearer long-token')
        return Response.json({data:[{id:'456',name:'测试主页',access_token:'page-token',tasks:['CREATE_CONTENT']}]})
      throw Error('unexpected request')
    }))
    const { startMetaAuthorization, completeMetaAuthorization, metaOptions, bindMetaAccount } = await import('../../src/platform/social/meta-oauth')
    await expect(startMetaAuthorization(7,9,'sample','facebook','https://other.example.test')).rejects.toThrow('回调地址不一致')
    expect(cookieJar.size).toBe(0)
    const url = new URL(await startMetaAuthorization(7,9,'sample','facebook','https://example.test'))
    const state = url.searchParams.get('state')!
    await expect(completeMetaAuthorization('code',state,8,9)).rejects.toThrow()
    await expect(completeMetaAuthorization('code','wrong',7,9)).rejects.toThrow()
    expect(calls).toHaveLength(0)
    expect(await completeMetaAuthorization('code',state,7,9)).toBe('sample')
    expect(calls).toEqual(['/v27.0/oauth/access_token','/v27.0/oauth/access_token','/v27.0/me/accounts'])
    await expect(completeMetaAuthorization('code',state,7,9)).rejects.toThrow()
    expect(calls).toHaveLength(3)
    expect(await metaOptions(7,9)).toEqual([{platform:'facebook',externalId:'456',nickname:'测试主页'}])
    await expect(metaOptions(8,9)).rejects.toThrow()
    let credential=''
    const client={query:vi.fn(async (sql:string,args?:unknown[]) => {
      if (sql === 'COMMIT' || sql === 'ROLLBACK') throw new Error('connection lost')
      if (sql.includes('INSERT INTO platform_social.accounts')) credential=String(args?.[5])
      return sql.includes('SELECT id,external_id') ? {rowCount:0,rows:[]} : {rowCount:1,rows:[]}
    }),release:vi.fn()}
    await expect(bindMetaAccount({connect:async()=>client} as never,7,9,'456')).rejects.toThrow('connection lost')
    const {readMetaSecret}=await import('../../src/platform/social/meta-vault')
    expect(await readMetaSecret(credential)).toMatchObject({tenantId:7,externalId:'456'})
    expect(client.release).toHaveBeenCalledOnce()
  } finally { await rm(directory,{recursive:true,force:true}) }
})
