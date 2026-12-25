import assert from 'node:assert/strict'
import { Pool } from 'pg'
import { commercialSQL } from '../src/platform/commercial/schema'
import { lifecycleRun, serviceAction } from '../src/platform/commercial/lifecycle'
import { randomUUID } from 'node:crypto'
const url=process.env.TEST_COMMERCIAL_DATABASE_URL
if (!url) throw new Error('Set TEST_COMMERCIAL_DATABASE_URL to a fresh isolated local database')
const parsed=new URL(url)
if (!['localhost','127.0.0.1'].includes(parsed.hostname) || !/^\/commercial_test(?:_[a-z0-9]+)?$/.test(parsed.pathname) || parsed.port!=='63150')
  throw new Error('Only loopback commercial_test on port 63150 is permitted')
const pool=new Pool({connectionString:url})
try {
  const existing=await pool.query("SELECT to_regclass('public.tenants') AS t,to_regnamespace('platform_commercial') AS c")
  if (existing.rows[0].t || existing.rows[0].c) throw new Error('Refusing nonempty database')
  await pool.query(`CREATE TABLE public.tenants(id integer PRIMARY KEY,status text,primary_domain text,seo_indexing_enabled boolean);
    CREATE TABLE public.users(id integer PRIMARY KEY); CREATE TABLE public.templates(id integer PRIMARY KEY);
    INSERT INTO public.tenants(id,status) VALUES(1,'published'),(2,'published'),(3,'published'),(4,'building');
    INSERT INTO public.users VALUES(1); INSERT INTO public.templates VALUES(1);`)
  await pool.query(commercialSQL)
  await pool.query(commercialSQL)
  await pool.query(`INSERT INTO platform_commercial.clients(tenant_id,plan,end_on,lifecycle_enabled) VALUES
    (1,'basic','2026-11-23',true),(2,'pro',NULL,true),(3,'basic','2026-11-24',true),(4,'basic','2026-11-01',true)`)
  const dry=await lifecycleRun(pool,'2026-12-01')
  assert.equal(dry.length,3)
  assert.equal((await pool.query('SELECT status FROM tenants WHERE id=1')).rows[0].status,'published')
  await lifecycleRun(pool,'2026-12-01',true)
  await lifecycleRun(pool,'2026-12-01',true)
  assert.equal((await pool.query('SELECT status FROM tenants WHERE id=1')).rows[0].status,'suspended')
  assert.equal((await pool.query('SELECT status FROM tenants WHERE id=3')).rows[0].status,'published')
  assert.equal((await pool.query('SELECT status FROM tenants WHERE id=4')).rows[0].status,'building')
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM platform_commercial.events')).rows[0].n,1)
  await serviceAction(pool,{action:'renew',tenantId:1,endOn:'2027-11-23',paidAt:'2026-12-01',amountFen:19900,requestId:randomUUID()},1)
  assert.equal((await pool.query('SELECT status FROM tenants WHERE id=1')).rows[0].status,'published')
  const renewal = {action:'renew',tenantId:2,endOn:'2027-12-01',paidAt:'2026-12-01',amountFen:19900,requestId:randomUUID()}
  await serviceAction(pool,renewal,1)
  assert.equal((await serviceAction(pool,renewal,1)).replayed,true)
  await assert.rejects(()=>serviceAction(pool,{...renewal,amountFen:39900},1))
  assert.equal((await pool.query('SELECT count(*)::int n FROM platform_commercial.receipts WHERE request_id=$1',[renewal.requestId])).rows[0].n,1)
  await serviceAction(pool,{action:'pause',tenantId:3},1)
  await serviceAction(pool,{action:'renew',tenantId:3,endOn:'2027-11-24',paidAt:'2026-12-01',amountFen:39900,requestId:randomUUID()},1)
  assert.equal((await pool.query('SELECT status FROM tenants WHERE id=3')).rows[0].status,'suspended')
  // Boundary dates use separate synthetic tenants.
  await pool.query("INSERT INTO tenants(id,status) SELECT n,'published' FROM generate_series(10,15) n")
  await pool.query(`INSERT INTO platform_commercial.clients(tenant_id,plan,end_on,lifecycle_enabled)
    SELECT n,'basic',date '2026-12-01' + delta,true FROM
    (VALUES (10,30),(11,7),(12,0),(13,-1),(14,-7),(15,-8)) AS d(n,delta)`)
  await lifecycleRun(pool,'2026-12-01',true)
  await lifecycleRun(pool,'2026-12-01',true)
  const boundary=await pool.query("SELECT id,status FROM tenants WHERE id BETWEEN 10 AND 15 ORDER BY id")
  assert.deepEqual(boundary.rows.map(r=>r.status),['published','published','published','published','published','suspended'])
  const events=await pool.query("SELECT tenant_id,event_type FROM platform_commercial.events WHERE tenant_id BETWEEN 10 AND 15 ORDER BY tenant_id,event_type")
  assert.deepEqual(events.rows.map(r=>[r.tenant_id,r.event_type]),[[10,'remind30'],[11,'remind30'],[11,'remind7'],[12,'expired'],[15,'auto-paused']])
  // Concurrent renewal and expiry must converge without duplicate receipts.
  await pool.query("INSERT INTO tenants(id,status) VALUES(20,'published'),(21,'published')")
  await pool.query("INSERT INTO platform_commercial.clients(tenant_id,plan,end_on,lifecycle_enabled) VALUES(20,'basic','2026-11-01',true),(21,'basic',NULL,false)")
  const concurrent={action:'renew',tenantId:20,endOn:'2027-11-01',paidAt:'2026-12-01',amountFen:19900,requestId:randomUUID()}
  await Promise.all([lifecycleRun(pool,'2026-12-01',true),serviceAction(pool,concurrent,1),serviceAction(pool,concurrent,1)])
  assert.equal((await pool.query('SELECT status FROM tenants WHERE id=20')).rows[0].status,'published')
  assert.equal((await pool.query('SELECT count(*)::int n FROM platform_commercial.receipts WHERE request_id=$1',[concurrent.requestId])).rows[0].n,1)
  assert.equal((await pool.query('SELECT status FROM tenants WHERE id=21')).rows[0].status,'published')
  await pool.query("INSERT INTO tenants(id,status) VALUES(22,'suspended')")
  await pool.query("INSERT INTO platform_commercial.clients(tenant_id,plan,end_on,lifecycle_enabled,pause_reason,previous_status) VALUES(22,'basic','2020-01-01',true,'expiry','published')")
  await assert.rejects(()=>serviceAction(pool,{action:'renew',tenantId:22,endOn:'2021-01-01',paidAt:'2026-12-01',amountFen:19900,requestId:randomUUID()},1))
  assert.equal((await pool.query('SELECT status FROM tenants WHERE id=22')).rows[0].status,'suspended')
  console.log('Commercial isolated schema, idempotent lifecycle, grace, manual pause and renewal checks passed')
} finally {await pool.end()}
