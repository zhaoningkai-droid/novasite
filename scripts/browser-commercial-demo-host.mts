import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import { request } from 'node:http'

const base = process.env.COMMERCIAL_TEST_ORIGIN
if (base !== 'http://localhost:3199') throw new Error('Only the local test origin is allowed')
const admin = 'admin.o669.example'
const adminHeaders = { host: admin, origin: 'https://' + admin }
async function localFetch(path: string, init: RequestInit = {}, hostHeaders = adminHeaders) {
  const prepared = new Request(base + path, init)
  const body = init.body ? Buffer.from(await prepared.arrayBuffer()) : undefined
  const headers = Object.fromEntries(prepared.headers.entries())
  return new Promise<Response>((resolve, reject) => {
    const req = request('http://localhost:3199' + path, { method: init.method || 'GET',
      headers: { ...headers, ...hostHeaders } }, res => {
      const chunks: Buffer[] = []
      res.on('data', chunk => chunks.push(Buffer.from(chunk)))
      res.on('end', () => {
        const outputHeaders = new Headers()
        for (let i = 0; i < res.rawHeaders.length; i += 2) outputHeaders.append(res.rawHeaders[i], res.rawHeaders[i + 1])
        resolve(new Response(Buffer.concat(chunks), { status: res.statusCode, headers: outputHeaders }))
      })
    })
    req.on('error', reject)
    req.end(body)
  })
}
const adminFetch = (path: string, init: RequestInit = {}) => localFetch(path, init)
const login = await adminFetch('/api/login', {
  method: 'POST', headers: adminHeaders, redirect: 'manual',
  body: new URLSearchParams({ email: 'admin@example.test', password: 'local-test-password-123' }),
})
assert.equal(login.status, 303)
const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
const headers = { ...adminHeaders, cookie }
const form = new FormData()
const bytes = await sharp({ create: { width: 320, height: 180, channels: 3, background: '#2479aa' } }).png().toBuffer()
form.set('file', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), 'test.png')
const upload = await adminFetch('/api/platform/commercial/assets', { method: 'POST', headers, body: form })
assert.equal(upload.status, 200)
const asset = await upload.json()
const templates = await (await adminFetch('/api/templates?depth=0&where[key][equals]=power-705-v1', { headers })).json()
const templateId = templates.docs[0].id
const catalog = await (await adminFetch('/api/platform/commercial', {headers})).json()
const existing = catalog.catalog.find((c:any)=>c.template_id===templateId)
assert.equal((await adminFetch('/activate?token=local-test')).status,200)
assert.equal((await adminFetch('/showcase?category=test')).headers.get('location'),'https://demo.o669.example/showcase?category=test')
const saved = await adminFetch('/api/platform/commercial', { method: 'POST',
  headers: { ...headers, 'content-type': 'application/json' },
  body: JSON.stringify({ action: 'catalog', templateId, code: existing?.code || '991', name: 'power-705-v1',
    category: '测试', locale: 'zh', coverId: asset.id, visible: true }),
})
assert.equal(saved.status, 200, await saved.clone().text())
const item = await saved.json()
assert.ok(item?.visible)
const browser = await chromium.launch({ headless: true, args: [
  '--host-resolver-rules=MAP demo.o669.example 127.0.0.1', '--no-proxy-server',
] })
const origin = 'https://demo.o669.example'
try {
  const page = await browser.newPage()
  await page.route(origin + '/**', async route => {
    const incoming = route.request()
    const url = new URL(incoming.url())
    const response = await localFetch(url.pathname + url.search, {
      method: incoming.method(), headers: await incoming.allHeaders(),
      body: incoming.postDataBuffer() ? new Uint8Array(incoming.postDataBuffer()!) : undefined,
    }, { host: 'demo.o669.example', origin })
    await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers.entries()),
      body: Buffer.from(await response.arrayBuffer()) })
  })
  const root = await localFetch('/?category=test', {}, {host:'demo.o669.example',origin})
  assert.equal(root.status,307)
  assert.equal(root.headers.get('location'),origin+'/showcase?category=test')
  assert.match(root.headers.get('x-robots-tag') || '', /noindex/)
  const home = await page.goto(origin + '/showcase')
  assert.equal(home?.status(), 200)
  await page.getByText('power-705-v1').first().waitFor()
  const detail = await page.goto(origin + '/showcase/' + item.code)
  assert.equal(detail?.status(), 200)
  await page.locator('iframe').contentFrame().locator('body').waitFor()
  await page.locator('iframe').contentFrame().getByText(/让每一次配电/).first().waitFor()
  assert.equal((await page.goto(origin + '/workspace/companies'))?.status(), 404)
  assert.equal((await page.goto(origin + '/s/another-company/zh'))?.status(), 404)
  const denied = await page.evaluate(async () => (await fetch('/api/login', { method: 'POST' })).status)
  assert.equal(denied, 405)
  const hide = await adminFetch('/api/platform/commercial', { method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'catalog', templateId, code: item.code, name: item.display_name,
      category: item.category, summary: item.summary, locale: item.locale, coverId: item.cover_id, visible: false }),
  })
  assert.equal(hide.status, 200)
  assert.equal((await page.goto(origin + '/showcase/' + item.code))?.status(), 404)
  assert.equal((await page.goto(origin + '/template-demo/power-705-v1/zh'))?.status(), 404)
  console.log('Local demo host: catalog, preview, write denial and delisting passed')
} finally { await browser.close() }
