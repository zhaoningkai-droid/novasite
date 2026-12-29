import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { testCatalog } from './commercial-test-catalog.mts'

const base = process.env.COMMERCIAL_TEST_ORIGIN
const url = process.env.DATABASE_URL
if (base !== 'http://localhost:3199' || !url || new URL(url).hostname !== '127.0.0.1' ||
    new URL(url).port !== '63150' || new URL(url).pathname !== '/commercial_app')
  throw new Error('Only isolated local commercial_app is allowed')
const db = new Pool({connectionString:url})
async function login(email:string,password:string) {
  const r=await fetch(base+'/api/login',{method:'POST',headers:{origin:base!},body:new URLSearchParams({email,password}),redirect:'manual'})
  assert.equal(r.status,303)
  return r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
}
async function call(path:string,cookie:string,body?:unknown) {
  const r=await fetch(base+path,{method:body?'POST':'GET',headers:{origin:base!,cookie,'content-type':'application/json'},
    body:body?JSON.stringify(body):undefined,redirect:'manual'})
  return {status:r.status,data:await r.json().catch(()=>null)}
}
try {
  const admin=await login('admin@example.test','local-test-password-123')
  assert.match(admin,/payload-token=/)
  const [templateId]=await testCatalog(base)
  const suffix=randomUUID().slice(0,10), email='pro-'+suffix+'@example.test', password='local-client-password-123'
  const input={action:'provision',requestId:randomUUID(),name:'专业版隔离测试',slug:'pro-test-'+suffix,email,
    templateId,plan:'pro',tier:'activity',dealFen:149900,locales:['zh','en','es','fr','de']}
  const created=await call('/api/platform/commercial',admin,input)
  assert.equal(created.status,200,JSON.stringify(created.data))
  const replay=await call('/api/platform/commercial',admin,input)
  assert.equal(replay.data.tenantId,created.data.tenantId)
  const tenant=created.data.tenantId
  const token=new URL(created.data.invitation.path,base).searchParams.get('token')
  assert.equal((await call('/api/account/activate','',{token,password})).status,200)
  const customer=await login(email,password)
  assert.match(customer,/payload-token=/)
  assert.equal((await call('/api/platform/commercial',customer)).status,403)
  const scoped=customer+'; payload-tenant='+tenant
  const site=await fetch(base+'/workspace/'+input.slug+'/website/homepage',{headers:{cookie:scoped},redirect:'manual'})
  assert.equal(site.status,200,'客户应能进入独立站管理')
  assert.equal((await call('/api/workspace/'+input.slug+'/ai/translate',scoped,{})).status,403)
  const row=(await db.query('SELECT * FROM platform_commercial.clients WHERE tenant_id=$1',[tenant])).rows[0]
  assert.equal(row.deal_fen,149900)
  assert.equal(row.offer_snapshot.renewalFen,39900)
  assert.equal(row.offer_snapshot.delivery.geo,20)
  const rights=(await db.query('SELECT * FROM platform_commercial.tenant_entitlements WHERE tenant_id=$1',[tenant])).rows[0]
  assert.equal(rights.enable_geo,false)
  assert.equal(rights.enable_video,false)
  assert.equal(rights.max_locales,5)
  const renewal={action:'renew',tenantId:tenant,amountFen:39900,paidAt:'2026-12-28',endOn:'2099-12-31',requestId:randomUUID()}
  assert.equal((await call('/api/platform/commercial',admin,renewal)).status,200)
  assert.equal((await call('/api/platform/commercial',admin,renewal)).data.replayed,true)
  const delivery=await call('/api/platform/commercial/delivery?tenant='+tenant,admin)
  assert.equal(delivery.status,200,JSON.stringify(delivery.data))
  assert.match(delivery.data.text,/专业版/)
  assert.match(delivery.data.text,/399/)
  console.log('Professional activity order, provisioning, activation, customer login, permissions, renewal and delivery verified')
} finally {await db.end()}
