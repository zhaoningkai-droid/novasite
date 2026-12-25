import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, mkdir, copyFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import pg from 'pg'
import type { Payload } from 'payload'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { socialSchemaSQL } from '../../src/platform/social/schema'
import { socialIntegritySQL } from '../../src/platform/social/integrity-schema'
import { createSocialPlan, listSocialPlans } from '../../src/platform/social/plans'
import { socialFileHash } from '../../src/platform/social/media-file'
import { saveYoutubeSecret } from '../../src/platform/social/youtube-vault'
import { createSocialPublisher } from '../../src/platform/social/publisher'
import { runSocialTargetOnce } from '../../src/platform/social/scheduler'
import { requestManualPlatform } from '../../src/platform/social/manual-platform'

const url = new URL(process.env.SOCIAL_YOUTUBE_TEST_DATABASE_URL || 'invalid:')
if (url.protocol !== 'postgres:' || url.hostname !== '127.0.0.1' || url.pathname !== '/novasite_youtube_test')
  throw Error('Dedicated local test database required')
const pool = new pg.Pool({connectionString:url.toString()})
const db = pool as unknown as PostgresAdapter['pool']
const dir = await mkdtemp(path.join(tmpdir(),'novasite-youtube-test-'))
const originalFetch = globalThis.fetch
try {
  process.env.MEDIA_ACCESS_CONTROL_ENABLED='true'; process.env.MEDIA_PRIVATE_DIRECTORY=path.join(dir,'media')
  process.env.SOCIAL_YOUTUBE_VAULT_DIRECTORY=path.join(dir,'vault')
  process.env.SOCIAL_YOUTUBE_VAULT_KEY=randomBytes(32).toString('base64')
  process.env.SOCIAL_YOUTUBE_CLIENT_ID='fixture'; process.env.SOCIAL_YOUTUBE_CLIENT_SECRET='fixture'
  process.env.SOCIAL_YOUTUBE_PUBLISH_ENABLED='true'
  delete process.env.S3_ENABLED
  await mkdir(process.env.MEDIA_PRIVATE_DIRECTORY,{mode:0o700})
  const file=path.join(process.env.MEDIA_PRIVATE_DIRECTORY,'fixture.mp4')
  await copyFile(new URL('./social-manual/sample.mp4',import.meta.url),file)
  await pool.query('CREATE TABLE public.tenants(id integer PRIMARY KEY); INSERT INTO public.tenants VALUES(1),(2)')
  await pool.query(socialSchemaSQL); await pool.query(socialIntegritySQL)
  const channel='UC'+'a'.repeat(22), video='abcdefghijk', account=randomUUID(), asset=randomUUID()
  const ref=await saveYoutubeSecret({tenantId:1,channelId:channel,nickname:'测试频道',refreshToken:'fixture'})
  await pool.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,1,'youtube',$2,'测试频道',$3,'connected')",[account,channel,ref])
  await pool.query('INSERT INTO platform_social.assets(id,tenant_id,media_id,file_sha256,file_bytes) VALUES($1,1,1,$2,$3)',
    [asset,await socialFileHash(file),(await stat(file)).size])
  const input={tenantId:1,actorId:1,requestKey:randomUUID(),name:'测试计划',caption:'测试标题\n#话题',
    assetId:asset,accountIds:[account],publishAt:new Date(),enabled:true,immediate:true}
  await assert.rejects(createSocialPlan(db,input),/儿童/)
  const plan=await createSocialPlan(db,{...input,youtubeMadeForKids:false})
  const target=(await pool.query('SELECT id FROM platform_social.targets WHERE plan_id=$1',[plan])).rows[0].id
  assert.equal((await listSocialPlans(db,1))[0].manual_youtube_start,true)
  await assert.rejects(requestManualPlatform(db,2,1,{kind:'draft',planId:plan},'youtube'))
  await requestManualPlatform(db,1,1,{kind:'draft',planId:plan},'youtube')
  let uploads=0
  globalThis.fetch=(async (url:unknown,options?:RequestInit) => {
    const value=String(url)
    if (value==='https://oauth2.googleapis.com/token') return Response.json({access_token:'access'})
    if (value.startsWith('https://youtube.googleapis.com/youtube/v3/channels?'))
      return Response.json({items:[{id:channel,snippet:{title:'测试频道'}}]})
    if (value.startsWith('https://www.googleapis.com/upload/youtube/v3/videos?') && options?.method==='POST')
      return new Response(null,{headers:{location:'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=fixture'}})
    if (value.includes('upload_id=fixture') && options?.method==='PUT') {
      uploads++
      for await (const _ of options.body as unknown as AsyncIterable<Buffer>) { /* consume fixture */ }
      return Response.json({id:video})
    }
    if (value.startsWith('https://youtube.googleapis.com/upload/youtube/v3/thumbnails/set?'))
      return Response.json({items:[{}]})
    if (value.startsWith('https://youtube.googleapis.com/youtube/v3/videos?'))
      return Response.json({items:[{id:video,snippet:{channelId:channel},status:{privacyStatus:'public',uploadStatus:'processed'},processingDetails:{processingStatus:'succeeded'}}]})
    throw Error('Unexpected network destination')
  }) as typeof fetch
  const payload={db:{pool},findByID:async ({collection,id}:{collection:string;id:number}) =>
    collection==='users'?{id,roles:['editor'],tenants:[{tenant:1}]}:{id:1},
    find:async ({collection}:{collection:string}) => collection==='tenants'?{docs:[{id:1}]}:
      {docs:[{id:1,filename:'fixture.mp4',mimeType:'video/mp4'}]}} as unknown as Payload
  const publisher=createSocialPublisher(payload,undefined,undefined,false,false,false,false,true)
  assert.equal(await runSocialTargetOnce(db,publisher,[target]),true)
  const result=(await pool.query('SELECT state,external_job,work_url,error FROM platform_social.targets WHERE id=$1',[target])).rows[0]
  if (result.state !== 'published') console.log('Fixture result:',result,'upload count:',uploads)
  delete result.error
  assert.deepEqual(result,{state:'published',external_job:video,work_url:'https://www.youtube.com/watch?v='+video})
  assert.equal(uploads,1)
  assert.equal(await runSocialTargetOnce(db,publisher,[target]),false)
  console.log('PASS isolated YouTube plan, audience, company, confirmation, worker, upload and receipt')
} finally {
  globalThis.fetch=originalFetch
  await pool.end(); await rm(dir,{recursive:true,force:true})
}
