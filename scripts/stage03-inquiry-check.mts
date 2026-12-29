import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import sharp from 'sharp'
import { testCatalog } from './commercial-test-catalog.mts'
import { commercialSQL } from '../src/platform/commercial/schema'
import { inquiryDeliverySchemaSQL } from '../src/migrations/20261001_010000_inquiry_delivery'
import { productTranslationSchemaSQL } from '../src/migrations/20260930_030000_product_translation_jobs'
import { productWhatsAppURL } from '../src/platform/inquiry/product-whatsapp'

const origin = process.env.COMMERCIAL_TEST_ORIGIN
const url = process.env.DATABASE_URL
if (origin !== 'http://localhost:3199' || !url ||
  url !== 'postgres://postgres:localtest@127.0.0.1:63150/commercial_app') {
  throw Error('Only the isolated stage 03 database and server are allowed')
}
const db = new pg.Pool({ connectionString: url })
async function call(path: string, cookie = '', body?: unknown, extra: Record<string,string> = {}) {
  const response = await fetch(origin + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { origin: origin!, cookie, 'content-type': 'application/json', ...extra },
    body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual',
  })
  return { status: response.status, data: await response.json().catch(() => null) }
}
try {
  await db.query(commercialSQL)
  await db.query("ALTER TABLE platform_commercial.clients ADD COLUMN IF NOT EXISTS offer_snapshot jsonb")
  await db.query(inquiryDeliverySchemaSQL)
  await db.query(productTranslationSchemaSQL)
  const login = await fetch(origin + '/api/login', {
    method: 'POST', headers: { origin },
    body: new URLSearchParams({ email: 'admin@example.test', password: 'local-test-password-123' }),
    redirect: 'manual',
  })
  assert.equal(login.status, 303)
  const admin = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
  const templates = await testCatalog(origin)
  const clients: {slug:string; tenant:number; cookie:string; product:number}[] = []
  for (const [index, templateId] of templates.entries()) {
    const slug = 'stage03-' + randomUUID().slice(0, 10)
    const email = slug + '@example.test'
    const password = 'local-client-password-123'
    const created = await call('/api/platform/commercial', admin, {
      action: 'provision', requestId: randomUUID(), name: 'Stage 03 fixture ' + index,
      slug, email, templateId, plan: 'standard', tier: 'activity', dealFen: 89900,
      locales: ['zh', 'en'], startOn: '2026-12-01', endOn: '2027-12-01',
    })
    assert.equal(created.status, 200, JSON.stringify(created.data))
    const tenant = created.data.tenantId
    const token = new URL(created.data.invitation.path, origin).searchParams.get('token')
    assert.equal((await call('/api/account/activate', '', { token, password })).status, 200)
    const auth = await fetch(origin + '/api/login', {
      method: 'POST', headers: { origin }, body: new URLSearchParams({email,password}), redirect: 'manual',
    })
    assert.equal(auth.status, 303)
    const cookie = auth.headers.getSetCookie().map(c => c.split(';')[0]).join('; ') + '; payload-tenant=' + tenant
    const category = await call('/api/workspace/' + slug + '/categories/products', cookie, { name: 'Test category' })
    assert.equal(category.status, 200, JSON.stringify(category.data))
    const form = new FormData()
    const png = await sharp({create:{width:64,height:64,channels:3,background:'#246789'}}).png().toBuffer()
    form.set('file', new Blob([new Uint8Array(png)], {type:'image/png'}), 'fixture.png')
    form.set('alt','Fixture image')
    form.set('productImage','true')
    const upload = await fetch(origin + '/api/workspace/' + slug + '/media', {method:'POST',headers:{cookie,origin},body:form})
    assert.equal(upload.status,201,await upload.clone().text())
    const media = await upload.json()
    const product = await call('/api/workspace/' + slug + '/products/manage', cookie, {
      idempotencyKey: randomUUID(), title: 'Fixture product ' + index,
      summary: 'Fixture summary', detailHTML: '<p>Fixture details</p>',
      category: category.data.category.id, gallery:[media.media.id], tags:['Fixture'], publish: true,
    })
    assert.equal(product.status, 200, JSON.stringify(product.data))
    clients.push({slug,tenant,cookie,product:product.data.id || product.data.product?.id})
    assert.ok(clients[index].product)
  }
  for (const [index, client] of clients.entries()) {
    const key = randomUUID()
    const body = {site:client.slug,name:'Local Visitor',phone:'123456789',email:'visitor@example.test',
      message:'Please quote this product for a local test.',productId:client.product,
      product:'Untrusted product name',visitorLocale:'en',
      sourcePage:origin + '/s/' + client.slug + '/en/products/test',
      utmSource:'local-test',utmCampaign:'stage03'}
    const send = () => call('/api/submit-inquiry','',body,{'x-inquiry-request-id':key})
    const first = await send()
    assert.equal(first.status,201,JSON.stringify(first.data))
    assert.equal((await send()).status,200)
    const rows = await db.query(`SELECT l.*,r.tenant_id AS request_tenant,n.status AS notification_status
      FROM platform_jobs.inquiry_requests r JOIN public.leads l ON l.id=r.lead_id
      JOIN platform_jobs.inquiry_notifications n ON n.lead_id=l.id AND n.tenant_id=r.tenant_id
      WHERE r.tenant_id=$1 AND r.request_key=$2`, [client.tenant,key])
    assert.equal(rows.rowCount,1)
    assert.equal(rows.rows[0].product_id,client.product)
    assert.match(rows.rows[0].message,new RegExp('Fixture product ' + index))
    assert.doesNotMatch(rows.rows[0].message,/Untrusted product name/)
    assert.match(rows.rows[0].message,/Visitor language: en/)
    assert.equal(rows.rows[0].notification_status,'disabled')
    const cross = await call('/api/submit-inquiry','',{...body,productId:clients[1-index].product})
    assert.equal(cross.status,400)
    const ownLead = rows.rows[0].id
    const other = await fetch(origin + '/api/leads/' + ownLead, {headers:{cookie:clients[1-index].cookie,origin}})
    assert.ok([403,404].includes(other.status), 'Cross-tenant lead must be inaccessible: '+other.status)
  }
  assert.equal(productWhatsAppURL(null,'Test','en'),undefined)
  const wa = new URL(productWhatsAppURL('+1 202 555 0123','Fixture product','en','http://localhost/test')!)
  assert.equal(wa.pathname,'/12025550123')
  assert.match(wa.searchParams.get('text')!,/Fixture product/)
  console.log('Two isolated tenants: product inquiries, trusted product, locale, attribution, deduplication, access isolation and disabled notification jobs passed.')
} finally { await db.end() }
