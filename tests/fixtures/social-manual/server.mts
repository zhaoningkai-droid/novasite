// Local-only test host. Uses the production plan, publisher and scheduler with a fake platform.
import {createServer} from 'node:http'
import {randomBytes,randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import pg from 'pg'
import type {Payload} from 'payload'
import type {PostgresAdapter} from '@payloadcms/db-postgres'
import type {runSauBridge} from '../../../src/platform/social/sau-bridge'
import {socialSchemaSQL} from '../../../src/platform/social/schema'
import {socialIntegritySQL} from '../../../src/platform/social/integrity-schema'
import {createSocialPlan,listSocialPlans} from '../../../src/platform/social/plans'
import {createSocialPublisher} from '../../../src/platform/social/publisher'
import {startSocialTarget,recoverInterruptedSocialTargets} from '../../../src/platform/social/scheduler'
import {pendingManualDouyinTargets,requestManualDouyin} from '../../../src/platform/social/manual-douyin'
import {pendingManualPlatformTargets,requestManualPlatform} from '../../../src/platform/social/manual-platform'
import {resolveManualPublication} from '../../../src/platform/social/reconcile'
import {openMetaContext,saveMetaSecret} from '../../../src/platform/social/meta-vault'
import {registerSocialAsset,verifyAssetVersion} from '../../../src/platform/social/asset-version'
import {probeSocialVideo,socialVideoIssue,validateSocialVideo} from '../../../src/platform/social/video-preflight'
import {socialFileHash} from '../../../src/platform/social/media-file'
import {writeSocialHeartbeat} from '../../../src/platform/social/worker-status'

const url = new URL(process.env.SOCIAL_MANUAL_TEST_DATABASE_URL || 'invalid:')
if (url.protocol !== 'postgres:' || url.hostname !== '127.0.0.1' || url.port !== '15440' ||
  url.pathname !== '/novasite_social_manual_test') throw Error('Dedicated test database required')
const pool = new pg.Pool({connectionString:url.toString()})
const db = pool as unknown as PostgresAdapter['pool']
const dir = await mkdtemp(path.join(tmpdir(),'novasite-douyin-manual-'))
process.env.MEDIA_ACCESS_CONTROL_ENABLED='true'
process.env.MEDIA_PRIVATE_DIRECTORY=path.join(dir,'media')
process.env.SOCIAL_WORKER_STATE_DIRECTORY=path.join(dir,'heartbeat')
process.env.SOCIAL_DOUYIN_PUBLISH_ENABLED='true'
process.env.SOCIAL_SAU_ALLOW_PUBLISH='true'
process.env.SOCIAL_CHANNELS_PUBLISH_ENABLED='true'
process.env.SOCIAL_DOMESTIC_PUBLISH_ENABLED='true'
process.env.SOCIAL_META_ALLOW_PUBLISH='true'
process.env.SOCIAL_META_API_VERSION='v27.0'
process.env.SOCIAL_META_VAULT_DIRECTORY=path.join(dir,'vault')
process.env.SOCIAL_META_VAULT_KEY=randomBytes(32).toString('base64')
process.env.SOCIAL_META_PUBLIC_MEDIA_ENABLED='true'
process.env.SOCIAL_META_MEDIA_ORIGIN='https://media.example.test'
delete process.env.S3_ENABLED
await mkdir(process.env.MEDIA_PRIVATE_DIRECTORY,{mode:0o700})
const mediaFile=path.join(process.env.MEDIA_PRIVATE_DIRECTORY,'fixture.mp4')
const sample=await readFile(new URL('./sample.mp4',import.meta.url))
await writeFile(mediaFile,sample)
const hash=await socialFileHash(mediaFile)
await pool.query('CREATE TABLE public.tenants(id integer PRIMARY KEY)')
await pool.query('INSERT INTO public.tenants VALUES(1),(2)')
await pool.query(socialSchemaSQL)
await pool.query(socialIntegritySQL)
await pool.query('CREATE SCHEMA platform_video; CREATE TABLE platform_video.projects(id uuid,tenant_id integer,status text,revision integer,approved_revision integer,deliverables jsonb)')
const account=randomUUID(), asset=randomUUID(), ref=randomUUID()
await pool.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,1,'douyin','fixture123','模拟抖音账号',$2,'connected')",[account,ref])
await pool.query('INSERT INTO platform_social.assets(id,tenant_id,media_id,file_sha256,file_bytes) VALUES($1,1,1,$2,$3)',[asset,hash,sample.length])
const mixedAsset=randomUUID(), mixedFile=path.join(process.env.MEDIA_PRIVATE_DIRECTORY,'mixed.mp4')
await promisify(execFile)('ffmpeg',['-v','error','-f','lavfi','-i','color=c=teal:s=540x960:r=24',
  '-t','4','-c:v','libx264','-threads','1','-preset','ultrafast','-pix_fmt','yuv420p',mixedFile])
