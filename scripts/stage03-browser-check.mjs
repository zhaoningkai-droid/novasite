import assert from 'node:assert/strict'
import pg from 'pg'
import { chromium } from 'playwright'

const url = process.env.DATABASE_URL
if (url !== 'postgres://postgres:localtest@127.0.0.1:63150/commercial_app' ||
    process.env.COMMERCIAL_TEST_ORIGIN !== 'http://localhost:3199') throw Error('Isolated stage 03 only')
const db = new pg.Pool({connectionString:url})
let browser
let tenant
try {
  const result = await db.query(`SELECT t.id,t.slug,t.status,t.contact_whatsapp,t.seo_indexing_enabled,
    p.slug AS product_slug,p.id AS product_id FROM tenants t JOIN products p ON p.tenant_id=t.id
    WHERE t.slug LIKE 'stage03-%' ORDER BY t.id DESC LIMIT 1`)
  tenant = result.rows[0]
  assert.ok(tenant)
  await db.query("UPDATE tenants SET status='published',contact_whatsapp='+1 202 555 0123',seo_indexing_enabled=true WHERE id=$1",[tenant.id])
  const base = 'http://127.0.0.1:3199/s/' + tenant.slug + '/zh'
  browser = await chromium.launch()
  const page = await browser.newPage({viewport:{width:390,height:844}})
  const home = await page.goto(base)
  assert.equal(home.status(),200)
  await page.locator('.it-menu-button').click()
  await page.locator('.it-menu-button').click()
  const list = await page.goto(base + '/products')
  assert.equal(list.status(),200)
  const link = page.locator('a[href*="/products/' + tenant.product_slug + '"]').first()
  await link.click()
  await page.waitForURL('**/products/' + tenant.product_slug)
  const title = await page.locator('h1').innerText()
  await page.locator('.it-language button').click()
  await page.locator('#it-language-list a[lang="en"]').click()
  await page.waitForURL('**/en/products/' + tenant.product_slug)
  assert.equal(await page.locator('h1').innerText(),title)
  assert.match(await page.locator('meta[name="robots"]').getAttribute('content'),/noindex/)
  await page.locator('.it-language button').click()
  await page.locator('#it-language-list a[lang="zh"]').click()
  await page.waitForURL('**/zh/products/' + tenant.product_slug)
  const zoom = page.getByRole('button',{name:'放大图片'}).first()
  await zoom.click()
  assert.equal(await page.locator('dialog[open]').count(),1)
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('dialog[open]').count(),0)
  const whatsapp = new URL(await page.locator('.it-product-actions a[href^="https://wa.me/"]').getAttribute('href'))
  assert.equal(whatsapp.pathname,'/12025550123')
  assert.match(whatsapp.searchParams.get('text'),/Fixture product/)
  assert.match(whatsapp.searchParams.get('text'),/\/products\//)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390)
  const canonical = page.locator('link[rel="canonical"]')
  await canonical.waitFor({state:'attached',timeout:15000})
  assert.match(await canonical.getAttribute('href'),new RegExp(tenant.product_slug))
  assert.ok(await page.locator('script[type="application/ld+json"]').count())
  // Submit through the actual form with synthetic data, without enabling email delivery.
  await page.locator('#inquiry form').first().scrollIntoViewIfNeeded()
  const form = page.locator('#inquiry form').first()
  await form.locator('[name="name"]').fill('Browser fixture')
  await form.locator('[name="email"]').fill('browser@example.test')
  if (await form.locator('[name="phone"]').getAttribute('required') !== null)
    await form.locator('[name="phone"]').fill('12025550123')
  await form.locator('[name="message"]').fill('Please quote this isolated test product.')
  await page.route('**/api/submit-inquiry', route => route.abort('failed'))
  const failed = page.waitForEvent('requestfailed', r => r.url().includes('/api/submit-inquiry'))
  await form.locator('button[type="submit"]').click()
  await failed
  await page.unroute('**/api/submit-inquiry')
  await form.locator('button[type="submit"]:not([disabled])').waitFor()
  assert.equal(await form.locator('[name="message"]').inputValue(),'Please quote this isolated test product.')
  const responsePromise = page.waitForResponse(r=>r.url().includes('/api/submit-inquiry') && r.request().method()==='POST')
  await form.locator('button[type="submit"]').click()
  const response = await responsePromise
  assert.equal(response.status(),201,await response.text())
  const lead = await db.query("SELECT product_id FROM leads WHERE tenant_id=$1 AND email='browser@example.test' ORDER BY id DESC LIMIT 1",[tenant.id])
  assert.equal(lead.rows[0].product_id,tenant.product_id)
  const sitemap = await fetch('http://127.0.0.1:3199/s/'+tenant.slug+'/sitemap.xml')
  assert.equal(sitemap.status,200)
  assert.match(await sitemap.text(),new RegExp(tenant.product_slug))
  console.log('Mobile browser: navigation, list, detail, zoom/Escape, WhatsApp, SEO, inquiry and sitemap passed.')
} finally {
  if (browser) await browser.close()
  if (tenant) await db.query('UPDATE tenants SET status=$1,contact_whatsapp=$2,seo_indexing_enabled=$3 WHERE id=$4',
    [tenant.status,tenant.contact_whatsapp,tenant.seo_indexing_enabled,tenant.id])
  await db.end()
}
