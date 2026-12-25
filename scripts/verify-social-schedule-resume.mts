import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { socialSchemaSQL } from '../src/platform/social/schema'
import { claimSocialTarget, markLateScheduledTargets } from '../src/platform/social/scheduler'

const url = new URL(process.env.SOCIAL_RESUME_TEST_DATABASE_URL || 'invalid:')
if (url.protocol !== 'postgres:' || url.hostname !== '127.0.0.1' || url.pathname !== '/novasite_social_resume_test')
  throw new Error('An empty, isolated local resume test database is required')
const pool = new pg.Pool({connectionString:url.toString()})
const adapter = pool as unknown as PostgresAdapter['pool']
try {
  const empty = (await pool.query("SELECT to_regnamespace('platform_social') AS social,to_regclass('public.tenants') AS tenants")).rows[0]
  assert.equal(empty.social,null); assert.equal(empty.tenants,null)
  await pool.query('CREATE TABLE public.tenants(id integer PRIMARY KEY); INSERT INTO public.tenants VALUES(1),(2)')
  await pool.query(socialSchemaSQL)
  const asset=randomUUID(), account=randomUUID()
  await pool.query("INSERT INTO platform_social.assets(id,tenant_id,media_id) VALUES($1,1,1)",[asset])
  await pool.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,1,'facebook','fixture','fixture','fixture','connected')",[account])
  async function target(age:number, immediate=false, state='enabled', shifted=false) {
    const plan=randomUUID(), id=randomUUID()
    await pool.query(`INSERT INTO platform_social.plans(id,tenant_id,request_key,name,caption,asset_id,publish_at,state,actor_id)
      VALUES($1,1,$2,'fixture','fixture',$3,now()-($4::int*interval '1 second'),$5,1)`,[plan,randomUUID(),asset,age,state])
    await pool.query(`INSERT INTO platform_social.targets(id,tenant_id,plan_id,account_id,state,next_at)
      SELECT $1,1,id,$2,'waiting',publish_at+($4::int*interval '1 second') FROM platform_social.plans WHERE id=$3`,
      [id,account,plan,shifted?10:0])
    if (immediate) await pool.query("INSERT INTO platform_social.events(tenant_id,target_id,event) VALUES(1,$1,'created_immediate')",[id])
    return id
  }
  const old=await target(90), recent=await target(5), immediate=await target(90,true)
  const closed=await target(90,false,'closed'), shifted=await target(90,false,'enabled',true), excluded=await target(90)
  assert.equal(await claimSocialTarget(adapter,randomUUID(),[old],true),undefined,'late schedule cannot race the missed marker')
  await markLateScheduledTargets(adapter,[old,recent,immediate,closed,shifted])
  const rows=(await pool.query('SELECT id,state,error FROM platform_social.targets')).rows
  const state=(id:string)=>rows.find(r=>r.id===id)
  assert.equal(state(old).state,'failed'); assert.match(state(old).error,/已错过/)
  for (const id of [recent,immediate,closed,shifted,excluded]) assert.equal(state(id).state,'waiting')
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM platform_social.events WHERE target_id=$1 AND event='missed'",[old])).rows[0].n,1)
  assert.equal(await claimSocialTarget(adapter,randomUUID(),[old]),undefined)
  assert.ok(await claimSocialTarget(adapter,randomUUID(),[recent]))
  console.log('PASS resume: old scheduled target missed, recent target claimable, immediate/closed/shifted/out-of-scope preserved')
} finally { await pool.end() }
