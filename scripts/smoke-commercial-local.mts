import assert from 'node:assert/strict'
import { testCatalog } from './commercial-test-catalog.mts'
import { randomUUID } from 'node:crypto'
const base=process.env.COMMERCIAL_TEST_ORIGIN || ''
const origin=new URL(base)
if (!['localhost','127.0.0.1'].includes(origin.hostname) || origin.port!=='3199') throw new Error('Only isolated local port 3199')
async function login(email:string,password:string) {
  const r=await fetch(base+'/api/login',{method:'POST',headers:{origin:base},body:new URLSearchParams({email,password}),redirect:'manual'})
  assert.equal(r.status,303)
  const cookies=r.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ')
  assert.match(cookies,/payload-token=/)
  return cookies
}
async function call(path:string,cookie:string,body?:unknown,method='POST') {
  const r=await fetch(base+path,{method:body===undefined?'GET':method,headers:{cookie,origin:base,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),redirect:'manual'})
  const json=await r.json().catch(()=>null)
  return {status:r.status,json}
}
const admin=await login('admin@example.test','local-test-password-123')
const unreviewed=await fetch(base+'/api/templates?depth=0&where[key][equals]=power-engineering-v1',{headers:{cookie:admin}})
const unreviewedID=(await unreviewed.json()).docs[0].id
const denied=await call('/api/platform/commercial',admin,{action:'provision',requestId:randomUUID(),name:'Unreviewed',slug:'unreviewed-'+randomUUID().slice(0,8),email:'unreviewed@example.test',templateId:unreviewedID,plan:'basic',tier:'activity',dealFen:49900,locales:['zh']})
assert.equal(denied.status,409,JSON.stringify(denied.json))
const templates=await testCatalog(base)
const run=randomUUID().slice(0,8)
const clients:any[]=[]
for (let i=0;i<2;i++) {
  const result=await call('/api/platform/commercial',admin,{action:'provision',requestId:randomUUID(),name:'Test Client '+i,slug:'commercial-test-'+run+'-'+i,
    email:'client'+run+i+'@example.test',templateId:templates[i],plan:'basic',tier:'activity',dealFen:49900,locales:['zh']})
  assert.equal(result.status,200,JSON.stringify(result.json))
  clients.push(result.json)
  const token=new URL(result.json.invitation.path,base).searchParams.get('token')
  const activate=await call('/api/account/activate','',{token,password:'local-client-password-123'})
  assert.equal(activate.status,200,JSON.stringify(activate.json))
  assert.equal((await call('/api/account/activate','',{token,password:'local-client-password-123'})).status,410)
}
const delivery=await call('/api/platform/commercial/delivery?tenant='+clients[0].tenantId,admin)
assert.equal(delivery.status,200)
assert.match(delivery.json.text,/待正式发布/)
assert.doesNotMatch(delivery.json.text,/local-client-password|token=/)
const renewal={action:'renew',tenantId:clients[0].tenantId,endOn:'2028-12-31',paidAt:'2026-12-01',amountFen:19900,requestId:randomUUID()}
assert.equal((await call('/api/platform/commercial',admin,renewal)).status,200)
assert.equal((await call('/api/platform/commercial',admin,renewal)).json.replayed,true)
assert.notEqual((await call('/api/platform/commercial',admin,{action:'pause',tenantId:clients[0].tenantId})).status,200)
const receipt={action:'receipt',tenantId:clients[0].tenantId,kind:'build',amountFen:115,paidAt:'2026-12-01',requestId:randomUUID()}
const firstReceipt=await call('/api/platform/commercial',admin,receipt)
assert.equal(firstReceipt.status,200,JSON.stringify(firstReceipt.json))
const repeatedReceipt=await call('/api/platform/commercial',admin,receipt)
assert.equal(repeatedReceipt.status,200)
assert.equal(repeatedReceipt.json.id,firstReceipt.json.id)
assert.equal(repeatedReceipt.json.replayed,true)
assert.equal((await call('/api/platform/commercial',admin,{...receipt,amountFen:116})).status,409)
const customer=await login('client'+run+'0@example.test','local-client-password-123')
const scoped=customer+'; payload-tenant='+clients[0].tenantId
assert.equal((await call('/api/platform/commercial',scoped)).status,403)
const profile=await call('/api/workspace/commercial-test-'+run+'-0/website-profile',scoped,{titleSuffix:'Test',description:'Test description'},'PATCH'); assert.equal(profile.status,200,JSON.stringify(profile.json))
assert.notEqual((await call('/api/workspace/commercial-test-'+run+'-1/website-profile',scoped,{titleSuffix:'Bad'},'PATCH')).status,200)
assert.notEqual((await call('/api/workspace/commercial-test-'+run+'-0/site-settings',scoped,{status:'published'},'PATCH')).status,200)
assert.notEqual((await call('/api/workspace/commercial-test-'+run+'-0/ai/translate',scoped,{})).status,200)
const companyPath='/api/workspace/commercial-test-'+run
const contact={address:'Test address',email:'contact@example.test',phone:'+1 555 0100',whatsapp:'',title:'Contact',intro:'Test'}
assert.equal((await call(companyPath+'-0/contact',scoped,contact,'PATCH')).status,200)
assert.equal((await call(companyPath+'-1/contact',scoped,contact,'PATCH')).status,403)
assert.equal((await call(companyPath+'-0/about',scoped,{title:'About',intro:'Test',modules:[]},'PATCH')).status,200)
assert.equal((await call(companyPath+'-0/faqs',scoped,{question:'Test question',answer:'Test answer'})).status,200)
assert.equal((await call(companyPath+'-1/faqs',scoped,{question:'Test question',answer:'Test answer'})).status,403)
const workspace=await fetch(base+'/workspace/commercial-test-'+run+'-0/website/homepage',{headers:{cookie:scoped},redirect:'manual'})
assert.equal(workspace.status,200)
const workspaceHTML=await workspace.text()
assert.match(workspaceHTML,/Test Client 0 工作台/)
assert.doesNotMatch(workspaceHTML,/aria-label="NovaSite 公司列表"/)
assert.doesNotMatch(workspaceHTML,/>管理全部公司</)
console.log('Local HTTP provisioning, one-time activation, login, SEO and cross-tenant denial checks passed')