const mixedBytes=await readFile(mixedFile)
await pool.query('INSERT INTO platform_social.assets(id,tenant_id,media_id,file_sha256,file_bytes) VALUES($1,1,2,$2,$3)',
  [mixedAsset,await socialFileHash(mixedFile),mixedBytes.length])
const mixedAccounts:Array<{id:string;platform:string;external_id:string;nickname:string;state:string}> = []
for (const [platform,externalId,pageId] of [['wechat','channel123',''],['facebook','123','123'],['instagram','789','456'],['kuaishou','ks123',''],['xiaohongshu','xhs123','']]) {
  const id=randomUUID()
  const credential=['wechat','kuaishou','xiaohongshu'].includes(platform) ? randomUUID() : await saveMetaSecret({
    tenantId:1,platform,externalId,pageId,nickname:'模拟 '+platform,token:'fixture-token',
  })
  await pool.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,1,$2,$3,$4,$5,'connected')",
    [id,platform,externalId,'模拟 '+platform,credential])
  mixedAccounts.push({id,platform,external_id:externalId,nickname:'模拟 '+platform,state:'connected'})
}
// All Meta requests terminate here. This host never contacts an external platform.
globalThis.fetch=(async (url,options) => {
  const u=new URL(String(url))
  if (u.origin==='https://media.example.test' && u.pathname.startsWith('/api/social/media/')) {
    if (scenario==='media-unavailable') return new Response(null,{status:503})
    const token=openMetaContext<{purpose:string;tenant:number;target:string;asset:string;expires:number}>(u.pathname.split('/').at(-1)!)
    if (token.purpose!=='social-video' || token.expires<Date.now()) return new Response(null,{status:404})
    const result=await pool.query(`SELECT s.media_id,s.file_bytes FROM platform_social.targets t
      JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
      JOIN platform_social.assets s ON s.tenant_id=p.tenant_id AND s.id=p.asset_id
      JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
      WHERE t.tenant_id=$1 AND t.id=$2 AND s.id=$3 AND t.state='running' AND a.platform='instagram'`,
      [token.tenant,token.target,token.asset])
    if (!result.rowCount) return new Response(null,{status:404})
    const size=Number(result.rows[0].file_bytes)
    if (options?.method==='HEAD') return new Response(null,{headers:{'content-type':'video/mp4','content-length':String(size)}})
    if (options?.method==='GET' && new Headers(options.headers).get('range')==='bytes=0-0')
      return new Response(new Uint8Array([1]),{status:206,headers:{'content-type':'video/mp4','content-length':'1','content-range':`bytes 0-0/${size}`}})
    return new Response(null,{status:416})
  }
  if (u.origin!=='https://graph.facebook.com') throw Error('External network disabled')
  const p=u.pathname.replace('/v27.0/','')
  if (p==='123') return Response.json({id:'123'})
  if (p==='456') return Response.json({id:'456',instagram_business_account:{id:'789'}})
  if (p==='123/videos' && options?.method==='POST') return Response.json({id:'901'})
  if (p==='901' && u.searchParams.get('fields')==='id,from,status')
    return Response.json({id:'901',from:{id:'123'},status:{video_status:'ready',publishing_phase:{status:'complete',publish_status:'published'}}})
  if (p==='901' && u.searchParams.get('fields')==='permalink_url')
    return Response.json({permalink_url:'https://www.facebook.com/123/videos/901'})
  if (p==='789/media' && options?.method==='POST') { instagramCreates++; return Response.json({id:'902'}) }
  if (p==='902') return Response.json({status_code:'FINISHED'})
  if (p==='789/media_publish' && options?.method==='POST') return Response.json({id:'903'})
  if (p==='789/media') return Response.json({data:[{id:'903',media_type:'VIDEO',permalink:'https://www.instagram.com/reel/fixture/'}]})
  throw Error('Unexpected simulated Meta request')
}) as typeof fetch
await writeSocialHeartbeat('fixture','manual')
const payload={
  db:{pool}, findByID:async ({collection}:{collection:string}) => collection==='users'
    ? {id:1,roles:['editor'],tenants:[{tenant:1}]} : {id:1},
  find:async ({collection,where}:{collection:string;where?:{and?:Array<{id?:{equals:number}}>}}) => collection==='tenants' ? {docs:[{id:1}]} :
    {docs:[...mediaFiles].filter(([id])=>id===where?.and?.[0]?.id?.equals).map(([id,filename])=>({id,filename,mimeType:'video/mp4'}))},
} as unknown as Payload
const mediaFiles=new Map<number,string>([[1,'fixture.mp4'],[2,'mixed.mp4'],[3,'mixed.mp4']])
let scenario='normal', submissions=0, publishes=0, identityCalls=0, instagramCreates=0, domesticAiRequests=0, domesticBridgeCalls=0
let workerMode='manual', platformReady=true, sauUnavailable=false
let resume:(()=>void)|undefined
const fakeSau:typeof runSauBridge=async (request,verify,stage) => {
  if (request.platform==='kuaishou' || request.platform==='xiaohongshu') {
    const python=process.env.SOCIAL_TEST_PYTHON
    if (!python || !path.isAbsolute(python)) throw Error('Isolated Python browser required')
    const {stdout}=await promisify(execFile)(python,[path.join(process.cwd(),'tests/fixtures/social-manual/domestic-bridge.py'),JSON.stringify(request)],
      {timeout:90000,maxBuffer:1024*1024}).catch(error => {
        console.error('Isolated domestic bridge failed:',String(error.stderr || error.message).slice(-2000))
        throw error
      })
    const stages:Record<string,string> = {
      'NOVASITE_SOCIAL_STAGE=upload':'上传视频',
      'NOVASITE_SOCIAL_STAGE=handoff':'等待本人在平台窗口确认发布',
      'NOVASITE_SOCIAL_STAGE=handoff-ai':'等待本人核对 AI 声明并确认发布',
    }
    for (const line of stdout.split('\n')) if (stages[line]) await stage?.(stages[line])
    const result=stdout.split('\n').find(line=>line.startsWith('NOVASITE_SOCIAL_RESULT='))
    if (!result) throw Error('Missing isolated browser result')
    domesticBridgeCalls++
    if (request.action==='publish' && request.aiGenerated) domesticAiRequests++
    return JSON.parse(result.slice('NOVASITE_SOCIAL_RESULT='.length))
  }
  if (request.action==='identity') {
    if (request.platform==='wechat') return {state:'connected',externalId:'channel123',nickname:'模拟 wechat'}
    identityCalls++
    return scenario==='expired' ? {state:'expired'} :
      {state:'connected',externalId:scenario==='mismatch' ? 'other' : 'fixture123',nickname:'模拟抖音账号'}
  }
  if (request.action!=='publish') throw Error('Unexpected bridge action')
  if (request.platform==='wechat') {
    await stage?.('上传视频')
    await stage?.('等待平台确认')
    if (scenario==='channels-post-verify') {
      await verify?.(true)
      await new Promise<void>(resolve=>{resume=resolve})
      await verify?.(false)
    }
    submissions++
    return {state:'unknown',reason:'请核对视频号作品状态'}
  }
  publishes++
  await stage?.('上传视频')
  if (scenario==='upload-failed') return {state:'failed',definitelyNotSubmitted:true,reason:'未点击发布，失败步骤：上传视频'}
  await stage?.('填写文案')
  if (scenario==='verify') {
    await verify?.(true)
    await new Promise<void>(resolve=>{resume=resolve})
    await verify?.(false)
  }
  await stage?.('等待平台确认')
  submissions++
  return {state:'unknown',reason:'已跳转作品管理，请核对作品状态'}
}
const publisher=createSocialPublisher(payload,undefined,fakeSau,true,true,true,true)
let busy=false
const interval=setInterval(async()=>{
  if (busy) return
  busy=true
  try {
    const ids=[...await pendingManualDouyinTargets(db),...await pendingManualPlatformTargets(db),
      ...await pendingManualPlatformTargets(db,'channels'),...await pendingManualPlatformTargets(db,'domestic')]
    for (let i=0;i<4 && ids.length;i++) {
      const started=await startSocialTarget(db,publisher,ids)
      if (!started) break
      void started.done.catch(error=>console.error(error))
    }
  } catch(error) { console.error(error) } finally { busy=false }
},150)
const heartbeat=setInterval(()=>void writeSocialHeartbeat('fixture','manual'),10000)
const server=createServer(async(req,res)=>{
  const send=(value:unknown,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(value))}
  try {
    const u=new URL(req.url || '/', 'http://127.0.0.1:4181')
    if (u.pathname==='/__test/video') {
      res.writeHead(200,{'content-type':'video/mp4'});res.end(mixedBytes);return
    }
    if (/^\/api\/workspace\/fixture-[ab]\/media$/.test(u.pathname) && req.method==='GET') {
      const query=(u.searchParams.get('query') || '').trim()
      const docs=(u.pathname.includes('fixture-a') ? [{id:3,filename:'公司园林视频.mp4',url:'/__test/video'}] : []).filter(m=>m.filename.includes(query))
      return send({docs,hasNextPage:false,page:1})
    }
    if (u.pathname==='/api/workspace/fixture-a/media' && req.method==='POST') {
      const chunks:Buffer[]=[]
      for await (const chunk of req) {chunks.push(Buffer.from(chunk)); if(chunks.reduce((n,c)=>n+c.length,0)>2000000) throw Error('too large')}
      const form=await new Request('http://127.0.0.1:4181/upload',{method:'POST',headers:{'content-type':String(req.headers['content-type'])},body:Buffer.concat(chunks)}).formData()
      const file=form.get('file')
      if (!(file instanceof File) || !file.type.startsWith('video/')) throw Error('video required')
      const id=mediaFiles.size+1, name='upload-'+id+'.mp4'
      await writeFile(path.join(process.env.MEDIA_PRIVATE_DIRECTORY!,name),Buffer.from(await file.arrayBuffer()))
      mediaFiles.set(id,name)
      return send({media:{id}},201)
    }
    let raw=''
    for await (const chunk of req) {raw+=chunk;if(raw.length>20000) throw Error('body too large')}
    const body=raw ? JSON.parse(raw) : {}
    if (u.pathname==='/__test/control' && req.method==='POST') {
      if (body.scenario) scenario=String(body.scenario)
      if (typeof body.enabled==='boolean') process.env.SOCIAL_DOUYIN_PUBLISH_ENABLED=String(body.enabled)
      if (['manual','scheduled','offline','approved'].includes(body.workerMode)) workerMode=body.workerMode
      if (typeof body.platformReady==='boolean') platformReady=body.platformReady
      if (typeof body.sauUnavailable==='boolean') sauUnavailable=body.sauUnavailable
      if (body.resume) {resume?.();resume=undefined}
      return send({ok:true})
    }
    if (u.pathname==='/__test/state') {
      const targets=await pool.query(`SELECT t.id,t.tenant_id,t.state,t.error,t.attempts,a.platform
        FROM platform_social.targets t JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id ORDER BY t.updated_at`)
      return send({submissions,publishes,identityCalls,instagramCreates,domesticAiRequests,domesticBridgeCalls,targets:targets.rows})
    }
    if (u.pathname==='/__test/recover' && req.method==='POST') {
      await pool.query("UPDATE platform_social.targets SET state='running',lease_until=now()-interval '1 minute' WHERE id=$1",[body.id])
      await recoverInterruptedSocialTargets(db,[body.id]); return send({ok:true})
    }
    const m=u.pathname.match(/^\/api\/workspace\/(fixture-[ab])\/social$/)
    if (!m) return send({message:'Not found'},404)
    const tenant=m[1]==='fixture-a'?1:2
    if (req.method==='GET') {
      const section=u.searchParams.get('section')
      if (section==='accounts') return send({items:tenant===1?[{id:account,platform:'douyin',external_id:'fixture123',nickname:'模拟抖音账号',state:'connected'},...mixedAccounts]:[],
        integrityReady:true,worker:workerMode,douyinManualReady:workerMode==='manual' && process.env.SOCIAL_DOUYIN_PUBLISH_ENABLED==='true',
        metaManualReady:platformReady && ['manual','scheduled'].includes(workerMode),
        channelsManualReady:platformReady && ['manual','scheduled'].includes(workerMode),instagramMediaConfigured:!sauUnavailable,
        domesticManualReady:platformReady && ['manual','scheduled'].includes(workerMode),
        metaConfigured:true,sauSetupIssues:sauUnavailable?['检查社媒连接器的 Python 环境和配置是否已安装']:[]})
      if (section==='assets') {
        const registered=await pool.query('SELECT id FROM platform_social.assets WHERE tenant_id=$1 AND media_id=3 AND deleted_at IS NULL',[tenant])
        return send({items:tenant===1?[{id:asset,filename:'园林示例.mp4',url:'/tests/fixtures/social-manual/sample.mp4'},
          {id:mixedAsset,filename:'多平台示例.mp4',url:'/__test/video'},
          ...registered.rows.map(r=>({id:r.id,filename:'公司园林视频.mp4',url:'/__test/video'}))]:[]})
      }
      if (section==='clips') return send({items:[]})
      if (section==='review') {
        const result=await pool.query(`SELECT p.caption,s.media_id,s.file_bytes,s.file_sha256,
          (SELECT max(e.created_at) FROM platform_social.events e WHERE e.tenant_id=t.tenant_id
            AND e.target_id=t.id AND e.event='submit_intent') AS submitted_at
          FROM platform_social.targets t JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
          JOIN platform_social.assets s ON s.tenant_id=p.tenant_id AND s.id=p.asset_id
          WHERE t.tenant_id=$1 AND t.id=$2 AND t.state='unknown'`,[tenant,u.searchParams.get('target')])
        const row=result.rows[0]
        if (!row) return send({message:'记录不存在'},404)
        const filename=mediaFiles.get(row.media_id)
        let url=null
        if (filename) {
          try {
            await verifyAssetVersion(filename,row)
            url=row.media_id===1?'/tests/fixtures/social-manual/sample.mp4':'/__test/video'
          } catch { /* Changed fixture media is not the original. */ }
        }
        return send({caption:row.caption,submittedAt:row.submitted_at,url})
      }
      if (section==='plans') return send({items:await listSocialPlans(db,tenant)})
      if (section==='records') return send({items:(await pool.query(`SELECT t.*,p.name,a.platform,a.nickname,a.external_id,
        (t.state='published' AND EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id
          AND e.target_id=t.id AND e.event='manual_verified_published')) AS manually_confirmed,
        (t.state='failed' AND p.state IN ('enabled','completed') AND a.state='connected') AS can_retry FROM platform_social.targets t
        JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
        JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
        WHERE t.tenant_id=$1 AND ($2::uuid IS NULL OR p.id=$2) ORDER BY t.updated_at DESC`,[tenant,u.searchParams.get('plan')])).rows})
      return send({items:[]})
    }
    if (req.method==='POST' && ['start-douyin-plan','retry-douyin'].includes(body.action)) {
      if (body.confirmed!==true || process.env.SOCIAL_DOUYIN_PUBLISH_ENABLED!=='true') throw Error('发布未启用')
      return send(await requestManualDouyin(db,tenant,1,body.action==='start-douyin-plan'
        ? {kind:'draft',planId:body.id} : {kind:'retry',targetId:body.id}))
    }
    if (req.method==='POST' && ['start-meta-plan','start-channels-plan','start-domestic-plan'].includes(body.action)) {
      if (body.confirmed!==true) throw Error('需要确认')
      return send(await requestManualPlatform(db,tenant,1,{kind:'draft',planId:body.id},
        body.action==='start-meta-plan'?'meta':body.action==='start-domestic-plan'?'domestic':'channels'))
    }
    if (req.method==='POST' && ['retry-meta','retry-channels','retry-domestic'].includes(body.action)) {
      if (body.confirmed!==true) return send({message:'需要确认'},409)
      return send(await requestManualPlatform(db,tenant,1,{kind:'retry',targetId:body.id,
        skipOptionalAiDeclaration:body.skipOptionalAiDeclaration===true},
        body.action==='retry-meta'?'meta':body.action==='retry-domestic'?'domestic':'channels'))
    }
    if (req.method==='POST' && ['resolve-douyin','resolve-meta','resolve-channels','resolve-domestic'].includes(body.action)) {
      const target=await pool.query(`SELECT a.platform FROM platform_social.targets t JOIN platform_social.accounts a
        ON a.tenant_id=t.tenant_id AND a.id=t.account_id WHERE t.tenant_id=$1 AND t.id=$2`,[tenant,body.id])
      const platform=target.rows[0]?.platform
      if (!platform) throw Error('记录不存在')
      await resolveManualPublication(db,tenant,body.id,1,body.outcome,body.url,body.confirmed,platform)
      return send({ok:true})
    }
    if (req.method==='POST' && body.action==='register-asset' && tenant===1) {
      const name=mediaFiles.get(Number(body.mediaId))
      if (!name) throw Error('素材不存在')
      const file=path.join(process.env.MEDIA_PRIVATE_DIRECTORY!,name), bytes=await readFile(file)
      return send({id:await registerSocialAsset(db,tenant,Number(body.mediaId),null,null,await socialFileHash(file),bytes.length)},201)
    }
    if (req.method==='POST' && body.action==='check-domestic-video') {
      const accounts=await pool.query(`SELECT id,platform FROM platform_social.accounts WHERE tenant_id=$1
        AND id=ANY($2::uuid[]) AND state='connected' AND platform IN ('douyin','wechat','kuaishou','xiaohongshu')`,
        [tenant,body.accountIds])
      const asset=await pool.query('SELECT * FROM platform_social.assets WHERE tenant_id=$1 AND id=$2 AND deleted_at IS NULL',
        [tenant,body.assetId])
      if (!accounts.rowCount || accounts.rowCount!==body.accountIds.length || !asset.rowCount)
        return send({message:'账号或素材不可用'},409)
      const filename=mediaFiles.get(asset.rows[0].media_id)
      if (!filename) return send({message:'视频不存在'},404)
      const file=await verifyAssetVersion(filename,asset.rows[0])
      const probe=await probeSocialVideo(file.file)
      validateSocialVideo(probe,[],body.caption)
      return send({items:accounts.rows.map(a=>({...a,issue:socialVideoIssue(probe,a.platform,body.caption,body.aiGenerated===true)||null}))})
    }
    if (req.method==='POST' && body.action==='create-plan') {
      const source=await pool.query('SELECT * FROM platform_social.assets WHERE tenant_id=$1 AND id=$2',[tenant,body.assetId])
      if (!source.rowCount) throw Error('视频或账号不属于当前公司')
      const filename=mediaFiles.get(source.rows[0].media_id)
      if (!filename) throw Error('视频不存在')
      const file=await verifyAssetVersion(filename,source.rows[0])
      const accounts=await pool.query('SELECT platform FROM platform_social.accounts WHERE tenant_id=$1 AND id=ANY($2::uuid[])',[tenant,body.accountIds])
      validateSocialVideo(await probeSocialVideo(file.file),accounts.rows.map(a=>a.platform),body.caption)

      const id=await createSocialPlan(db,{tenantId:tenant,actorId:1,requestKey:body.requestKey,name:body.name,caption:body.caption,
        assetId:body.assetId,accountIds:body.accountIds,publishAt:new Date(body.publishAt),enabled:body.enabled,
        immediate:body.immediate,aiGenerated:body.aiGenerated,
        approveDouyin:body.confirmedDouyin===true && process.env.SOCIAL_DOUYIN_PUBLISH_ENABLED==='true',
        approveMeta:body.confirmedMeta===true,approveChannels:body.confirmedChannels===true,approveDomestic:body.confirmedDomestic===true})
      return send({id},201)
    }
    return send({message:'Unsupported fixture action'},400)
  } catch(error) {return send({message:error instanceof Error?error.message:'Test failed'},422)}
})
server.listen(4181,'127.0.0.1',()=>console.log('Isolated social manual test host 4181'))
process.on('SIGTERM',()=>{
  clearInterval(interval);clearInterval(heartbeat)
  server.close(()=>void pool.end().then(()=>rm(dir,{recursive:true,force:true})).then(()=>process.exit()))
})
