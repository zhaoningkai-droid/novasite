import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { bindYoutubeAccount, completeYoutubeAuthorization, startYoutubeAuthorization, youtubeOptions } from '../../src/platform/social/youtube-oauth'
import { readYoutubeSecret } from '../../src/platform/social/youtube-vault'

const jar = vi.hoisted(() => new Map<string,string>())
vi.mock('next/headers',() => ({cookies:async () => ({
  get:(name:string) => jar.has(name) ? {value:jar.get(name)} : undefined,
  set:(name:string,value:string) => jar.set(name,value),delete:(name:string) => jar.delete(name),
})}))
const channel='UC'+'b'.repeat(22)
let directory:string
beforeEach(async () => {
  directory=await mkdtemp(path.join(tmpdir(),'youtube-oauth-test-'))
  vi.stubEnv('SOCIAL_YOUTUBE_VAULT_DIRECTORY',path.join(directory,'vault'))
  vi.stubEnv('SOCIAL_YOUTUBE_VAULT_KEY',randomBytes(32).toString('base64'))
  vi.stubEnv('SOCIAL_YOUTUBE_CLIENT_ID','fixture')
  vi.stubEnv('SOCIAL_YOUTUBE_CLIENT_SECRET','fixture')
  vi.stubEnv('SOCIAL_YOUTUBE_REDIRECT_URI','http://localhost:3100/api/social/youtube/callback')
  vi.stubGlobal('fetch',vi.fn(async (url:unknown) => {
    if (String(url)==='https://oauth2.googleapis.com/token') return Response.json({access_token:'access',refresh_token:'refresh'})
    if (String(url).startsWith('https://youtube.googleapis.com/youtube/v3/channels?'))
      return Response.json({items:[{id:channel,snippet:{title:'测试频道'}}]})
    throw Error('Unexpected destination')
  }))
})
afterEach(async () => {
  jar.clear(); vi.unstubAllEnvs(); vi.unstubAllGlobals()
  await rm(directory,{recursive:true,force:true})
})
it('授权校验公司、操作者、随机状态并绑定已核实频道',async () => {
  await expect(startYoutubeAuthorization(1,2,'test','https://other.example')).rejects.toThrow('地址')
  const url=new URL(await startYoutubeAuthorization(1,2,'test','http://localhost:3100'))
  const state=url.searchParams.get('state')!
  expect(url.searchParams.get('access_type')).toBe('offline')
  await expect(completeYoutubeAuthorization('code','wrong',1,2)).rejects.toThrow('校验')
  await expect(completeYoutubeAuthorization('code',state,3,2)).rejects.toThrow('归属')
  await completeYoutubeAuthorization('code',state,1,2)
  await expect(youtubeOptions(1,3)).rejects.toThrow('归属')
  expect(await youtubeOptions(1,2)).toEqual([{channelId:channel,nickname:'测试频道'}])
  const client={query:vi.fn(async (sql:string) => sql.includes('SELECT id,external_id') ? {rowCount:0,rows:[]} : {rowCount:1,rows:[]}),release:vi.fn()}
  const pool={connect:async () => client}
  await expect(bindYoutubeAccount(pool as never,1,2,'other')).rejects.toThrow('已授权')
  await bindYoutubeAccount(pool as never,1,2,channel)
  const insert=client.query.mock.calls.find(([sql])=>sql.includes('INSERT INTO platform_social.accounts'))
  expect(insert).toBeDefined()
  const args=(insert as unknown as [string,unknown[]])[1]
  const secret=await readYoutubeSecret<{tenantId:number;channelId:string;refreshToken:string}>(String(args[4]))
  expect(secret).toMatchObject({tenantId:1,channelId:channel,refreshToken:'refresh'})
  expect(jar.size).toBe(0)
})

it('提交回执丢失时保留可能已绑定的 YouTube 授权',async () => {
  const url=new URL(await startYoutubeAuthorization(1,2,'test','http://localhost:3100'))
  await completeYoutubeAuthorization('code',url.searchParams.get('state')!,1,2)
  let credential=''
  const client={query:vi.fn(async (sql:string,args?:unknown[]) => {
    if (sql === 'COMMIT' || sql === 'ROLLBACK') throw new Error('connection lost')
    if (sql.includes('INSERT INTO platform_social.accounts')) credential=String(args?.[4])
    return sql.includes('SELECT id,external_id') ? {rowCount:0,rows:[]} : {rowCount:1,rows:[]}
  }),release:vi.fn()}
  await expect(bindYoutubeAccount({connect:async()=>client} as never,1,2,channel)).rejects.toThrow('connection lost')
  expect(await readYoutubeSecret(credential)).toMatchObject({tenantId:1,channelId:channel})
  expect(client.release).toHaveBeenCalledOnce()
})
