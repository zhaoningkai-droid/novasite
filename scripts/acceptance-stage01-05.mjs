import { chromium } from 'playwright'
import sharp from 'sharp'
import pg from 'pg'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'

if (process.env.STAGE05_MOCK_AI !== 'true') throw new Error('Synthetic AI fixture only')
const base = process.env.ACCEPTANCE_BASE_URL || 'http://127.0.0.1:3204'
const connectionString = process.env.ACCEPTANCE_DATABASE_URL
if (!connectionString) throw new Error('Set ACCEPTANCE_DATABASE_URL to the local isolated acceptance database.')
const databaseURL = new URL(connectionString)
if (!['127.0.0.1', 'localhost'].includes(databaseURL.hostname) || !decodeURIComponent(databaseURL.pathname.slice(1)).startsWith('acceptance_'))
  throw new Error('Refusing to run unless ACCEPTANCE_DATABASE_URL points to a local acceptance_* database.')
const db = new pg.Pool({ connectionString })
const run = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14).toLowerCase()
const out = `artifacts/novasite-stage01-05/${run}`
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ timeout: 30000, args: ['--disable-gpu'] })
const adminContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const admin = await adminContext.newPage()
const result = { run, orders: [], images: null, assertions: [] }
const { getPayload } = await import('payload')
const payloadConfig = (await import('../src/payload.config.ts')).default
const payload = await getPayload({ config: payloadConfig })
const { runOneProductTranslation, translationQueueAvailable } = await import('../src/platform/product-translation/jobs.ts')

async function executeTranslationQueue(tenantID) {
  assert.equal(await translationQueueAvailable(payload), true, 'translation queue and retry migration must be ready')
  const before = await db.query("SELECT count(*)::int AS n FROM platform_jobs.product_translation WHERE tenant_id=$1 AND status IN ('queued','running')", [tenantID])
  let loops = 0
  while (loops < 2000) {
    const pending = (await db.query("SELECT count(*)::int AS n FROM platform_jobs.product_translation WHERE tenant_id=$1 AND status IN ('queued','running')", [tenantID])).rows[0].n
    if (pending === 0) break
    const ran = await runOneProductTranslation(payload)
    if (!ran) await new Promise((resolve) => setTimeout(resolve, 250))
    loops++
  }
  const jobs = await db.query('SELECT status,source_locale,source->>\'resource\' AS resource,targets,states FROM platform_jobs.product_translation WHERE tenant_id=$1 ORDER BY created_at', [tenantID])
  const pending = jobs.rows.filter((job) => ['queued', 'running'].includes(job.status)).length
  assert.equal(pending, 0, `translation worker must drain ${pending} pending jobs`)
  assert.ok(jobs.rowCount > 0, 'AI build must actually submit product and whole-site translation tasks')
  assert.ok(jobs.rows.every((job) => job.source_locale === 'en'), 'English-first site must translate from English source content')
  const failed = jobs.rows.filter((job) => ['failed', 'partial'].includes(job.status))
  assert.deepEqual(failed.map((job) => ({ status: job.status, resource: job.resource })), [], 'all translation jobs should complete with the synthetic provider')
  return { submitted: before.rows[0].n, jobs: jobs.rowCount, completed: jobs.rows.filter((job) => job.status === 'completed').length, loops }
}

function fixtureImage(index) {
  const color = `#${((index * 2654435761) >>> 0).toString(16).padStart(8, '0').slice(0, 6)}`
  const label = String(index).padStart(3, '0')
  const svg = Buffer.from(`<svg width="640" height="640"><rect width="640" height="640" fill="${color}"/><text x="32" y="350" font-size="84" fill="white">QA ${label}</text></svg>`)
  return sharp({ create: { width: 640, height: 640, channels: 3, background: color } }).composite([{ input: svg }]).png().toBuffer()
}

async function uploadImages(page, files) {
  const input = page.locator('input[type=file][accept="image/*"]')
  const responsePromise = page.waitForResponse((response) => response.url().includes('/api/platform/ai-builder/upload') && response.request().method() === 'POST', { timeout: 120000 })
  await input.setInputFiles(files)
  const response = await responsePromise
  assert.equal(response.status(), 200, `Upload batch of ${files.length} images must succeed`)
  await page.waitForFunction(() => {
    const button = [...document.querySelectorAll('button')].find((item) => item.textContent?.includes('AI 智能分析并生成整站草稿'))
    return Boolean(button && !button.disabled)
  }, null, { timeout: 120000 })
}

