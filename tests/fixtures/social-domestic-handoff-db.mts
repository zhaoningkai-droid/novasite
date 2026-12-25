import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import pg from 'pg'
import type {PostgresAdapter} from '@payloadcms/db-postgres'
import {socialSchemaSQL} from '../../src/platform/social/schema'
import {finishDomesticHandoff,domesticHandoffFinishRequested} from '../../src/platform/social/domestic-handoff'
import {listSocialPlans} from '../../src/platform/social/plans'
import {requestManualPlatform,pendingManualPlatformTargets} from '../../src/platform/social/manual-platform'

const url = new URL(process.env.SOCIAL_HANDOFF_TEST_DATABASE_URL || 'invalid:')
if (url.protocol !== 'postgres:' || url.hostname !== '127.0.0.1' || url.pathname !== '/novasite_handoff_test')
  throw Error('Dedicated local test database required')
const pool = new pg.Pool({connectionString:url.toString()})
const db = pool as unknown as PostgresAdapter['pool']
try {
  await pool.query('CREATE TABLE public.tenants(id integer PRIMARY KEY); INSERT INTO public.tenants VALUES(1),(2)')
  await pool.query(socialSchemaSQL)
  const [account,asset,plan,target,lease] = Array.from({length:5},()=>randomUUID())
  await pool.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,1,'kuaishou','fixture','测试','fixture','connected')",[account])
  await pool.query('INSERT INTO platform_social.assets(id,tenant_id,media_id) VALUES($1,1,1)',[asset])
  await pool.query("INSERT INTO platform_social.plans(id,tenant_id,request_key,name,caption,asset_id,publish_at,state,actor_id) VALUES($1,1,$2,'测试','测试',$3,now(),'enabled',1)",[plan,randomUUID(),asset])
  await pool.query("INSERT INTO platform_social.targets(id,tenant_id,plan_id,account_id,state,next_at,lease_owner,lease_until,error) VALUES($1,1,$2,$3,'running',now(),$4,now()+interval '10 minutes','等待本人在平台窗口确认发布')",[target,plan,account,lease])
  await assert.rejects(finishDomesticHandoff(db,2,target,1))
  assert.equal(await domesticHandoffFinishRequested(db,1,target,lease),false)
  await finishDomesticHandoff(db,1,target,1)
  assert.equal(await domesticHandoffFinishRequested(db,1,target,lease),true)
  assert.equal(await domesticHandoffFinishRequested(db,1,target,randomUUID()),false)
  await assert.rejects(finishDomesticHandoff(db,1,target,1))
  await pool.query("UPDATE platform_social.targets SET lease_until=now()-interval '1 second' WHERE id=$1",[target])
  assert.equal(await domesticHandoffFinishRequested(db,1,target,lease),false)
  await assert.rejects(finishDomesticHandoff(db,1,target,1))
  const [otherAccount,otherTarget] = [randomUUID(),randomUUID()]
  await pool.query("UPDATE platform_social.targets SET state='published',lease_owner=NULL,lease_until=NULL WHERE id=$1",[target])
  await pool.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,1,'xiaohongshu','xhs123','小红书测试','fixture','connected')",[otherAccount])
  await pool.query("INSERT INTO platform_social.targets(id,tenant_id,plan_id,account_id,state,next_at) VALUES($1,1,$2,$3,'waiting',now())",[otherTarget,plan,otherAccount])
  await pool.query("INSERT INTO platform_social.events(tenant_id,target_id,event) VALUES(1,$1,'account_snapshot:xiaohongshu:xhs123')",[otherTarget])
  const listed=(await listSocialPlans(db,1))[0]
  assert.equal(listed.manual_domestic_start,false)
  assert.deepEqual(listed.domestic_start_targets.map((t:{id:string})=>t.id),[otherTarget])
  await assert.rejects(requestManualPlatform(db,2,1,{kind:'target',targetId:otherTarget},'domestic'))
  await requestManualPlatform(db,1,1,{kind:'target',targetId:otherTarget},'domestic')
  await assert.rejects(requestManualPlatform(db,1,1,{kind:'target',targetId:otherTarget},'domestic'))
  assert.deepEqual(await pendingManualPlatformTargets(db,'domestic'),[otherTarget])
  assert.deepEqual((await listSocialPlans(db,1))[0].domestic_start_targets,[])
  assert.equal((await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[target])).rows[0].state,'published')
  const [fb,ig,metaPlan,fbTarget,igTarget]=Array.from({length:5},()=>randomUUID())
  await pool.query(`INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state)
    VALUES($1,1,'facebook','fb123','测试主页','fixture','connected'),
          ($2,1,'instagram','ig123','测试专业账号','fixture','connected')`,[fb,ig])
  await pool.query(`INSERT INTO platform_social.plans(id,tenant_id,request_key,name,caption,asset_id,publish_at,state,actor_id)
    VALUES($1,1,$2,'海外计划','文案',$3,now()+interval '1 hour','enabled',1)`,[metaPlan,randomUUID(),asset])
  await pool.query(`INSERT INTO platform_social.targets(id,tenant_id,plan_id,account_id,state,next_at)
    VALUES($1,1,$3,$4,'published',now()+interval '1 hour'),
          ($2,1,$3,$5,'waiting',now()+interval '1 hour')`,[fbTarget,igTarget,metaPlan,fb,ig])
  await pool.query("INSERT INTO platform_social.events(tenant_id,target_id,event) VALUES(1,$1,'account_snapshot:instagram:ig123')",[igTarget])
  const meta=(await listSocialPlans(db,1)).find(p=>p.id===metaPlan)!
  assert.equal(meta.manual_meta_start,false)
  assert.deepEqual(meta.meta_start_targets.map((t:{id:string})=>t.id),[igTarget])
  await requestManualPlatform(db,1,1,{kind:'target',targetId:igTarget},'meta')
  await assert.rejects(requestManualPlatform(db,1,1,{kind:'target',targetId:igTarget},'meta'))
  assert.deepEqual(await pendingManualPlatformTargets(db,'meta'),[])
  assert.equal((await pool.query('SELECT state FROM platform_social.targets WHERE id=$1',[fbTarget])).rows[0].state,'published')
  console.log('PASS isolated handoff SQL, tenant, lease, duplicate and expiry')
} finally { await pool.end() }
