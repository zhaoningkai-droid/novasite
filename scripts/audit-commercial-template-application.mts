import assert from 'node:assert/strict'
import { Pool } from 'pg'
import { randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'

const base = process.env.COMMERCIAL_TEST_ORIGIN
const url = process.env.DATABASE_URL
if (base !== 'http://localhost:3199' || !url || new URL(url).hostname !== '127.0.0.1' ||
    new URL(url).port !== '63150' || new URL(url).pathname !== '/commercial_app')
  throw new Error('Only the isolated local commercial_app is allowed')

const keys = ['power-engineering-v1', 'precision-light-v1', 'executive-industrial-pro-v1',
  'atelier-industry-v1', 'allynav-v1', 'interior-575-v1', 'power-705-v1', 'autoparts-571-v1',
  'machinery-710-v1', 'solar-test-655-v1', 'plush-607-v1', 'plush-712-v1',
  'trinasolar-energy-v1', 'spec-supply-v1']
const db = new Pool({ connectionString: url })
try {
  const tenant = (await db.query("SELECT id,slug,selected_template_id,contact_email,branding_logo_id FROM tenants WHERE slug LIKE 'delivery-%' AND status='published' ORDER BY id DESC LIMIT 1")).rows[0]
  assert.ok(tenant?.selected_template_id, 'Run the isolated delivery smoke first')
  const product = (await db.query("SELECT p.slug,l.title FROM products p JOIN products_locales l ON l._parent_id=p.id AND l._locale='zh' WHERE p.tenant_id=$1 LIMIT 1", [tenant.id])).rows[0]
  assert.ok(product?.slug, 'Run the isolated delivery smoke first')
  const media = (await db.query('SELECT id,filename FROM media WHERE tenant_id=$1 AND mime_type LIKE \'image/%\' LIMIT 1', [tenant.id])).rows[0]
  assert.ok(media?.filename, 'Run the isolated delivery smoke to upload an image first')
  const login = await fetch(base + '/api/login', {
    method: 'POST', headers: { origin: base }, redirect: 'manual',
    body: new URLSearchParams({ email: 'admin@example.test', password: 'local-test-password-123' }),
  })
  assert.equal(login.status, 303)
  const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  async function post(path: string, body: unknown) {
    const response = await fetch(base + path, { method: 'POST', redirect: 'manual',
      headers: { cookie, origin: base!, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const data = await response.json()
    assert.ok(response.ok, path + ' ' + response.status + ' ' + JSON.stringify(data))
    return data
  }
  const ids = new Map<string, number>()
  for (const key of keys) {
    const existing = (await db.query('SELECT id FROM templates WHERE key=$1', [key])).rows[0]
    if (existing) ids.set(key, existing.id)
    else {
      const created = await post('/api/templates', { key, name: 'Local audit ' + key,
        version: '1.0.0', schemaVersion: 1, industry: 'general-b2b', status: 'published' })
      ids.set(key, created.doc.id)
    }
  }
  const apply = (id: number) => post('/api/apply-template', { tenantId: tenant.id, templateId: id })
  const empty = await post('/api/workspace/companies', { name: 'Empty audit company', slug: 'empty-audit-' + randomUUID() })
  const evidence: Array<Record<string, unknown>> = []
  try {
    await db.query('UPDATE tenants SET contact_email=$1,branding_logo_id=$2 WHERE id=$3 AND slug=$4',
      ['delivery-audit@example.test', media.id, tenant.id, tenant.slug])
    for (const key of keys) {
      await apply(ids.get(key)!)
      for (const suffix of ['', '/products', '/products/' + encodeURIComponent(product.slug), '/contact']) {
        const response = await fetch(base + '/s/' + tenant.slug + '/zh' + suffix)
        const html = await response.text()
        assert.equal(response.status, 200, key + suffix)
        assert.ok(html.includes('Delivery test'), key + suffix + ' missing tenant identity')
        if (!suffix) assert.ok(html.includes(media.filename), key + ' missing tenant logo')
        if (suffix.startsWith('/products/')) assert.ok(html.includes(product.title), key + ' missing product details')
        if (suffix === '/contact') assert.ok(html.includes('delivery-audit@example.test'), key + ' missing contact')
      }
      const emptyPreview = await fetch(base + '/template-preview/' + empty.company.slug + '/' + key + '/zh', {
        headers: { cookie }, redirect: 'manual',
      })
      const emptyHTML = await emptyPreview.text()
      assert.equal(emptyPreview.status, 200, key + ' empty preview status')
      assert.ok(emptyHTML.includes('Empty audit company') && !emptyHTML.includes(product.title), key + ' empty preview contamination')
      const demo = await fetch(base + '/template-demo/' + key + '/zh', { redirect: 'manual' })
      const preview = await fetch(base + '/template-preview/' + tenant.slug + '/' + key + '/zh', {
        headers: { cookie }, redirect: 'manual',
      })
      const previewHTML = await preview.text()
      assert.equal(preview.status, 200, key + ' company preview')
      assert.ok(previewHTML.includes('Delivery test'), key + ' preview identity')
      evidence.push({ key, locale: 'zh', demo: { path: '/template-demo/' + key + '/zh',
        status: demo.status, location: demo.headers.get('location') },
        preview: { path: '/template-preview/{company}/' + key + '/zh', status: preview.status, login: true },
        site: { path: '/s/{site}/zh', status: 200, login: false, companyLogo: true,
          productDetail: true, contact: true, emptyPreview: true } })
      console.log(key, 'application and public pages passed')
    }
    await writeFile('docs/evidence/customer-v1/step-01/company-application-audit.json', JSON.stringify(evidence, null, 2) + '\n')
  } finally {
    try { await apply(tenant.selected_template_id) }
    finally {
      await db.query('UPDATE tenants SET contact_email=$1,branding_logo_id=$2 WHERE id=$3 AND slug=$4',
        [tenant.contact_email, tenant.branding_logo_id, tenant.id, tenant.slug])
    }
  }
} finally { await db.end() }
