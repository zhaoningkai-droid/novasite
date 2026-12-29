import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
const base=process.env.COMMERCIAL_TEST_ORIGIN
if(base!=='http://localhost:3199') throw new Error('Only isolated local 3199 is allowed')
const login=await fetch(base+'/api/login',{method:'POST',headers:{origin:base},body:new URLSearchParams({email:'admin@example.test',password:'local-test-password-123'}),redirect:'manual'})
const cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
assert.match(cookie,/payload-token=/)
const get=async()=>{const r=await fetch(base+'/api/platform/commercial',{headers:{cookie}});assert.equal(r.status,200);return r.json()}
const post=async(body:unknown,origin:string|null=base)=>{
 const headers:Record<string,string>={cookie,'content-type':'application/json'}
 if(origin!==null)headers.origin=origin
 const r=await fetch(base+'/api/platform/commercial',{method:'POST',headers,body:JSON.stringify(body)})
 return {status:r.status,data:await r.json()}
}
const results:Record<string,unknown>={}
const state=await get()
for(const origin of [null,'https://untrusted.example'])assert.equal((await post({action:'settings',brandName:'must-not-save'},origin)).status,403)
assert.deepEqual((await get()).settings,state.settings)
results.sameOrigin='Missing and foreign origins rejected without changing settings'
const client=state.clients.find((c:any)=>c.slug.startsWith('commercial-test-'))
assert.ok(client)
const input={action:'client',tenantId:client.tenant_id,revision:client.revision,plan:client.plan,dealFen:client.deal_fen,contactName:client.contact_name,contactMethod:client.contact_method,source:client.source,note:client.internal_note,stage:client.project_stage,startOn:client.start_on,endOn:client.end_on,deliveredOn:client.delivered_on,lifecycleEnabled:client.lifecycle_enabled}
const concurrent=await Promise.all([post(input),post({...input,contactName:'Stale edit'})])
assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409])
assert.equal((await post({...input,revision:undefined})).status,409)
results.concurrentEdit='Two editors using one revision: one save, one conflict; revision-less overwrite rejected'
const slug='invalid-audit-'+randomUUID().slice(0,8)
const invalid=await post({action:'provision',requestId:randomUUID(),name:'Invalid test',slug,email:'invalid-'+randomUUID()+'@example.test',templateId:state.catalog[0].template_id,plan:'basic',tier:'activity',dealFen:49900,locales:['zh'],contactName:'x'.repeat(251)})
assert.equal(invalid.status,422)
assert.ok(!(await get()).companies.some((c:any)=>c.slug===slug))
results.preflight='Invalid contact data creates no company'
const fresh=(await get()).clients.find((c:any)=>c.tenant_id===client.tenant_id)
assert.equal((await post({action:'notification-recipient',tenantId:client.tenant_id,revision:fresh.revision,email:'confirmed@example.test',confirmed:false})).status,422)
assert.equal((await post({action:'notification-recipient',tenantId:client.tenant_id,revision:fresh.revision,email:'confirmed@example.test',confirmed:true})).status,200)
assert.equal((await get()).clients.find((c:any)=>c.tenant_id===client.tenant_id).notification_email,'confirmed@example.test')
results.notificationRecipient='Only explicitly confirmed administrative updates change the commercial recipient; no SMTP send is performed'
const delivery=await fetch(base+'/api/platform/commercial/delivery?tenant='+client.tenant_id,{headers:{cookie}})
assert.equal(delivery.status,200)
const summary=await delivery.json()
assert.equal(summary.ready,false)
assert.ok(summary.missing.includes('正式域名尚未核验发布'))
assert.ok(!summary.text.includes('token='))
results.delivery='Incomplete delivery is explicitly marked, with no invitation token'
assert.equal(state.readiness.length,6)
assert.ok(state.readiness.every((r:any)=>typeof r.configured==='boolean'))
results.configuration='Six configuration items remain separate from real acceptance'
await writeFile('docs/evidence/customer-v1/release-audit/http-results.json',JSON.stringify(results,null,2))
console.log('Isolated HTTP release audit passed:',Object.keys(results).join(', '))
