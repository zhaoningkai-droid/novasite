import { socialHistory } from '../src/platform/social/history'
import { retrySocialTarget } from '../src/platform/social/plans'
import { resolveManualDouyin } from '../src/platform/social/reconcile'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { claimSocialTarget, finishSocialTarget, recoverInterruptedSocialTargets, runSocialTargetOnce } from '../src/platform/social/scheduler'

const url = new URL(process.env.SOCIAL_TEST_DATABASE_URL || 'invalid:')
if (url.protocol !== 'postgres:' || url.hostname !== '127.0.0.1' ||
    url.port !== '15439' || url.pathname !== '/novasite_social_test') {
  throw new Error('Only the isolated social test database on 127.0.0.1:15439 is allowed.')
}
const pool = new pg.Pool({ connectionString: url.toString() })
const adapterPool = pool as unknown as PostgresAdapter['pool']
const asset = randomUUID(), account = randomUUID(), plan = randomUUID(), target = randomUUID()
try {
  await pool.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,1,'douyin','fixture','test','fixture','connected')",[account])
  await pool.query('INSERT INTO platform_social.assets(id,tenant_id,media_id) VALUES($1,1,1)',[asset])
  await pool.query("INSERT INTO platform_social.plans(id,tenant_id,request_key,name,caption,asset_id,publish_at,state,actor_id) VALUES($1,1,$2,'test','test',$3,now(),'enabled',1)",[plan,randomUUID(),asset])
  await pool.query("INSERT INTO platform_social.targets(id,tenant_id,plan_id,account_id,state,next_at) VALUES($1,1,$2,$3,'waiting',now())",[target,plan,account])
  await assert.rejects(pool.query("INSERT INTO platform_social.targets(id,tenant_id,plan_id,account_id,state,next_at) VALUES($1,2,$2,$3,'waiting',now())",[randomUUID(),plan,account]))
  assert.equal(await claimSocialTarget(adapterPool,randomUUID(),[randomUUID()]),undefined)
  const workers = [randomUUID(), randomUUID()]
  const claims = await Promise.all(workers.map(w => claimSocialTarget(adapterPool,w)))
  assert.equal(claims.filter(Boolean).length,1)
  const worker = workers[claims.findIndex(Boolean)]
  assert.equal(await finishSocialTarget(adapterPool,target,worker,{state:'failed',reason:'network before submit',definitelyNotSubmitted:true,retryable:true}),true)
  let row = (await pool.query('SELECT state,attempts,next_at>now() AS delayed FROM platform_social.targets WHERE id=$1',[target])).rows[0]
  assert.equal(row.state,'waiting'); assert.equal(row.attempts,1); assert.equal(row.delayed,true)
  await pool.query('UPDATE platform_social.targets SET next_at=now() WHERE id=$1',[target])
  const w = randomUUID()
  assert.ok(await claimSocialTarget(adapterPool,w))
  await pool.query("UPDATE platform_social.targets SET lease_until=now()-interval '1 second' WHERE id=$1",[target])
  assert.equal(await finishSocialTarget(adapterPool,target,w,{state:'published'}),false)
  await recoverInterruptedSocialTargets(adapterPool)
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM platform_social.events WHERE target_id=$1 AND event='interrupted'",[target])).rows[0].n,1)
  row = (await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[target])).rows[0]
  assert.equal(row.state,'unknown')
  assert.equal(await claimSocialTarget(adapterPool,randomUUID()),undefined)
  assert.equal(await finishSocialTarget(adapterPool,target,w,{state:'published'}),false)
  await pool.query("UPDATE platform_social.targets SET state='waiting',next_at=now(),attempts=0 WHERE id=$1",[target])
  let calls = 0
  assert.equal(await runSocialTargetOnce(adapterPool,{publish:async input => {
    calls++; assert.equal(input.tenantId,1); assert.equal(input.targetId,target)
    return {state:'published',url:'https://example.invalid/test'}
  }}),true)
  assert.equal(calls,1)
  assert.equal((await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[target])).rows[0].state,'published')
  await pool.query("UPDATE platform_social.targets SET state='waiting',next_at=now(),attempts=0 WHERE id=$1",[target])
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  assert.equal(await runSocialTargetOnce(adapterPool,{publish:async () => { throw new Error('simulated interruption') }}),true)
  assert.equal((await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[target])).rows[0].state,'unknown')
  await pool.query("UPDATE platform_social.targets SET state='waiting',next_at=now()-interval '10 minutes',attempts=0 WHERE id=$1",[target])
  assert.equal(await runSocialTargetOnce(adapterPool,{publish:async () => { throw new Error('must not run') }}),false)
  assert.equal((await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[target])).rows[0].state,'failed')
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=1,next_at=now()-interval '1 hour' WHERE id=$1",[target])
  assert.equal(await runSocialTargetOnce(adapterPool,{publish:async () => {throw Error('overdue retry')}},[target]),false)
  assert.match((await pool.query("SELECT error FROM platform_social.targets WHERE id=$1",[target])).rows[0].error,/已错过/)
  await pool.query("UPDATE platform_social.plans SET state='enabled' WHERE id=$1",[plan])
  await pool.query("UPDATE platform_social.targets SET state='waiting',attempts=2,next_at=now() WHERE id=$1",[target])
  await runSocialTargetOnce(adapterPool,{publish:async () => ({state:'failed',reason:'last attempt',definitelyNotSubmitted:true,retryable:true})},[target])
  assert.equal((await pool.query('SELECT event FROM platform_social.events WHERE target_id=$1 ORDER BY id DESC LIMIT 1',[target])).rows[0].event,'failed')
  await retrySocialTarget(adapterPool,1,target)
  const blocked = '未点击发布，失败步骤：选择自主声明'
  await runSocialTargetOnce(adapterPool,{publish:async () => ({state:'failed',reason:blocked,definitelyNotSubmitted:true,retryable:false})},[target])
  await retrySocialTarget(adapterPool,1,target)
  const prompt = '页面要求二次确认，请核对作品管理'
  await runSocialTargetOnce(adapterPool,{publish:async () => ({state:'unknown',reason:prompt})},[target])
  await resolveManualDouyin(adapterPool,1,target,1,'not-published',null,true)
  const history = await socialHistory(adapterPool,1,target)
  assert.deepEqual(history.slice(0,7).map(x=>x.label),[
    '人工核实未发布','结果待核实',prompt,'已申请单条补发','发布失败',blocked,'已申请单条补发'])
  assert.ok(!JSON.stringify(history).includes('network before submit'))
  assert.ok(!JSON.stringify(history).includes('last attempt'))
  assert.deepEqual(await socialHistory(adapterPool,2,target),[])
  console.log('PASS history retains known pre-click and transient signals after retry and manual review, rejects other tenants and raw messages')
  console.log('PASS expired lease rejected before recovery, late retry blocked, exhausted retries recorded as failed')
  console.log('PASS simulated publish, exception quarantine, missed schedule; cross-tenant FK, concurrent claim, safe retry delay, interrupted submit quarantine, stale worker rejection')
} finally {
  await pool.query('DELETE FROM platform_social.events WHERE target_id=$1',[target])
  await pool.query('DELETE FROM platform_social.targets WHERE id=$1',[target])
  await pool.query('DELETE FROM platform_social.plans WHERE id=$1',[plan])
  await pool.query('DELETE FROM platform_social.assets WHERE id=$1',[asset])
  await pool.query('DELETE FROM platform_social.accounts WHERE id=$1',[account])
  await pool.end()
}
