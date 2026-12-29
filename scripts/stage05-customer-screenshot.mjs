import { chromium } from 'playwright'
import assert from 'node:assert/strict'

if (process.env.STAGE05_MOCK_AI !== 'true') throw Error('Isolated local test only')
const base = 'http://127.0.0.1:3204'
const browser = await chromium.launch({ timeout: 30000, args: ['--disable-gpu'] })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
try {
  const login = await context.request.post(base + '/api/login', {
    form: { email: 'customer-a@example.test', password: 'local-stage04-password', redirect: '/workspace/stage05-synthetic-c-2/website/content' },
    maxRedirects: 0,
  })
  assert.equal(login.status(), 303)
  await context.addCookies([{ name: 'payload-tenant', value: '11', url: base }])
  await page.goto(base + '/workspace/stage05-synthetic-c-2/website/content', { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.getByRole('heading').first().waitFor({ timeout: 60000 })
  await page.screenshot({ path: 'artifacts/novasite-stage05/10-C-customer-backend-product-list.png', fullPage: true })
  const titles = await page.locator('body').innerText()
  assert.match(titles, /Synthetic Fastener 060/)
  assert.match(titles, /Synthetic Fastener 051/)
  console.log(JSON.stringify({ customerBackend: page.url(), productRows: await page.locator('tbody tr').count(), includesFirst: titles.includes('HX-M12 Bolt'), includesLast: titles.includes('Synthetic Fastener 060') }))
} finally {
  await context.close()
  await browser.close()
}
