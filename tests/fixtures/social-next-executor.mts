// Consume only the fictional target created by the isolated browser test.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {getPayload} from 'payload'
import type {PostgresAdapter} from '@payloadcms/db-postgres'
import config from '../../src/payload.config'
import {runSocialTargetOnce} from '../../src/platform/social/scheduler'
import {createSocialPublisher} from '../../src/platform/social/publisher'

const url=new URL(process.env.SOCIAL_NEXT_TEST_DATABASE_URL || 'invalid:')
if (url.protocol!=='postgres:' || url.hostname!=='127.0.0.1' || url.pathname!=='/novasite_social_next_test' ||
    process.env.DATABASE_URL!==url.toString() || process.env.SOCIAL_NEXT_TEST!=='true' ||
    process.env.NODE_ENV!=='development' || process.env.SOCIAL_SAU_ALLOW_PUBLISH!=='false' ||
    process.env.SOCIAL_DOUYIN_PUBLISH_ENABLED!=='false')
  throw Error('Isolated database and disabled publishing required')
const payload=await getPayload({config})
try {
  const pool=(payload.db as unknown as PostgresAdapter).pool
  const targets=await pool.query(`SELECT t.id FROM platform_social.targets t
    JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
    JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
    JOIN public.tenants c ON c.id=t.tenant_id
    WHERE c.slug='fixture-a' AND p.name='关闭发送隔离队列' AND a.external_id='fixture-dy' AND a.platform='douyin'`)
  assert.equal(targets.rowCount,1)
  const id=String(targets.rows[0].id)
  // A normal manual worker must leave an unconfirmed queued task untouched.
  const worker=spawn(process.execPath,['--import','./scripts/verify-v1-node-style-hook.mjs','--import','tsx',
    'scripts/run-social-worker.mts'],{env:{...process.env,NODE_ENV:'production',
      SOCIAL_WORKER_ENABLED:'true',SOCIAL_WORKER_MODE:'manual',SOCIAL_WORKER_TARGET_IDS:undefined},
      stdio:['ignore','ignore','pipe']})
  let workerError=''
  worker.stderr.on('data',chunk=>{workerError=(workerError+String(chunk)).slice(-4000)})
  const exited=new Promise<number|null>((resolve,reject)=>{
    worker.once('exit',resolve); worker.once('error',reject)
  })
  try {
    let ready=false
    for(let i=0;i<120;i++) {
      if(worker.exitCode!==null || worker.signalCode!==null) throw Error('Worker exited: '+workerError)
      try {
        const heartbeat=JSON.parse(await readFile(path.join(process.env.SOCIAL_WORKER_STATE_DIRECTORY!,'heartbeat.json'),'utf8'))
        ready=heartbeat.mode==='manual' && Date.now()-heartbeat.at<30000
      } catch {}
      if(ready) break
      await delay(500)
    }
    assert.equal(ready,true,'worker heartbeat required')
    await delay(1000)
    const queued=await pool.query('SELECT state,attempts FROM platform_social.targets WHERE id=$1',[id])
    assert.deepEqual(queued.rows[0],{state:'waiting',attempts:0})
    worker.kill('SIGTERM')
    assert.equal(await Promise.race([exited,delay(15000,undefined,{ref:false}).then(()=>-1)]),0)
  } finally {
    if(worker.exitCode===null && worker.signalCode===null) {worker.kill('SIGKILL'); await exited.catch(()=>{})}
  }
  assert.equal(await runSocialTargetOnce(pool,createSocialPublisher(payload),[id]),true)
  const result=await pool.query(`SELECT state,error,EXISTS(SELECT 1 FROM platform_social.events e
    WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id AND e.event='submit_intent') AS submitted
    FROM platform_social.targets t WHERE id=$1`,[id])
  assert.equal(result.rows[0].state,'failed')
  assert.equal(result.rows[0].submitted,false)
  assert.equal(await runSocialTargetOnce(pool,createSocialPublisher(payload),[id]),false)
  console.log('PASS real scheduler and publisher reject disabled sending; no submission or duplicate claim')
} finally { await payload.destroy() }
process.exit(0)
