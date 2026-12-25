import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { socialRecordsSQL } from '../src/platform/social/records-query'
import pg from 'pg'
import { pendingManualPlatformTargets, requestManualPlatform, recoverManualPlatformIds, markMissedManualPlatformTargets, hasDomesticAutoSubmitConfirmation } from '../src/platform/social/manual-platform'
import { pendingManualDouyinTargets, requestManualDouyin } from '../src/platform/social/manual-douyin'
import { runSocialTargetOnce, startSocialTarget, recoverInterruptedSocialTargets } from '../src/platform/social/scheduler'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { createSocialPlan, deleteSocialAsset, cancelSocialPlan, setSocialPlanEnabled, retrySocialTarget, listSocialPlans, socialAccountSnapshot } from '../src/platform/social/plans'

const url = new URL(process.env.SOCIAL_TEST_DATABASE_URL || 'invalid:')
if (url.protocol !== 'postgres:' || url.hostname !== '127.0.0.1' || !['15439','15441'].includes(url.port) ||
    url.pathname !== '/novasite_social_test') throw new Error('Isolated test database required')
const pool = new pg.Pool({ connectionString:url.toString() })
const adapter = pool as unknown as PostgresAdapter['pool']
const account = randomUUID(), asset = randomUUID(), key = randomUUID()
const additional = [randomUUID(),randomUUID()]
const channelsAccount = randomUUID()
let channelsPlan:string | undefined
let mixedPlatformPlan:string | undefined
let metaScheduled:string | undefined
let metaPlan:string | undefined
let multi:string | undefined
let plan: string | undefined, immediatePlan: string | undefined, latePlan: string | undefined
try {
  await pool.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,1,'douyin','fixture','test','fixture','connected')",[account])
  await pool.query('INSERT INTO platform_social.assets(id,tenant_id,media_id) VALUES($1,1,1)',[asset])
  const input = {tenantId:1,actorId:1,requestKey:key,name:'测试计划',caption:'测试文案 #话题',
    assetId:asset,accountIds:[account],publishAt:new Date(),enabled:false}
  const youtubeAccount = randomUUID()
  let confirmationPlan:string|undefined
  try {
    await pool.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,1,'youtube','fixture-yt','test','fixture','connected')",[youtubeAccount])
    confirmationPlan = await createSocialPlan(adapter,{...input,requestKey:randomUUID(),accountIds:[account,youtubeAccount],
      enabled:true,immediate:true,youtubeMadeForKids:false})
    const focused = await listSocialPlans(adapter,1,undefined,200,confirmationPlan)
    assert.deepEqual(focused.map(p=>p.id),[confirmationPlan])
    assert.equal((await listSocialPlans(adapter,2,undefined,200,confirmationPlan)).length,0)
    const waiting = await pool.query(socialRecordsSQL,[1,confirmationPlan,null,null,null,null,true])
    assert.equal(waiting.rowCount,2)
    assert.ok(waiting.rows.every(r=>r.awaiting_manual_confirmation))
    await requestManualDouyin(adapter,1,1,{kind:'draft',planId:confirmationPlan})
    await requestManualPlatform(adapter,1,1,{kind:'draft',planId:confirmationPlan},'youtube')
    const confirmed = await pool.query(socialRecordsSQL,[1,confirmationPlan,null,null,null,null,true])
    assert.ok(confirmed.rows.every(r=>!r.awaiting_manual_confirmation))
    console.log('PASS 抖音和 YouTube 发布记录区分等待确认与已确认')
  } finally {
    if (confirmationPlan) {
      await pool.query('DELETE FROM platform_social.events WHERE target_id IN (SELECT id FROM platform_social.targets WHERE plan_id=$1)',[confirmationPlan])
      await pool.query('DELETE FROM platform_social.targets WHERE plan_id=$1',[confirmationPlan])
      await pool.query('DELETE FROM platform_social.plans WHERE id=$1',[confirmationPlan])
    }
    await pool.query('DELETE FROM platform_social.accounts WHERE id=$1',[youtubeAccount])
  }
  const unsupported = randomUUID()
  await pool.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,1,'wechat','pending:fixture','test','fixture','connected')",[unsupported])
  try {
    await assert.rejects(createSocialPlan(adapter,{...input,requestKey:randomUUID(),accountIds:[unsupported]}),/尚未完成发布接入/)
    await pool.query("UPDATE platform_social.accounts SET platform='instagram' WHERE id=$1",[unsupported])
    await assert.rejects(createSocialPlan(adapter,{...input,requestKey:randomUUID(),accountIds:[unsupported]}),/身份核实/)
  } finally { await pool.query('DELETE FROM platform_social.accounts WHERE id=$1',[unsupported]) }
  console.log('PASS unsupported platforms and pending identities rejected before creating a plan')
  const domesticAccounts = [randomUUID(),randomUUID()]
  let domesticPlan:string|undefined, domesticScheduled:string|undefined
  try {
    for (const [index,id] of domesticAccounts.entries())
      await pool.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,1,$2,$3,'fixture',$1::uuid::text,'connected')",
        [id,['kuaishou','xiaohongshu'][index],'fixture'+index])
    domesticPlan = await createSocialPlan(adapter,{...input,requestKey:randomUUID(),enabled:true,immediate:true,
      approveDomestic:true,approveDomesticSubmit:true,accountIds:domesticAccounts})
    const targets = (await pool.query('SELECT id FROM platform_social.targets WHERE plan_id=$1',[domesticPlan])).rows.map(r=>r.id)
    assert.equal(targets.length,2)
    for (const id of targets) {
      assert.equal(await hasDomesticAutoSubmitConfirmation(adapter,1,id,1),true)
      assert.equal(await hasDomesticAutoSubmitConfirmation(adapter,2,id,1),false)
      assert.equal(await hasDomesticAutoSubmitConfirmation(adapter,1,id,2),false)
    }
    const pending = await pendingManualPlatformTargets(adapter,'domestic')
    assert.ok(targets.every(id => pending.includes(id)))
    const metaPending = await pendingManualPlatformTargets(adapter,'meta')
    const channelsPending = await pendingManualPlatformTargets(adapter,'channels')
    assert.ok(targets.every(id => !metaPending.includes(id) && !channelsPending.includes(id)))
    await assert.rejects(requestManualPlatform(adapter,2,1,{kind:'draft',planId:domesticPlan},'domestic'))
    await assert.rejects(requestManualPlatform(adapter,1,1,{kind:'draft',planId:domesticPlan},'domestic'))
    domesticScheduled = await createSocialPlan(adapter,{...input,requestKey:randomUUID(),enabled:true,immediate:false,
      publishAt:new Date(Date.now()+3600000),approveDomestic:true,accountIds:domesticAccounts})
    const scheduledTargets = (await pool.query('SELECT id FROM platform_social.targets WHERE plan_id=$1',[domesticScheduled])).rows.map(r=>r.id)
    await assert.rejects(requestManualPlatform(adapter,1,1,{kind:'draft',planId:domesticScheduled},'domestic'),/到计划时间/)
    const beforeDue = await pendingManualPlatformTargets(adapter,'domestic')
    assert.ok(scheduledTargets.every(id => !beforeDue.includes(id)))
    await pool.query("UPDATE platform_social.plans SET publish_at=now()-interval '1 minute' WHERE id=$1",[domesticScheduled])
    await pool.query("UPDATE platform_social.targets SET next_at=now()-interval '1 minute' WHERE plan_id=$1",[domesticScheduled])
    const awaiting = await pool.query(socialRecordsSQL,[1,domesticScheduled,null,null,null,null,false])
    assert.equal(awaiting.rowCount,2)
    assert.ok(awaiting.rows.every(r => r.awaiting_domestic_confirmation && r.caption === null && r.asset_id === null))
    await requestManualPlatform(adapter,1,1,{kind:'draft',planId:domesticScheduled,autoSubmit:true},'domestic')
    const due = await pendingManualPlatformTargets(adapter,'domestic')
    assert.ok(scheduledTargets.every(id => due.includes(id)))
    const confirmed = await pool.query(socialRecordsSQL,[1,domesticScheduled,null,null,null,null,true])
    assert.ok(confirmed.rows.every(r => !r.awaiting_domestic_confirmation && r.caption === input.caption))
    assert.equal(await hasDomesticAutoSubmitConfirmation(adapter,1,scheduledTargets[0],1),true)
    await pool.query("INSERT INTO platform_social.events(tenant_id,target_id,event) VALUES(1,$1,'submit_intent')",[scheduledTargets[0]])
    assert.equal(await hasDomesticAutoSubmitConfirmation(adapter,1,scheduledTargets[0],1),false)
    console.log('PASS 国内辅助发布确认、重复确认及跨公司隔离')
  } finally {
    for (const id of [domesticPlan,domesticScheduled]) if (id) {
      await pool.query('DELETE FROM platform_social.events WHERE target_id IN (SELECT id FROM platform_social.targets WHERE plan_id=$1)',[id])
      await pool.query('DELETE FROM platform_social.targets WHERE plan_id=$1',[id])
      await pool.query('DELETE FROM platform_social.plans WHERE id=$1',[id])
    }
    await pool.query('DELETE FROM platform_social.accounts WHERE id=ANY($1::uuid[])',[domesticAccounts])
  }
  const ids = await Promise.all([createSocialPlan(adapter,input),createSocialPlan(adapter,input)])
  plan = ids[0]
  assert.equal(ids[0],ids[1])
  for (const changed of [{name:'改名'},{caption:'其他文案'},{enabled:true},{actorId:2},
    {aiGenerated:true},{approveDouyin:true},{immediate:true},{publishAt:new Date(input.publishAt.getTime()+60000)}])
    await assert.rejects(createSocialPlan(adapter,{...input,...changed}),/提交编号已用于/)
  assert.equal(await createSocialPlan(adapter,{...input}),plan)
  const snapshot = await pool.query(`SELECT e.event FROM platform_social.events e
    JOIN platform_social.targets t ON t.tenant_id=e.tenant_id AND t.id=e.target_id
    WHERE t.plan_id=$1 AND e.event LIKE 'account_snapshot:%'`,[plan])
  assert.deepEqual(snapshot.rows.map(r=>r.event),[socialAccountSnapshot('douyin','fixture')])
  await assert.rejects(createSocialPlan(adapter,{...input,tenantId:2,requestKey:randomUUID()}))
  await assert.rejects(deleteSocialAsset(adapter,1,asset),/测试计划/)
  await setSocialPlanEnabled(adapter,1,plan,true)
  const target = (await pool.query('SELECT id FROM platform_social.targets WHERE plan_id=$1',[plan])).rows[0].id
  await pool.query("UPDATE platform_social.targets SET state='unknown' WHERE id=$1",[target])
  await assert.rejects(cancelSocialPlan(adapter,1,plan))
  await assert.rejects(retrySocialTarget(adapter,1,target))
  // The original fixture's past schedule was marked completed on opening.
  // Model an enabled plan with an in-flight target for the close scenario.
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  await setSocialPlanEnabled(adapter,1,plan,false)
  assert.equal((await pool.query('SELECT state FROM platform_social.plans WHERE id=$1',[plan])).rows[0].state,'closed')
  assert.equal((await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[target])).rows[0].state,'unknown')
  await assert.rejects(setSocialPlanEnabled(adapter,1,plan,true),/等待核实/)
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  await pool.query("UPDATE platform_social.targets SET state='failed' WHERE id=$1",[target])
  await pool.query("UPDATE platform_social.plans SET state='completed' WHERE id=$1",[plan])
  await assert.rejects(retrySocialTarget(adapter,2,target))
  await retrySocialTarget(adapter,1,target)
  assert.equal((await pool.query('SELECT state FROM platform_social.plans WHERE id=$1',[plan])).rows[0].state,'enabled')
  await cancelSocialPlan(adapter,1,plan)
  immediatePlan = await createSocialPlan(adapter,{...input,requestKey:randomUUID(),immediate:true})
  await pool.query("UPDATE platform_social.plans SET publish_at=now()-interval '1 hour' WHERE id=$1",[immediatePlan])
  await setSocialPlanEnabled(adapter,1,immediatePlan,true)
  assert.equal((await pool.query("SELECT publish_at>now()-interval '1 minute' AS fresh FROM platform_social.plans WHERE id=$1",[immediatePlan])).rows[0].fresh,true)
  await cancelSocialPlan(adapter,1,immediatePlan)
  await assert.rejects(createSocialPlan(adapter,{...input,requestKey:randomUUID(),enabled:true,
    immediate:false,approveDouyin:true,publishAt:new Date(Date.now()-60000)}),/发布时间必须晚于当前时间/)
  latePlan = await createSocialPlan(adapter,{...input,requestKey:randomUUID(),publishAt:new Date(Date.now()-3600000)})
  assert.equal((await setSocialPlanEnabled(adapter,1,latePlan,true)).missed,1)
  const late = (await pool.query('SELECT id,state,error FROM platform_social.targets WHERE plan_id=$1',[latePlan])).rows[0]
  assert.equal(late.state,'failed')
  assert.match(late.error,/已错过/)
  await retrySocialTarget(adapter,1,late.id)
  await setSocialPlanEnabled(adapter,1,latePlan,false)
  const never = {publish:async () => { throw Error('closed plan must not be claimed') }}
  assert.equal(await runSocialTargetOnce(adapter,never,[late.id]),false)
  await pool.query("UPDATE platform_social.targets SET next_at=now()-interval '1 minute' WHERE id=$1",[late.id])
  assert.equal((await setSocialPlanEnabled(adapter,1,latePlan,true)).missed,1)
  assert.equal(await runSocialTargetOnce(adapter,never,[late.id]),false)
  console.log('PASS overdue draft, closed plan and late reopening require manual retry')
  for (const [index,accountId] of additional.entries())
    await pool.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,1,$2,'mock','mock','mock','connected')",[accountId,['facebook','instagram'][index]])
  multi = await createSocialPlan(adapter,{...input,requestKey:randomUUID(),enabled:true,immediate:true,approveMeta:true,accountIds:[account,...additional]})
  const targets = (await pool.query('SELECT id,account_id FROM platform_social.targets WHERE plan_id=$1',[multi])).rows
  const confirmed = await pendingManualPlatformTargets(adapter)
  if (targets.some(t => confirmed.includes(t.id) !== additional.includes(t.account_id))) {
    const diagnostics = await pool.query(`SELECT t.id,t.next_at,now() AS db_now,a.platform,e.event,e.actor_id,e.created_at
      FROM platform_social.targets t JOIN platform_social.accounts a ON a.id=t.account_id
      JOIN platform_social.events e ON e.target_id=t.id WHERE t.plan_id=$1`,[multi])
    throw new Error(JSON.stringify({targets,confirmed,diagnostics:diagnostics.rows}))
  }
  const targetIds = targets.map(row=>row.id)
  const failed = targets.find(row=>row.account_id===additional[1]).id
  const calls:string[]=[]
  const mock = {publish:async ({targetId}:{targetId:string}) => {
    calls.push(targetId)
    return targetId === failed && calls.filter(x=>x===failed).length===1
      ? {state:'failed' as const,reason:'fixture',definitelyNotSubmitted:true,retryable:false}
      : {state:'published' as const}
  }}
  let started = 0, overlapped = false
  let release!:() => void
  const allStarted = new Promise<void>(resolve => { release = resolve })
  const timeout = setTimeout(release,5000)
  try {
    const concurrent = {publish:async (input:Parameters<typeof mock.publish>[0]) => {
      started++
      if (started === 3) { overlapped = true; release() }
      await allStarted
      return mock.publish(input)
    }}
    const jobs:Array<Promise<void>> = []
    for (let i=0;i<3;i++) {
      const started = await startSocialTarget(adapter,concurrent,targetIds)
      assert.ok(started)
      jobs.push(started.done)
    }
    await Promise.all(jobs)
    assert.equal(started,3)
    assert.equal(overlapped,true,'all platforms must start before any finishes')
  } finally { clearTimeout(timeout) }
  assert.equal(new Set(calls).size,3)
  await assert.rejects(retrySocialTarget(adapter,1,targetIds.find(id=>id!==failed)))
  await retrySocialTarget(adapter,1,failed)
  assert.equal(await runSocialTargetOnce(adapter,mock,targetIds),true)
  assert.equal(calls[3],failed)
  assert.equal(await runSocialTargetOnce(adapter,mock,targetIds),false)
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM platform_social.targets WHERE plan_id=$1 AND state='published'",[multi])).rows[0].n,3)
  console.log('PASS three platforms, two successes never replayed, only one failed target retried')
  metaScheduled = await createSocialPlan(adapter,{...input,requestKey:randomUUID(),enabled:true,
    immediate:false,publishAt:new Date(Date.now()+3600000),approveMeta:true,accountIds:additional})
  const scheduledTargets = (await pool.query('SELECT id FROM platform_social.targets WHERE plan_id=$1',[metaScheduled])).rows.map(r=>r.id)
  assert.equal(scheduledTargets.length,2)
  await setSocialPlanEnabled(adapter,1,metaScheduled,false)
  await pool.query("UPDATE platform_social.targets SET next_at=now() WHERE plan_id=$1",[metaScheduled])
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[metaScheduled])
  const afterClose = await pendingManualPlatformTargets(adapter)
  for (const id of scheduledTargets) assert.equal(afterClose.includes(id),false,'closed approval must be invalid')
  await pool.query("UPDATE platform_social.plans SET state='closed' WHERE id=$1",[metaScheduled])
  await pool.query("UPDATE platform_social.targets SET next_at=(SELECT publish_at FROM platform_social.plans WHERE id=$1) WHERE plan_id=$1",[metaScheduled])
  await requestManualPlatform(adapter,1,1,{kind:'draft',planId:metaScheduled})
  for (const id of scheduledTargets) assert.equal((await pendingManualPlatformTargets(adapter)).includes(id),false)
  await pool.query("UPDATE platform_social.events SET created_at=now()-interval '2 hours' WHERE target_id=ANY($1::uuid[]) AND event='meta_publish_requested'",[scheduledTargets])
  await pool.query("UPDATE platform_social.plans SET publish_at=now()-interval '1 minute' WHERE id=$1",[metaScheduled])
  await pool.query("UPDATE platform_social.targets SET next_at=(SELECT publish_at FROM platform_social.plans WHERE id=$1) WHERE plan_id=$1",[metaScheduled])
  const due = await pendingManualPlatformTargets(adapter)
  for (const id of scheduledTargets) assert.ok(due.includes(id))
  await pool.query("UPDATE platform_social.plans SET publish_at=now()-interval '10 minutes' WHERE id=$1",[metaScheduled])
  await pool.query("UPDATE platform_social.targets SET next_at=(SELECT publish_at FROM platform_social.plans WHERE id=$1) WHERE plan_id=$1",[metaScheduled])
  await markMissedManualPlatformTargets(adapter)
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM platform_social.targets WHERE plan_id=$1 AND state='failed'",[metaScheduled])).rows[0].n,2)
  console.log('PASS scheduled Meta remains pending until due; missed targets require manual retry')
  metaPlan = await createSocialPlan(adapter,{...input,requestKey:randomUUID(),immediate:true,accountIds:[additional[0]]})
  const metaTarget = (await pool.query('SELECT id FROM platform_social.targets WHERE plan_id=$1',[metaPlan])).rows[0].id
  assert.equal((await listSocialPlans(adapter,1)).find(p=>p.id===metaPlan)?.manual_meta_start,true)
  await assert.rejects(requestManualPlatform(adapter,2,1,{kind:'draft',planId:metaPlan}))
  await requestManualPlatform(adapter,1,1,{kind:'draft',planId:metaPlan})
  await assert.rejects(requestManualPlatform(adapter,1,1,{kind:'draft',planId:metaPlan}))
  assert.ok((await pendingManualPlatformTargets(adapter)).includes(metaTarget))
  await pool.query("UPDATE platform_social.targets SET state='failed' WHERE id=$1",[metaTarget])
  await pool.query("UPDATE platform_social.plans SET state='completed' WHERE id=$1",[metaPlan])
  await requestManualPlatform(adapter,1,1,{kind:'retry',targetId:metaTarget})
  assert.ok((await pendingManualPlatformTargets(adapter)).includes(metaTarget))
  await pool.query("UPDATE platform_social.targets SET state='running',lease_until=now()-interval '1 minute' WHERE id=$1",[metaTarget])
  const interruptedMeta = await recoverManualPlatformIds(adapter)
  assert.ok(interruptedMeta.includes(metaTarget))
  await recoverInterruptedSocialTargets(adapter,[metaTarget])
  await assert.rejects(requestManualPlatform(adapter,1,1,{kind:'retry',targetId:metaTarget}))
  assert.equal((await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[metaTarget])).rows[0].state,'unknown')
  await pool.query('DELETE FROM platform_social.events WHERE target_id=$1',[metaTarget])
  await pool.query('DELETE FROM platform_social.targets WHERE id=$1',[metaTarget])
  await pool.query('DELETE FROM platform_social.plans WHERE id=$1',[metaPlan])
  metaPlan = undefined
  console.log('PASS Meta draft confirmation, duplicate prevention, failed retry and interrupted quarantine')
  await pool.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,1,'wechat','channel123','测试视频号','fixture','connected')",[channelsAccount])
  channelsPlan = await createSocialPlan(adapter,{...input,requestKey:randomUUID(),immediate:false,
    publishAt:new Date(Date.now()+3600000),accountIds:[channelsAccount]})
  const channelTarget = (await pool.query('SELECT id FROM platform_social.targets WHERE plan_id=$1',[channelsPlan])).rows[0].id
  assert.equal((await listSocialPlans(adapter,1)).find(p=>p.id===channelsPlan)?.manual_channels_start,true)
  await assert.rejects(requestManualPlatform(adapter,1,1,{kind:'draft',planId:channelsPlan}))
  await requestManualPlatform(adapter,1,1,{kind:'draft',planId:channelsPlan},'channels')
  assert.equal((await pendingManualPlatformTargets(adapter,'channels')).includes(channelTarget),false)
  assert.equal((await pendingManualPlatformTargets(adapter)).includes(channelTarget),false)
  await assert.rejects(requestManualPlatform(adapter,1,1,{kind:'draft',planId:channelsPlan},'channels'))
  await pool.query("UPDATE platform_social.targets SET state='unknown' WHERE id=$1",[channelTarget])
  await assert.rejects(requestManualPlatform(adapter,1,1,{kind:'retry',targetId:channelTarget},'channels'))
  await pool.query('DELETE FROM platform_social.events WHERE target_id=$1',[channelTarget])
  await pool.query('DELETE FROM platform_social.targets WHERE id=$1',[channelTarget])
  await pool.query('DELETE FROM platform_social.plans WHERE id=$1',[channelsPlan])
  channelsPlan = undefined
  console.log('PASS 视频号定时确认、平台隔离、重复确认和待核实保护')
  // A schedule saved while the worker was unavailable must be recoverable
  // through explicit confirmation, without starting any other platform.
  const overduePlan = await createSocialPlan(adapter,{...input,requestKey:randomUUID(),enabled:true,
    immediate:false,publishAt:new Date(Date.now()+3600000),accountIds:[additional[0],channelsAccount]})
  await pool.query("UPDATE platform_social.plans SET publish_at=now()-interval '1 hour' WHERE id=$1",[overduePlan])
  await pool.query("UPDATE platform_social.targets SET next_at=now()-interval '1 hour' WHERE plan_id=$1",[overduePlan])
  const overdueTargets = (await pool.query(`SELECT t.id,a.platform FROM platform_social.targets t
    JOIN platform_social.accounts a ON a.id=t.account_id WHERE t.plan_id=$1`,[overduePlan])).rows
  const overdueMeta = overdueTargets.find(t=>t.platform==='facebook').id
  const overdueChannel = overdueTargets.find(t=>t.platform==='wechat').id
  assert.equal((await pendingManualPlatformTargets(adapter)).includes(overdueMeta),false)
  await requestManualPlatform(adapter,1,1,{kind:'draft',planId:overduePlan})
  assert.ok((await pendingManualPlatformTargets(adapter)).includes(overdueMeta))
  assert.equal((await pendingManualPlatformTargets(adapter,'channels')).includes(overdueChannel),false)
  await assert.rejects(requestManualPlatform(adapter,1,1,{kind:'draft',planId:overduePlan}))
  await requestManualPlatform(adapter,1,1,{kind:'draft',planId:overduePlan},'channels')
  assert.ok((await pendingManualPlatformTargets(adapter,'channels')).includes(overdueChannel))
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM platform_social.events WHERE target_id=ANY($1::uuid[]) AND event='schedule_catchup_requested'",
    [[overdueMeta,overdueChannel]])).rows[0].n,2)
  assert.equal((await pool.query("SELECT publish_at<now()-interval '59 minutes' AS original FROM platform_social.plans WHERE id=$1",
    [overduePlan])).rows[0].original,true)
  await cancelSocialPlan(adapter,1,overduePlan)
  await pool.query('DELETE FROM platform_social.events WHERE target_id=ANY($1::uuid[])',[[overdueMeta,overdueChannel]])
  await pool.query('DELETE FROM platform_social.targets WHERE plan_id=$1',[overduePlan])
  await pool.query('DELETE FROM platform_social.plans WHERE id=$1',[overduePlan])
  console.log('PASS overdue unconfirmed schedules require separate explicit catch-up per platform')
  const douyinScheduled = await createSocialPlan(adapter,{...input,requestKey:randomUUID(),enabled:true,
    immediate:false,publishAt:new Date(Date.now()+3600000),accountIds:[account,additional[0]]})
  const douyinScheduledTargets = (await pool.query(`SELECT t.id,a.platform FROM platform_social.targets t
    JOIN platform_social.accounts a ON a.id=t.account_id WHERE t.plan_id=$1`,[douyinScheduled])).rows
  const scheduledDouyin = douyinScheduledTargets.find(t=>t.platform==='douyin').id
  const scheduledFacebook = douyinScheduledTargets.find(t=>t.platform==='facebook').id
  assert.equal((await listSocialPlans(adapter,1)).find(p=>p.id===douyinScheduled)?.manual_douyin_start,false)
  await assert.rejects(requestManualDouyin(adapter,1,1,{kind:'draft',planId:douyinScheduled}))
  await pool.query("UPDATE platform_social.plans SET publish_at=now()-interval '1 minute' WHERE id=$1",[douyinScheduled])
  await pool.query("UPDATE platform_social.targets SET next_at=now()-interval '1 minute' WHERE plan_id=$1",[douyinScheduled])
  assert.equal((await listSocialPlans(adapter,1)).find(p=>p.id===douyinScheduled)?.manual_douyin_start,true)
  assert.equal((await pendingManualDouyinTargets(adapter)).includes(scheduledDouyin),false)
  await requestManualDouyin(adapter,1,1,{kind:'draft',planId:douyinScheduled})
  assert.ok((await pendingManualDouyinTargets(adapter)).includes(scheduledDouyin))
  assert.equal((await pendingManualPlatformTargets(adapter)).includes(scheduledFacebook),false)
  await assert.rejects(requestManualDouyin(adapter,1,1,{kind:'draft',planId:douyinScheduled}))
  assert.equal((await pool.query("SELECT publish_at<now() AS original FROM platform_social.plans WHERE id=$1",[douyinScheduled])).rows[0].original,true)
  await cancelSocialPlan(adapter,1,douyinScheduled)
  await pool.query('DELETE FROM platform_social.events WHERE target_id=ANY($1::uuid[])',[[scheduledDouyin,scheduledFacebook]])
  await pool.query('DELETE FROM platform_social.targets WHERE plan_id=$1',[douyinScheduled])
  await pool.query('DELETE FROM platform_social.plans WHERE id=$1',[douyinScheduled])
  console.log('PASS scheduled Douyin requires due-time manual confirmation; other platforms remain unconfirmed')
  mixedPlatformPlan = await createSocialPlan(adapter,{...input,requestKey:randomUUID(),immediate:true,
    accountIds:[additional[0],channelsAccount,account]})
  const mixedTargets = (await pool.query(`SELECT t.id,a.platform FROM platform_social.targets t
    JOIN platform_social.accounts a ON a.id=t.account_id WHERE t.plan_id=$1`,[mixedPlatformPlan])).rows
  const mixedPlan = (await listSocialPlans(adapter,1)).find(p=>p.id===mixedPlatformPlan)
  assert.equal(mixedPlan?.manual_meta_start,true)
  assert.equal(mixedPlan?.manual_channels_start,true)
  assert.equal(mixedPlan?.manual_douyin_start,true)
  await requestManualPlatform(adapter,1,1,{kind:'draft',planId:mixedPlatformPlan},'channels')
  assert.ok((await pendingManualPlatformTargets(adapter,'channels')).includes(mixedTargets.find(t=>t.platform==='wechat').id))
  assert.equal((await pendingManualPlatformTargets(adapter)).includes(mixedTargets.find(t=>t.platform==='facebook').id),false)
  await requestManualPlatform(adapter,1,1,{kind:'draft',planId:mixedPlatformPlan},'meta')
  assert.ok((await pendingManualPlatformTargets(adapter)).includes(mixedTargets.find(t=>t.platform==='facebook').id))
  const mixedDouyin = mixedTargets.find(t=>t.platform==='douyin').id
  assert.equal((await pendingManualDouyinTargets(adapter)).includes(mixedDouyin),false)
  await requestManualDouyin(adapter,1,1,{kind:'draft',planId:mixedPlatformPlan})
  assert.ok((await pendingManualDouyinTargets(adapter)).includes(mixedDouyin))
  await setSocialPlanEnabled(adapter,1,mixedPlatformPlan,false)
  assert.equal((await pendingManualDouyinTargets(adapter)).includes(mixedDouyin),false)
  assert.equal((await pendingManualPlatformTargets(adapter)).includes(mixedTargets.find(t=>t.platform==='facebook').id),false)
  assert.equal((await pendingManualPlatformTargets(adapter,'channels')).includes(mixedTargets.find(t=>t.platform==='wechat').id),false)
  const closed = (await listSocialPlans(adapter,1)).find(p=>p.id===mixedPlatformPlan)
  assert.equal(closed?.manual_douyin_start,true)
  assert.equal(closed?.manual_meta_start,true)
  assert.equal(closed?.manual_channels_start,true)
  await requestManualPlatform(adapter,1,1,{kind:'draft',planId:mixedPlatformPlan},'channels')
  await requestManualPlatform(adapter,1,1,{kind:'draft',planId:mixedPlatformPlan})
  await requestManualDouyin(adapter,1,1,{kind:'draft',planId:mixedPlatformPlan})
  assert.ok((await pendingManualDouyinTargets(adapter)).includes(mixedDouyin))
  console.log('PASS 混合计划按平台分别确认，未确认目标不会被领取')
  await pool.query('DELETE FROM platform_social.events WHERE target_id IN (SELECT id FROM platform_social.targets WHERE plan_id=$1)',[mixedPlatformPlan])
  await pool.query('DELETE FROM platform_social.targets WHERE plan_id=$1',[mixedPlatformPlan])
  await pool.query('DELETE FROM platform_social.plans WHERE id=$1',[mixedPlatformPlan])
  mixedPlatformPlan = undefined
  const retryAsset=randomUUID()
  let retryPlan:string|undefined
  await pool.query('INSERT INTO platform_social.assets(id,tenant_id,media_id) VALUES($1,1,999)',[retryAsset])
  try {
    retryPlan=await createSocialPlan(adapter,{...input,requestKey:randomUUID(),assetId:retryAsset,
      name:'待补发计划',enabled:true,immediate:true})
    await pool.query("UPDATE platform_social.plans SET state='completed' WHERE id=$1",[retryPlan])
    await pool.query("UPDATE platform_social.targets SET state='failed' WHERE plan_id=$1",[retryPlan])
    const retryTarget=(await pool.query('SELECT id FROM platform_social.targets WHERE plan_id=$1',[retryPlan])).rows[0].id
    await assert.rejects(deleteSocialAsset(adapter,1,retryAsset),/待补发计划/)
    await cancelSocialPlan(adapter,1,retryPlan)
    await assert.rejects(retrySocialTarget(adapter,1,retryTarget))
    await deleteSocialAsset(adapter,1,retryAsset)
    assert.equal((await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[retryTarget])).rows[0].state,'failed')
    console.log('PASS failed completed plan protects media until cancellation; history retained and retry blocked')
  } finally {
    if (retryPlan) {
      await pool.query('DELETE FROM platform_social.events WHERE target_id IN (SELECT id FROM platform_social.targets WHERE plan_id=$1)',[retryPlan])
      await pool.query('DELETE FROM platform_social.targets WHERE plan_id=$1',[retryPlan])
      await pool.query('DELETE FROM platform_social.plans WHERE id=$1',[retryPlan])
    }
    await pool.query('DELETE FROM platform_social.assets WHERE id=$1',[retryAsset])
  }
  const finishedFailures=await pool.query(`SELECT p.id FROM platform_social.plans p
    WHERE p.tenant_id=1 AND p.asset_id=$1 AND p.state='completed' AND EXISTS (
      SELECT 1 FROM platform_social.targets t WHERE t.tenant_id=p.tenant_id AND t.plan_id=p.id AND t.state='failed')`,[asset])
  for (const row of finishedFailures.rows) await cancelSocialPlan(adapter,1,row.id)
  await deleteSocialAsset(adapter,1,asset)
  assert.ok((await pool.query('SELECT deleted_at FROM platform_social.assets WHERE id=$1',[asset])).rows[0].deleted_at)
  console.log('PASS idempotent creation, tenant isolation, reference protection, unknown quarantine, scoped retry, cancel and soft delete')
} finally {
  for (const id of [plan,immediatePlan,latePlan,multi,metaPlan,metaScheduled,channelsPlan,mixedPlatformPlan]) if (id) {
    await pool.query('DELETE FROM platform_social.events WHERE target_id IN (SELECT id FROM platform_social.targets WHERE plan_id=$1)',[id])
    await pool.query('DELETE FROM platform_social.targets WHERE plan_id=$1',[id])
    await pool.query('DELETE FROM platform_social.plans WHERE id=$1',[id])
  }
  await pool.query('DELETE FROM platform_social.assets WHERE id=$1',[asset])
  await pool.query('DELETE FROM platform_social.accounts WHERE id=ANY($1::uuid[])',[[account,...additional,channelsAccount]])
  await pool.end()
}