async function createPreview(order, count, locales, withImages) {
  const slug = `acceptance-order-${order.toLowerCase()}-${run}`
  const rawText = `ACCEPTANCE_ORDER=${order}\nSITE_SLUG=${slug}\nPRODUCT_COUNT=${count}\nSynthetic QA only. This file contains ${count} explicit, numbered product models and no real customer facts.\nOrder ${order} fixture company.`
  const headers = { origin: base, 'content-type': 'application/json' }
  const created = await adminContext.request.post(`${base}/api/platform/ai-builder/sessions`, { headers, data: { title: `Acceptance order ${order}`, rawText, targetLocales: locales, defaultLocale: 'en' } })
  assert.equal(created.status(), 201)
  const sessionID = (await created.json()).session.id
  let imageCount = 0
  const expected = []
  let uploadedImages = []
  if (withImages) {
    const main = []
    for (let i = 1; i <= 60; i++) {
      const sku = `SKU-${String(i).padStart(4, '0')}`
      main.push({ name: `${sku}.png`, mimeType: 'image/png', buffer: await fixtureImage(i) })
      if (i <= 10) expected.push({ sku, filenames: [`${sku}.png`, `${sku}-angle-2.png`, `${sku}-angle-3.png`] })
      else expected.push({ sku, filenames: [`${sku}.png`] })
    }
    const angles = []
    for (let i = 1; i <= 10; i++) {
      const sku = `SKU-${String(i).padStart(4, '0')}`
      angles.push({ name: `${sku}-angle-2.png`, mimeType: 'image/png', buffer: await fixtureImage(100 + i) })
      angles.push({ name: `${sku}-angle-3.png`, mimeType: 'image/png', buffer: await fixtureImage(200 + i) })
    }
    for (const batch of [main, angles]) {
      const form = new FormData()
      form.set('sessionId', sessionID)
      form.set('kind', 'image')
      for (const file of batch) form.append('files', new Blob([file.buffer], { type: file.mimeType }), file.name)
      const cookieHeader = (await adminContext.cookies()).map(({ name, value }) => `${name}=${value}`).join('; ')
      const response = await fetch(`${base}/api/platform/ai-builder/upload`, { method: 'POST', headers: { origin: base, cookie: cookieHeader }, body: form })
      assert.equal(response.status, 200, `Upload batch of ${batch.length} synthetic images`)
      uploadedImages.push(...(await response.json()).images)
    }
    imageCount = main.length + angles.length
  }
  const analyzed = await adminContext.request.post(`${base}/api/platform/ai-builder/analyze`, { headers, data: { sessionId: sessionID, rawText, uploadedImages, targetLocales: locales, defaultLocale: 'en' } })
  assert.equal(analyzed.status(), 200, await analyzed.text())
  const analyzedSession = (await analyzed.json()).session
  assert.equal(analyzedSession.aiDraft.products.length, count)
  let draft = analyzedSession.aiDraft
  if (withImages) {
    const byName = new Map(uploadedImages.map((image) => [image.filename, image]))
    draft = { ...draft, products: draft.products.map((product, index) => {
      const item = expected[index]
      assert.equal(product.model, item.sku)
      const images = item.filenames.map((filename) => byName.get(filename))
      assert.ok(images.every(Boolean), `All image filenames exist for ${item.sku}`)
      return { ...product, imageMediaIds: images.map((image) => image.id), imageMediaId: images[0].id, imageUrl: images[0].url }
    }) }
    const saved = await adminContext.request.patch(`${base}/api/platform/ai-builder/sessions`, { headers, data: { id: sessionID, title: draft.companyName, rawText, uploadedImages, aiDraft: draft, selectedTemplateKey: analyzedSession.selectedTemplateKey, targetLocales: locales, defaultLocale: 'en' } })
    assert.equal(saved.status(), 200)
    result.images = { uploaded: imageCount, expectedDistinct: new Set(expected.flatMap((item) => item.filenames)).size, mapped: expected.length, primaryMapped: expected.filter((item) => item.filenames.length >= 1).length, extraAnglePairs: expected.filter((item) => item.filenames.length === 3).length }
  }
  const templateKey = analyzedSession.selectedTemplateKey
  const built = await adminContext.request.post(`${base}/api/platform/ai-builder/build`, { headers, data: { sessionId: sessionID, draft, selectedTemplateKey: templateKey, targetLocales: locales, defaultLocale: 'en', autoTranslate: true }, timeout: 180000 })
  assert.equal(built.status(), 200, await built.text())
  const session = (await adminContext.request.get(`${base}/api/platform/ai-builder/sessions?id=${sessionID}`)).ok() ? (await (await adminContext.request.get(`${base}/api/platform/ai-builder/sessions?id=${sessionID}`)).json()).session : null
  assert.ok(session?.tenantId, `Preview tenant for order ${order} must exist`)
  if (session.buildSummary.previewUrl) {
    await admin.goto(new URL(session.buildSummary.previewUrl, base).href, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await admin.screenshot({ path: `${out}/order-${order.toLowerCase()}-preview-home.png`, fullPage: true })
  }
  const tenantRow = (await db.query(`SELECT t.id,t.name,t.slug,t.status,t.selected_template_id,t.default_locale,
    COALESCE(to_json(array_agg(el.value ORDER BY el."order") FILTER(WHERE el.value IS NOT NULL)), '[]'::json) AS enabled_locales
    FROM tenants t LEFT JOIN tenants_enabled_locales el ON el.parent_id=t.id WHERE t.id=$1
    GROUP BY t.id`, [session.tenantId])).rows[0]
  assert.ok(tenantRow)
  assert.equal(tenantRow.status, 'building')
  if (withImages) {
    const payload = await db.query('SELECT p.id,p.model,l.title FROM products p JOIN products_locales l ON l._parent_id=p.id AND l._locale=$2 WHERE p.tenant_id=$1 ORDER BY p.id', [tenantRow.id, tenantRow.default_locale])
    assert.equal(payload.rowCount, 60)
    const links = await db.query(`SELECT p.model,m.alt AS image_label FROM products p
      LEFT JOIN products_rels r ON r.parent_id=p.id AND r.path='gallery'
      LEFT JOIN media m ON m.id=r.media_id WHERE p.tenant_id=$1 ORDER BY p.id,r."order"`, [tenantRow.id])
    const byModel = new Map()
    for (const row of links.rows) if (row.image_label) byModel.set(row.model, [...(byModel.get(row.model) || []), row.image_label])
    for (const item of expected) assert.deepEqual(byModel.get(item.sku), item.filenames.map((filename) => filename.replace(/\.png$/, '')), `Exact main/angle image ordering for ${item.sku}`)
  }
  const confirmed = await adminContext.request.post(`${base}/api/platform/ai-builder/action`, { headers: { origin: base, 'content-type': 'application/json' }, data: { action: 'set-status', sessionId: session.id, status: 'confirmed' } })
  assert.equal(confirmed.status(), 200)
  const template = await db.query('SELECT id FROM templates WHERE key=$1', [session.selectedTemplateKey])
  assert.ok(template.rows[0])
  const price = order === 'A' ? 149900 : 89900
  const renewal = order === 'A' ? 39900 : 29900
  const email = `acceptance-${order.toLowerCase()}-${run}@example.test`
  const clientRecord = await adminContext.request.post(`${base}/api/platform/commercial`, { headers: { origin: base, 'content-type': 'application/json' }, data: {
    action: 'client', tenantId: tenantRow.id, plan: order === 'A' ? 'pro' : 'standard', tier: 'activity', dealFen: price,
    renewalFen: renewal, stage: 'preparing', contactName: 'Synthetic test contact', contactMethod: 'test only',
    source: 'local acceptance fixture', lifecycleEnabled: false,
  } })
  assert.equal(clientRecord.status(), 200, await clientRecord.text())
  const firstPaymentRequest = randomUUID()
  const firstPayment = await adminContext.request.post(`${base}/api/platform/commercial`, { headers: { origin: base, 'content-type': 'application/json' }, data: {
    action: 'receipt', requestId: firstPaymentRequest, tenantId: tenantRow.id, kind: 'build', amountFen: price / 2,
    paidAt: new Date().toISOString().slice(0, 10),
  } })
  assert.equal(firstPayment.status(), 200, await firstPayment.text())
  assert.equal((await db.query('SELECT count(*)::int n FROM platform_commercial.clients WHERE tenant_id=$1', [tenantRow.id])).rows[0].n, 1)
  assert.equal((await db.query("SELECT sum(amount_fen)::int n FROM platform_commercial.receipts WHERE tenant_id=$1 AND kind='build'", [tenantRow.id])).rows[0].n, price / 2,
    'commercial record and first payment must be recordable before translation is complete')
  result.assertions.push(`Order ${order}: commercial client and first payment registered before translation completion.`)
  const provisionRequest = randomUUID()
  const provisionPayload = {
    action: 'provision', requestId: provisionRequest, existingTenantId: tenantRow.id, name: tenantRow.name, slug: tenantRow.slug,
    email, customerAccount: email, customerPassword: `qa-${run}-password`, templateId: Number(template.rows[0].id),
    plan: order === 'A' ? 'pro' : 'standard', tier: 'activity', dealFen: price, renewalFen: renewal,
    locales: tenantRow.enabled_locales, contactName: 'Synthetic test contact', contactMethod: 'test only', source: 'local acceptance fixture',
  }
  const beforeTranslationOpen = await adminContext.request.post(`${base}/api/platform/commercial`, { headers: { origin: base, 'content-type': 'application/json' }, data: provisionPayload })
  assert.equal(beforeTranslationOpen.status(), 409, 'quality gate must defer customer account provisioning until all language navigation exists')
  result.assertions.push(`Order ${order}: account opening is quality-gated before translation without blocking order and first payment.`)
  const translation = await executeTranslationQueue(tenantRow.id)
  const navigationLocales = (await db.query('SELECT locale_code FROM site_navigation WHERE tenant_id=$1', [tenantRow.id])).rows.map((row) => row.locale_code).sort()
  assert.deepEqual(navigationLocales, [...locales].sort(), `navigation docs exist in every requested language for order ${order}`)
  for (const locale of locales.filter((value) => value !== tenantRow.default_locale)) {
    const localized = await db.query('SELECT count(*)::int AS n FROM products p JOIN products_locales l ON l._parent_id=p.id AND l._locale=$2 WHERE p.tenant_id=$1 AND length(trim(l.title))>0', [tenantRow.id, locale])
    assert.equal(localized.rows[0].n, count, `all ${count} products have ${locale} text written to Payload locales`)
  }
  for (const locale of locales.filter((value) => value !== tenantRow.default_locale)) {
    const nav = await db.query(`SELECT src.label AS source_label,translated.label AS translated_label
      FROM site_navigation sn
      JOIN site_navigation_items src ON src._parent_id=sn.id
      JOIN site_navigation target ON target.tenant_id=sn.tenant_id AND target.locale_code=$2
      JOIN site_navigation_items translated ON translated._parent_id=target.id AND translated._order=src._order
      WHERE sn.tenant_id=$1 AND sn.locale_code=$3 ORDER BY src._order LIMIT 1`, [tenantRow.id, locale, tenantRow.default_locale])
    assert.ok(nav.rows[0]?.translated_label, `target navigation content must exist for ${locale}`)
    assert.notEqual(nav.rows[0].translated_label, nav.rows[0].source_label, `target navigation content must differ from ${tenantRow.default_locale}`)
  }
  if (order === 'B') assert.equal(translation.jobs > 0, true, 'bilingual order B must generate English-to-Chinese translation jobs')
  const provision = await adminContext.request.post(`${base}/api/platform/commercial`, { headers: { origin: base, 'content-type': 'application/json' }, data: provisionPayload })
  assert.equal(provision.status(), 200, await provision.text())
  assert.equal((await provision.json()).tenantId, tenantRow.id, 'formal commercial opening must reuse the preview tenant')
  const balance = await adminContext.request.post(`${base}/api/platform/commercial`, { headers: { origin: base, 'content-type': 'application/json' }, data: { action: 'receipt', requestId: randomUUID(), tenantId: tenantRow.id, kind: 'build', amountFen: price / 2, paidAt: new Date().toISOString().slice(0, 10) } })
  assert.equal(balance.status(), 200, await balance.text())
  const published = await adminContext.request.post(`${base}/api/platform/ai-builder/action`, { headers: { origin: base, 'content-type': 'application/json' }, data: { action: 'publish', sessionId: session.id } })
  assert.equal(published.status(), 200, await published.text())
  const commercial = (await db.query('SELECT plan,deal_fen,project_stage,offer_snapshot,modules FROM platform_commercial.clients WHERE tenant_id=$1', [tenantRow.id])).rows[0]
  assert.equal(commercial.plan, order === 'A' ? 'pro' : 'standard')
  assert.equal(commercial.deal_fen, price)
  assert.equal(commercial.project_stage, 'preparing', 'Publishing a website must not mark package fulfillment complete')
  assert.equal(commercial.offer_snapshot.renewalFen, renewal)
  const received = await db.query("SELECT sum(amount_fen)::int AS amount,count(*)::int AS n FROM platform_commercial.receipts WHERE tenant_id=$1 AND kind='build'", [tenantRow.id])
  assert.equal(received.rows[0].amount, price)
  assert.equal(received.rows[0].n, 2)
  const entitlement = (await db.query('SELECT enable_geo,enable_video,enable_social,max_locales FROM platform_commercial.tenant_entitlements WHERE tenant_id=$1', [tenantRow.id])).rows[0]
  assert.equal(entitlement.enable_geo, false)
  assert.equal(entitlement.enable_video, false)
  assert.equal(entitlement.enable_social, false)
  assert.equal(entitlement.max_locales, locales.length)
  const dup = await adminContext.request.post(`${base}/api/platform/commercial`, { headers: { origin: base, 'content-type': 'application/json' }, data: { action: 'provision', requestId: randomUUID(), existingTenantId: tenantRow.id, name: tenantRow.name, slug: tenantRow.slug, email: `duplicate-${email}`, customerAccount: `duplicate-${email}`, customerPassword: `qa-${run}-password`, templateId: Number(template.rows[0].id), plan: order === 'A' ? 'pro' : 'standard', tier: 'activity', dealFen: price, renewalFen: renewal, locales: tenantRow.enabled_locales } })
  assert.equal(dup.status(), 409)
  const publicStatus = await adminContext.request.get(`${base}/s/${tenantRow.slug}/${tenantRow.default_locale}`)
  assert.equal(publicStatus.status(), 200)
  const customerContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const login = await customerContext.request.post(`${base}/api/login`, { form: { email, password: `qa-${run}-password`, redirect: '/workspace/companies' }, maxRedirects: 0 })
  assert.equal(login.status(), 303)
  const customer = await customerContext.newPage()
  await customer.goto(`${base}/workspace/${tenantRow.slug}/website/content`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await customer.screenshot({ path: `${out}/order-${order.toLowerCase()}-customer-content-mobile.png`, fullPage: true })
  assert.equal(await customer.getByRole('heading', { name: /产品管理/ }).count(), 1)
  assert.equal(await customer.getByRole('link', { name: 'GEO优化' }).count(), 0)
  const privateCommercial = await customerContext.request.get(`${base}/api/platform/commercial`)
  assert.equal(privateCommercial.status(), 403)
  await customerContext.close()
  const rowCount = (await db.query('SELECT count(*)::int n FROM tenants WHERE id=$1', [tenantRow.id])).rows[0].n
  assert.equal(rowCount, 1)
  result.orders.push({ order, tenant: tenantRow.id, slug: tenantRow.slug, plan: commercial.plan, totalFen: price, renewalFen: renewal, firstPaymentFen: price / 2, receivedFen: received.rows[0].amount, productCount: count, publicStatus: publicStatus.status(), customerLogin: login.status(), projectStageAfterPublish: commercial.project_stage, localeCount: entitlement.max_locales, sessionID: session.id, translation })
  return tenantRow
}

try {
  const login = await adminContext.request.post(`${base}/api/login`, { form: { email: 'stage04-admin@example.test', password: 'local-stage04-password', redirect: '/workspace/ai-builder' }, maxRedirects: 0 })
  assert.equal(login.status(), 303)
  await admin.goto(`${base}/workspace/ai-builder`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await admin.getByRole('heading', { name: 'AI 智能填站工作台' }).waitFor()
  const scenarios = [
    { order: 'A', count: 60, locales: ['en', 'es', 'de', 'fr', 'ru'], withImages: true },
    { order: 'B', count: 30, locales: ['zh', 'en'], withImages: false },
  ]
  const tenants = []
  for (const scenario of scenarios) {
    try {
      const tenant = await createPreview(scenario.order, scenario.count, scenario.locales, scenario.withImages)
      tenants.push({ order: scenario.order, tenantId: tenant.id, status: 'passed' })
    } catch (error) {
      tenants.push({ order: scenario.order, status: 'failed', error: error instanceof Error ? error.message : String(error) })
    }
  }
  result.assertions.push('Order A and Order B are executed independently. Each failure is collected and does not stop the other scenario.')
  await admin.screenshot({ path: `${out}/admin-commerce-dashboard.png`, fullPage: true })
  await (await db.query('SELECT 1')).rows
  const output = { ...result, scenarios: tenants, tenantIDsDistinct: tenants.filter((item) => item.status === 'passed').length === 2 && tenants[0].tenantId !== tenants[1].tenantId, screenshotDir: out }
  await mkdir(out, { recursive: true })
  const { writeFile } = await import('node:fs/promises')
  await writeFile(`${out}/results.json`, JSON.stringify(output, null, 2))
  console.log('STAGE01_05_ORDER_FLOW_RESULTS', JSON.stringify(output))
} finally {
  await payload.destroy()
  await adminContext.close()
  await browser.close()
  await db.end()
}
