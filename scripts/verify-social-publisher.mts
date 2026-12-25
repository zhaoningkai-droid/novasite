import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { tmpdir } from 'node:os'
import path from 'node:path'
import pg from 'pg'
import type { Payload } from 'payload'
import { saveMetaSecret } from '../src/platform/social/meta-vault'
import { socialFileHash } from '../src/platform/social/media-file'
import { createSocialPublisher } from '../src/platform/social/publisher'
import { eligibleSocialTargets, approvalRoundSQL, socialApprovalDigest } from '../src/platform/social/approval'
import { runSocialTargetOnce } from '../src/platform/social/scheduler'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import type { runSauBridge } from '../src/platform/social/sau-bridge'
import { manageDouyinAccount } from '../src/platform/social/douyin-account'
import { retrySocialTarget, socialAccountSnapshot } from '../src/platform/social/plans'
import { pendingManualPlatformTargets, hasManualPlatformRequest } from '../src/platform/social/manual-platform'
import { markMissedManualDouyinTargets } from '../src/platform/social/manual-douyin'
import { resolveManualDouyin, resolveManualPublication } from '../src/platform/social/reconcile'

const url = new URL(process.env.SOCIAL_TEST_DATABASE_URL || 'invalid:')
if (url.protocol !== 'postgres:' || url.hostname !== '127.0.0.1' || url.port !== '15439' ||
    url.pathname !== '/novasite_social_test') throw new Error('Isolated test database required')
