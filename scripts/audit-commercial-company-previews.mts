import assert from 'node:assert/strict'
import { Pool } from 'pg'

const base = process.env.COMMERCIAL_TEST_ORIGIN
const url = process.env.DATABASE_URL
if (base !== 'http://localhost:3199' || !url || new URL(url).hostname !== '127.0.0.1' ||
    new URL(url).port !== '63150' || new URL(url).pathname !== '/commercial_app')
  throw new Error('Only the isolated local commercial_app is allowed')

const db = new Pool({ connectionString: url })
try {
  const result = await db.query("SELECT slug FROM tenants WHERE slug LIKE 'delivery-%' AND status='published' ORDER BY id DESC LIMIT 1")
  const slug = result.rows[0]?.slug
  assert.ok(slug, 'Run smoke-commercial-delivery.mts first')
  const product = await db.query('SELECT p.slug FROM products p JOIN tenants t ON t.id=p.tenant_id WHERE t.slug=$1 LIMIT 1', [slug])
  assert.ok(product.rows[0]?.slug, 'Run smoke-commercial-delivery.mts to create a product first')
  const login = await fetch(base + '/api/login', {
    method: 'POST', headers: { origin: base }, redirect: 'manual',
    body: new URLSearchParams({ email: 'admin@example.test', password: 'local-test-password-123' }),
  })
  assert.equal(login.status, 303)
  const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  const keys = ['power-705-v1', 'autoparts-571-v1', 'machinery-710-v1', 'solar-test-655-v1',
    'interior-575-v1', 'plush-607-v1', 'plush-712-v1', 'allynav-v1', 'trinasolar-energy-v1', 'spec-supply-v1']
  for (const key of keys) {
    const root = base + '/template-preview/' + slug + '/' + key + '/zh'
    for (const suffix of ['', '/products', '/products/' + encodeURIComponent(product.rows[0].slug), '/contact']) {
      const response = await fetch(root + suffix, { headers: { cookie }, redirect: 'manual' })
      const html = await response.text()
      assert.equal(response.status, 200, key + suffix + ' status')
      assert.ok(html.includes('Delivery test'), key + suffix + ' missing company identity')
      assert.ok(!response.headers.get('location'), key + suffix + ' redirected')
    }
    const anonymous = await fetch(root, { redirect: 'manual' })
    assert.ok([302, 303, 307, 308, 401, 403, 404].includes(anonymous.status), key + ' anonymous access')
    console.log(key, 'company preview and access passed')
  }
  const executive = await fetch(base + '/template-preview/' + slug + '/executive-industrial-pro-v1/zh', {
    headers: { cookie }, redirect: 'manual',
  })
  const executiveHTML = await executive.text()
  assert.equal(executive.status, 200)
  assert.ok(executiveHTML.includes('Delivery test') && executiveHTML.includes('executive-customer'))
  console.log('executive-industrial-pro-v1 company preview passed')
} finally { await db.end() }
