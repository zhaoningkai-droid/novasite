import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { Pool } from 'pg'
import sharp from 'sharp'
import { testCatalog } from './commercial-test-catalog.mts'
const base=process.env.COMMERCIAL_TEST_ORIGIN
const url=process.env.DATABASE_URL
if(base!=='http://localhost:3199'||!url||new URL(url).hostname!=='127.0.0.1'||new URL(url).port!=='63150'||new URL(url).pathname!=='/commercial_app')
 throw new Error('Only isolated local commercial_app allowed')
const db=new Pool({connectionString:url})
async function login(email:string,password:string) {
 const r=await fetch(base+'/api/login',{method:'POST',headers:{origin:base!},body:new URLSearchParams({email,password}),redirect:'manual'})
 assert.equal(r.status,303)
 return r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
}
async function call(path:string,cookie:string,body?:unknown,method='POST',extra:Record<string,string>={}) {
 const r=await fetch(base+path,{method:body===undefined?'GET':method,headers:{cookie,origin:base!,'content-type':'application/json',...extra},body:body===undefined?undefined:JSON.stringify(body),redirect:'manual'})
 return {status:r.status,data:await r.json().catch(()=>null)}
}
try {
 const admin=await login('admin@example.test','local-test-password-123')
 const [template]=await testCatalog(base)
 const slug='delivery-'+randomUUID().slice(0,12),email=slug+'@example.test',password='local-client-password-123'
 const created=await call('/api/platform/commercial',admin,{action:'provision',requestId:randomUUID(),name:'Delivery test',slug,email,templateId:template,plan:'basic',tier:'activity',dealFen:49900,locales:['zh'],startOn:'2026-12-01',endOn:'2027-12-01'})
 assert.equal(created.status,200,JSON.stringify(created.data))
 const tenant=created.data.tenantId
 const token=new URL(created.data.invitation.path,base).searchParams.get('token')
 assert.equal((await call('/api/account/activate','',{token,password})).status,200)
 const customer=await login(email,password)
 const scoped=customer+'; payload-tenant='+tenant
 const api='/api/workspace/'+slug
 const category=await call(api+'/categories/products',scoped,{name:'Delivery category'})
 assert.equal(category.status,200,JSON.stringify(category.data))
 const form=new FormData()
 form.set('file',new Blob([new Uint8Array(await sharp({create:{width:64,height:64,channels:3,background:'#246789'}}).png().toBuffer())],{type:'image/png'}),'delivery.png')
 form.set('alt','Delivery image');form.set('productImage','true')
 const upload=await fetch(base+api+'/media',{method:'POST',headers:{cookie:scoped,origin:base},body:form})
 assert.equal(upload.status,201,await upload.clone().text())
 const media=await upload.json()
 const product=await call(api+'/products/manage',scoped,{idempotencyKey:randomUUID(),title:'Delivery product',summary:'Product summary',detailHTML:'<p>Product details</p>',category:category.data.category.id,gallery:[media.media.id],tags:['Test'],publish:true})
 assert.equal(product.status,200,JSON.stringify(product.data))
 // Publish through the real domain state machine. Only external DNS/TLS and Google are mocked.
 execFileSync('./node_modules/.bin/vitest',['run','tests/int/commercial-delivery-domain-stage.int.spec.ts'],{
  env:{...process.env,TEST_COMMERCIAL_DATABASE_URL:url,TEST_DELIVERY_TENANT_ID:String(tenant)},
  stdio:'pipe',timeout:120000,
 })
 for(const [label,sourcePage,productID] of [['home','/zh',undefined],['contact','/zh/contact',undefined],['product','/zh/products/'+product.data.id,product.data.id]] as const) {
  const body={site:slug,name:'Delivery Visitor',email:'visitor@example.test',company:'Example',phone:'123456789',message:'Please send a quotation for this product.',sourcePage,...(productID?{productId:productID}:{})}
  const key=randomUUID()
  const first=await call('/api/submit-inquiry','',body,'POST',{'x-inquiry-request-id':key})
  assert.equal(first.status,201,label+JSON.stringify(first.data))
  assert.equal((await call('/api/submit-inquiry','',body,'POST',{'x-inquiry-request-id':key})).status,200)
  const rows=await db.query('SELECT lead_id FROM platform_jobs.inquiry_requests WHERE tenant_id=$1 AND request_key=$2',[tenant,key])
  assert.equal(rows.rowCount,1)
 }
 // Check the public output with indexing disabled and then enabled for this synthetic tenant.
 const sitemapPath='/s/'+slug+'/sitemap.xml'
 assert.equal((await fetch(base+sitemapPath)).status,404)
 await db.query('UPDATE public.tenants SET seo_indexing_enabled=true WHERE id=$1 AND slug=$2',[tenant,slug])
 try {
  const sitemap=await fetch(base+sitemapPath)
  assert.equal(sitemap.status,200)
  const xml=await sitemap.text()
  assert.ok(xml.includes('https://'+slug+'.example.com/zh/products/'),xml.slice(0,200))
  assert.ok(xml.includes('/zh/contact'))
  const page=await fetch(base+'/s/'+slug+'/zh/products')
  assert.equal(page.status,200)
  assert.match(await page.text(),/rel="canonical"[^>]+\/zh\/products/)
  const robots=await fetch(base+'/s/'+slug+'/robots.txt')
  assert.equal(robots.status,200)
  assert.match(await robots.text(),/Sitemap:/)
 } finally {
  await db.query('UPDATE public.tenants SET seo_indexing_enabled=false WHERE id=$1 AND slug=$2',[tenant,slug])
 }
 const delivery=await call('/api/platform/commercial/delivery?tenant='+tenant,admin)
 assert.equal(delivery.status,200)
 assert.match(delivery.data.text,/Delivery test/)
 assert.doesNotMatch(delivery.data.text,/token=|local-client-password/)
 const renewal={action:'renew',tenantId:tenant,endOn:'2028-12-01',paidAt:'2026-12-01',amountFen:19900,requestId:randomUUID()}
 assert.equal((await call('/api/platform/commercial',admin,renewal)).status,200)
 assert.equal((await call('/api/platform/commercial',admin,renewal)).data.replayed,true)
 console.log('Local delivery flow passed: provision, activation, content, three inquiry sources, delivery and renewal')
} finally {await db.end()}
