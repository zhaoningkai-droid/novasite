import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
const url=process.env.DATABASE_URL
if (!url || new URL(url).hostname!=='127.0.0.1' || new URL(url).pathname!=='/commercial_app' ||
  process.env.COMMERCIAL_TEST_ORIGIN!=='http://localhost:3199') throw new Error('Isolated local environment required')
const db=new pg.Pool({connectionString:url})
try {
  const clients=(await db.query(`SELECT t.id,t.slug FROM public.tenants t JOIN platform_commercial.clients c ON c.tenant_id=t.id
    WHERE t.status<>'suspended' ORDER BY t.id LIMIT 2`)).rows
  assert.equal(clients.length,2)
  for (const client of clients) {
    const key=randomUUID()
    const body={site:client.slug,name:'Local Test',email:'test@example.test',company:'Test',
      phone:'123456789',message:'Please send a quotation for this product.',sourcePage:'/zh/contact'}
    const send=()=>fetch('http://localhost:3199/api/submit-inquiry',{method:'POST',headers:{'content-type':'application/json','x-inquiry-request-id':key},body:JSON.stringify(body)})
    const first=await send(), second=await send()
    assert.equal(first.status,201,await first.text())
    assert.equal(second.status,200,await second.text())
    const stored=await db.query('SELECT tenant_id,lead_id FROM platform_jobs.inquiry_requests WHERE request_key=$1',[key])
    assert.equal(stored.rowCount,1)
    assert.equal(stored.rows[0].tenant_id,client.id)
    const notifications=await db.query('SELECT status FROM platform_jobs.inquiry_notifications WHERE lead_id=$1 AND tenant_id=$2',[stored.rows[0].lead_id,client.id])
    assert.equal(notifications.rowCount,1)
    assert.equal(notifications.rows[0].status,'disabled')
  }
  console.log('Two isolated tenants: inquiry persistence, deduplication and disabled notification verified')
} finally { await db.end() }