const dir = await mkdtemp(path.join(tmpdir(),'social-publisher-test-'))
const pool = new pg.Pool({connectionString:url.toString()})
const adapter = pool as unknown as PostgresAdapter['pool']
const account = randomUUID(), asset = randomUUID(), plan = randomUUID(), target = randomUUID()
let secret = ''
const originalFetch = globalThis.fetch
try {
  process.env.MEDIA_ACCESS_CONTROL_ENABLED='true'; process.env.MEDIA_PRIVATE_DIRECTORY=path.join(dir,'media')
  process.env.SOCIAL_META_VAULT_DIRECTORY=path.join(dir,'vault')
  process.env.SOCIAL_META_VAULT_KEY=randomBytes(32).toString('base64')
  process.env.SOCIAL_META_API_VERSION='v27.0'; process.env.SOCIAL_META_ALLOW_PUBLISH='true'
  delete process.env.S3_ENABLED
  const {mkdir} = await import('node:fs/promises')
  await mkdir(path.join(dir,'media'),{mode:0o700})
  const file = path.join(dir,'media','fixture.mp4')
  await promisify(execFile)('ffmpeg',['-v','error','-f','lavfi','-i','color=c=black:s=320x240:r=24',
    '-t','2','-c:v','libx264','-threads','1','-pix_fmt','yuv420p',file])
  const fixtureVideo = await readFile(file)
  const hash = await socialFileHash(file)
  secret = await saveMetaSecret({tenantId:1,platform:'facebook',externalId:'123',pageId:'123',nickname:'Fixture',token:'fixture'})
  await pool.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,1,'facebook','123','Fixture',$2,'connected')",[account,secret])
  await pool.query('INSERT INTO platform_social.assets(id,tenant_id,media_id,file_sha256,file_bytes) VALUES($1,1,1,$2,$3)',[asset,hash,fixtureVideo.length])
  await pool.query("INSERT INTO platform_social.plans(id,tenant_id,request_key,name,caption,asset_id,publish_at,state,actor_id) VALUES($1,1,$2,'Fixture','caption',$3,now(),'enabled',1)",[plan,randomUUID(),asset])
  await pool.query("INSERT INTO platform_social.targets(id,tenant_id,plan_id,account_id,state,next_at) VALUES($1,1,$2,$3,'waiting',now())",[target,plan,account])
  const snapshot = async (platform:string,externalId:string) => {
    await pool.query("DELETE FROM platform_social.events WHERE target_id=$1 AND event LIKE 'account_snapshot:%'",[target])
    await pool.query("INSERT INTO platform_social.events(tenant_id,target_id,event) VALUES(1,$1,$2)",
      [target,socialAccountSnapshot(platform,externalId)])
  }
  await snapshot('facebook','123')
  let posts=0, authorized=true, confirmerAllowed=true
  globalThis.fetch = (async (url,options) => {
    const s = String(url)
    if (!s.startsWith('https://graph.facebook.com/v27.0/')) throw new Error('Unexpected network destination')
    if (options?.method === 'POST') { posts++; return Response.json({id:'789'}) }
    if (s.includes('/123?')) return Response.json({id:'123'})
    if (s.includes('/123/published_posts?')) return Response.json({data:[{from:{id:'123'},is_published:true,is_hidden:false,
      attachments:{data:[{type:'video',target:{id:'789'}}]},permalink_url:'https://www.facebook.com/123/videos/789'}]})
    throw new Error('Unexpected request')
  }) as typeof fetch
  const payload = {
    db:{pool},
    findByID:async ({collection,id}:{collection:string;id:number}) => collection === 'users'
      ? {id,roles:authorized && (id !== 2 || confirmerAllowed)?['editor']:['viewer'],tenants:[{tenant:1}]} : {id:1,slug:'fixture'},
    find:async ({collection}:{collection:string}) => collection === 'tenants'
      ? {docs:authorized?[{id:1}]:[]} : {docs:[{id:1,filename:'fixture.mp4',mimeType:'video/mp4'}]},
  } as unknown as Payload
  const timestamp = (await pool.query('SELECT publish_at FROM platform_social.plans WHERE id=$1',[plan])).rows[0].publish_at
  const round = async () => (await pool.query(`SELECT ${approvalRoundSQL} AS round FROM platform_social.targets t WHERE t.id=$1`,[target])).rows[0].round
  const digest = socialApprovalDigest({approvalRound:'0',tenantId:1,targetId:target,accountId:account,externalId:'123',
    platform:'facebook',assetId:asset,fileSha256:hash,caption:'caption',publishAt:timestamp})
  const invalidApproval = createSocialPublisher(payload,new Map([[target,'0'.repeat(64)]]))
  assert.equal(await runSocialTargetOnce(adapter,invalidApproval,[target]),true)
  assert.equal(posts,0)
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now() WHERE id=$1",[target])
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  assert.deepEqual(await eligibleSocialTargets(adapter,new Map([[target,digest]])),[target])
  const publisher = createSocialPublisher(payload,new Map([[target,digest]]))
  await pool.query("UPDATE platform_social.accounts SET external_id='999' WHERE id=$1",[account])
  await runSocialTargetOnce(adapter,publisher,[target])
  assert.equal(posts,0,'changed account must not submit')
  assert.match((await pool.query('SELECT error FROM platform_social.targets WHERE id=$1',[target])).rows[0].error,/账号身份/)
  await pool.query("UPDATE platform_social.accounts SET external_id='123' WHERE id=$1",[account])
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now() WHERE id=$1",[target])
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  assert.equal(await runSocialTargetOnce(adapter,publisher,[target]),true)
  assert.equal(posts,1)
  assert.equal((await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[target])).rows[0].state,'published')
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now() WHERE id=$1",[target])
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  assert.notEqual(await round(),'0')
  assert.deepEqual(await eligibleSocialTargets(adapter,new Map([[target,digest]])),[])
  const restarted = createSocialPublisher(payload,new Map([[target,digest]]))
  await runSocialTargetOnce(adapter,restarted,[target])
  assert.equal(posts,1,'restart must not reuse approval')
  assert.match((await pool.query('SELECT error FROM platform_social.targets WHERE id=$1',[target])).rows[0].error,/已确认/)
  const beforeRetry = await round()
  await retrySocialTarget(adapter,1,target)
  assert.notEqual(await round(),beforeRetry,'manual retry must invalidate the previous authorization')
  assert.deepEqual(await eligibleSocialTargets(adapter,new Map([[target,digest]])),[])
  const refreshed = createSocialPublisher(payload,new Map([[target,socialApprovalDigest({
    approvalRound:await round(),tenantId:1,targetId:target,accountId:account,externalId:'123',
    platform:'facebook',assetId:asset,fileSha256:hash,caption:'caption',publishAt:timestamp})]]))
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now() WHERE id=$1",[target])
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  await writeFile(file,'changed-video')
  assert.equal(await runSocialTargetOnce(adapter,refreshed,[target]),true)
  assert.equal(posts,1)
  assert.equal((await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[target])).rows[0].state,'failed')
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now() WHERE id=$1",[target])
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  authorized=false
  assert.equal(await runSocialTargetOnce(adapter,refreshed,[target]),true)
  assert.equal(posts,1)
  authorized=true
  await writeFile(file,fixtureVideo)
  await pool.query("UPDATE platform_social.accounts SET platform='douyin',external_id='28353784771',credential_ref=$2 WHERE id=$1",[account,account])
  await snapshot('douyin','28353784771')
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now()-interval '10 minutes' WHERE id=$1",[target])
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  await markMissedManualDouyinTargets(adapter)
  assert.equal((await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[target])).rows[0].state,'waiting',
    'unconfirmed tasks must not be marked as missed submissions')
  await pool.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event,created_at) VALUES(1,$1,1,'manual_publish_requested',now()-interval '10 minutes')",[target])
  await markMissedManualDouyinTargets(adapter)
  assert.equal((await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[target])).rows[0].state,'failed')
  assert.equal((await pool.query('SELECT state FROM platform_social.plans WHERE id=$1',[plan])).rows[0].state,'completed')
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now() WHERE id=$1",[target])
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  const douyinDigest = socialApprovalDigest({approvalRound:await round(),tenantId:1,targetId:target,accountId:account,externalId:'28353784771',
    platform:'douyin',assetId:asset,fileSha256:hash,caption:'caption',publishAt:timestamp})
  let submissions=0, identity='wrong'
  let lateVerification:((required:boolean)=>Promise<void>)|undefined
  let observedVerification = false
  const fakeSau:typeof runSauBridge = async (request,onVerification) => {
    if (request.action === 'identity') return {state:'connected',externalId:identity}
    if (request.action === 'publish') {
      submissions++
      assert.equal(request.accountId,session)
      assert.equal(request.expectedExternalId,'28353784771')
      assert.ok(onVerification)
      lateVerification=onVerification
      await onVerification(true)
      const pending = (await pool.query("SELECT state,error FROM platform_social.targets WHERE id=$1",[target])).rows[0]
      observedVerification = pending.state==='running' && pending.error==='等待本人在抖音窗口完成安全验证'
      return {state:'unknown'}
    }
    throw new Error('Unexpected connector action')
  }
  const binding = async () => (await pool.query('SELECT state,credential_ref,external_id FROM platform_social.accounts WHERE id=$1',[account])).rows[0]
  const original = await binding()
  let scanned = 'other', session = ''
  const login:typeof runSauBridge = async request => {
    if (request.action === 'login') { session=request.accountId; return {state:'connected'} }
    assert.equal(request.action,'identity')
    return {state:'connected',externalId:scanned,nickname:'Mock account'}
  }
  await assert.rejects(manageDouyinAccount(adapter,2,account,'renew',login))
  assert.equal(session,'')
  await assert.rejects(manageDouyinAccount(adapter,1,account,'renew',login),/不一致/)
  assert.notEqual(session,account)
  assert.deepEqual(await binding(),original)
  await assert.rejects(manageDouyinAccount(adapter,1,account,'check',async () => ({state:'unknown'})))
  assert.deepEqual(await binding(),original)
  await assert.rejects(manageDouyinAccount(adapter,1,account,'check',async () => ({state:'expired'})))
  assert.equal((await binding()).state,'expired')
  scanned='28353784771'
  await manageDouyinAccount(adapter,1,account,'renew',login)
  assert.deepEqual(await binding(),{...original,credential_ref:session})
  await manageDouyinAccount(adapter,1,account,'check',login)
  assert.equal((await binding()).state,'connected')
  console.log('PASS cross-tenant denial, wrong scan, transient error, expiry and same-account renewal')
  process.env.SOCIAL_SAU_ALLOW_PUBLISH='true'; process.env.SOCIAL_DOUYIN_PUBLISH_ENABLED='true'
  const domestic = createSocialPublisher(payload,new Map([[target,douyinDigest]]),fakeSau)
  await runSocialTargetOnce(adapter,domestic,[target])
  assert.equal(submissions,0,'changed login must not submit')
  for (const [state,reason] of [['expired','抖音登录已失效，请重新授权'],['unknown','未能读取抖音账号身份，请检查登录状态']]) {
    await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now() WHERE id=$1",[target])
    await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
    const unverified=createSocialPublisher(payload,new Map([[target,douyinDigest]]),async request=>{
      assert.equal(request.action,'identity')
      return {state}
    })
    await runSocialTargetOnce(adapter,unverified,[target])
    assert.equal((await pool.query('SELECT error FROM platform_social.targets WHERE id=$1',[target])).rows[0].error,reason)
  }
  console.log('PASS expired and unreadable identities stop before intent with distinct reasons')
  identity='28353784771'
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now() WHERE id=$1",[target])
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  await runSocialTargetOnce(adapter,domestic,[target])
  assert.equal(submissions,1)
  assert.ok(observedVerification)
  await lateVerification!(false)
  await lateVerification!(true)
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM platform_social.events WHERE target_id=$1 AND event='awaiting_verification'",[target])).rows[0].n,1)
  console.log('PASS verification notice while running and late notification ignored')
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM platform_social.events WHERE target_id=$1 AND event='submit_intent'",[target])).rows[0].n,2)
  console.log('PASS restart rejects consumed approval, only two authorized simulated calls recorded')
  assert.equal((await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[target])).rows[0].state,'unknown')
  await assert.rejects(resolveManualDouyin(adapter,2,target,1,'published','https://www.douyin.com/video/123',true))
  await assert.rejects(resolveManualDouyin(adapter,1,target,1,'published','https://example.com/video/123',true))
  await assert.rejects(resolveManualDouyin(adapter,1,target,1,'not-published','',false))
  await resolveManualDouyin(adapter,1,target,1,'published','https://www.douyin.com/video/123',true)
  assert.equal((await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[target])).rows[0].state,'published')
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM platform_social.events WHERE target_id=$1 AND event='manual_verified_published'",[target])).rows[0].n,1)
  await pool.query("UPDATE platform_social.targets SET state='unknown',work_url=NULL WHERE id=$1",[target])
  await assert.rejects(resolveManualDouyin(adapter,1,target,1,'published','',false))
  await resolveManualDouyin(adapter,1,target,1,'published','',true)
  const noLink = (await pool.query('SELECT state,work_url FROM platform_social.targets WHERE id=$1',[target])).rows[0]
  assert.equal(noLink.state,'published')
  assert.equal(noLink.work_url,null)
  await assert.rejects(manageDouyinAccount(adapter,1,account,'check',async request => {
    await pool.query("UPDATE platform_social.accounts SET state='disabled' WHERE id=$1",[account])
    return login(request)
  }),/绑定已变更/)
  assert.equal((await binding()).state,'disabled')
  // Manual Meta execution must consume a fresh workbench confirmation.
  await pool.query("UPDATE platform_social.accounts SET platform='facebook',external_id='123',credential_ref=$2,state='connected' WHERE id=$1",[account,secret])
  await snapshot('facebook','123')
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now() WHERE id=$1",[target])
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  const manual = createSocialPublisher(payload,undefined,undefined,false,true)
  assert.equal((await pendingManualPlatformTargets(adapter)).includes(target),false)
  await runSocialTargetOnce(adapter,manual,[target])
  assert.equal(posts,1,'unconfirmed Meta task must not submit')
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now() WHERE id=$1",[target])
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  await pool.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES(1,$1,2,'meta_publish_requested')",[target])
  assert.ok((await pendingManualPlatformTargets(adapter)).includes(target))
  assert.equal(await hasManualPlatformRequest(adapter,2,target),false)
  confirmerAllowed=false
  await runSocialTargetOnce(adapter,manual,[target])
  assert.equal(posts,1,'revoked confirmer must not submit')
  assert.match((await pool.query('SELECT error FROM platform_social.targets WHERE id=$1',[target])).rows[0].error,/确认人已无/)
  confirmerAllowed=true
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now() WHERE id=$1",[target])
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  await runSocialTargetOnce(adapter,manual,[target])
  assert.equal(posts,2,'one confirmed simulated Meta submission')
  assert.equal((await pool.query("SELECT actor_id FROM platform_social.events WHERE target_id=$1 AND event='submit_intent' ORDER BY id DESC LIMIT 1",[target])).rows[0].actor_id,2)
  assert.equal((await pendingManualPlatformTargets(adapter)).includes(target),false)
  console.log('PASS manual Meta requires current confirmer permission, isolates tenant and records the confirmer')
  await pool.query("UPDATE platform_social.targets SET state='unknown' WHERE id=$1",[target])
  await assert.rejects(resolveManualPublication(adapter,2,target,1,'published','https://www.facebook.com/reel/789',true,'facebook'))
  await assert.rejects(resolveManualPublication(adapter,1,target,1,'published','https://evil.test/reel/789',true,'facebook'))
  await assert.rejects(resolveManualPublication(adapter,1,target,1,'not-published','',false,'facebook'))
  await resolveManualPublication(adapter,1,target,1,'published','https://www.facebook.com/reel/789',true,'facebook')
  await pool.query("UPDATE platform_social.accounts SET platform='instagram',external_id='456' WHERE id=$1",[account])
  await snapshot('instagram','456')
  await pool.query("UPDATE platform_social.targets SET state='unknown' WHERE id=$1",[target])
  await assert.rejects(resolveManualPublication(adapter,1,target,1,'published','https://www.facebook.com/reel/789',true,'instagram'))
  await resolveManualPublication(adapter,1,target,1,'published','https://www.instagram.com/reel/fixture_123/',true,'instagram')
  console.log('PASS Meta manual verification validates platform links, tenant and explicit review')
  await pool.query("UPDATE platform_social.accounts SET platform='wechat',external_id='channel123',credential_ref=$2,state='connected' WHERE id=$1",[account,account])
  await snapshot('wechat','channel123')
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now() WHERE id=$1",[target])
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  process.env.SOCIAL_SAU_ALLOW_PUBLISH='true'; process.env.SOCIAL_CHANNELS_PUBLISH_ENABLED='true'
  let channelIdentity = 'wrong', channelSubmissions = 0
  let channelResult:Record<string,unknown> = {state:'unknown',reason:'模拟待核实'}
  const channelsBridge:typeof runSauBridge = async request => {
    if (request.action === 'identity') return {state:'connected',externalId:channelIdentity,nickname:'Fixture'}
    if (request.action === 'publish') {
      assert.equal(request.publicVisibilityRequested,true)
      channelSubmissions++
      return channelResult
    }
    throw new Error('Unexpected bridge action')
  }
  const channelPublisher = createSocialPublisher(payload,undefined,channelsBridge,false,false,true)
  await runSocialTargetOnce(adapter,channelPublisher,[target])
  assert.equal(channelSubmissions,0,'wrong identity must not upload')
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now() WHERE id=$1",[target])
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  channelIdentity = 'channel123'
  await runSocialTargetOnce(adapter,channelPublisher,[target])
  assert.equal(channelSubmissions,0,'missing confirmation must not upload')
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now() WHERE id=$1",[target])
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  await pool.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES(1,$1,1,'channels_publish_requested')",[target])
  await runSocialTargetOnce(adapter,channelPublisher,[target])
  assert.equal(channelSubmissions,1)
  assert.equal((await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[target])).rows[0].state,'unknown')
  await assert.rejects(resolveManualDouyin(adapter,2,target,1,'published','',true,'wechat'))
  await assert.rejects(resolveManualDouyin(adapter,1,target,1,'published','https://example.com/work',true,'wechat'))
  await resolveManualDouyin(adapter,1,target,1,'published','https://weixin.qq.com/sph/fixture',true,'wechat')
  for (const verified of [false,true]) {
    await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
    await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now() WHERE id=$1",[target])
    await pool.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES(1,$1,1,'channels_publish_requested')",[target])
    channelResult = {state:'published',platformAck:true,visibilityVerified:verified}
    await runSocialTargetOnce(adapter,channelPublisher,[target])
    const state = (await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[target])).rows[0].state
    assert.equal(state,verified ? 'published' : 'unknown','public visibility must be verified')
  }
  await pool.query("UPDATE platform_social.plans SET caption='短',state='enabled' WHERE id=$1",[plan])
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=0,next_at=now() WHERE id=$1",[target])
  await pool.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES(1,$1,1,'channels_publish_requested')",[target])
  await runSocialTargetOnce(adapter,channelPublisher,[target])
  const invalid = (await pool.query('SELECT state,error FROM platform_social.targets WHERE id=$1',[target])).rows[0]
  assert.equal(invalid.state,'failed')
  assert.match(invalid.error,/视频号/)
  assert.equal(channelSubmissions,3,'invalid platform caption must not submit')
  console.log('PASS per-platform preflight rejects invalid caption before submission')
  console.log('PASS 视频号身份、单次确认、未知结果与人工核实隔离')
  console.log('PASS late check cannot reconnect a disconnected account')
  console.log('PASS simulated Meta receipt, file/permission checks, Douyin identity mismatch and unknown-result quarantine')
} finally {
  globalThis.fetch=originalFetch
  await pool.query('DELETE FROM platform_social.events WHERE target_id=$1',[target])
  await pool.query('DELETE FROM platform_social.targets WHERE id=$1',[target])
  await pool.query('DELETE FROM platform_social.plans WHERE id=$1',[plan])
  await pool.query('DELETE FROM platform_social.assets WHERE id=$1',[asset])
  await pool.query('DELETE FROM platform_social.accounts WHERE id=$1',[account])
  await pool.end()
  await rm(dir,{recursive:true,force:true})
}
