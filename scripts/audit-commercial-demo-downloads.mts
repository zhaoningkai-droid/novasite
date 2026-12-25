import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'

const origin = process.env.COMMERCIAL_TEST_ORIGIN
if (origin !== 'http://localhost:3199') throw new Error('Isolated local origin required')
const browser = await chromium.launch()
const results: object[] = []
try {
 for (const key of ['power-705-v1','autoparts-571-v1']) {
  for (const width of [1440,390]) {
   const context = await browser.newContext({viewport:{width,height:900}})
   await context.route('**/*', route => {
    const req = route.request(), url = new URL(req.url())
    return url.origin === origin && ['GET','HEAD'].includes(req.method()) ? route.continue() : route.abort()
   })
   try {
    const page = await context.newPage()
    const response = await page.goto(origin + '/template-demo/' + key + '/zh/products/sample-1')
    assert.equal(response?.status(),200)
    const link = page.locator('a[href$="-demo-guide.pdf"]').first()
    await link.scrollIntoViewIfNeeded()
    const href = await link.getAttribute('href')
    assert.ok(href)
    const [opened] = await Promise.all([
      context.waitForEvent('response', { predicate: response => new URL(response.url()).pathname === href }),
      link.click(),
    ])
    assert.equal(opened.status(), 200)
    const pdf = await context.request.get(origin + href)
    const bytes = await pdf.body()
    assert.equal(pdf.status(),200)
    assert.match(pdf.headers()['content-type'],/application\/pdf/)
    assert.equal(bytes.subarray(0,5).toString(),'%PDF-')
    assert.ok(bytes.length > 1000)
    results.push({key,width,href,status:pdf.status(),bytes:bytes.length})
   } finally { await context.close() }
  }
 }
 await writeFile('docs/evidence/customer-v1/step-01/download-audit.json',JSON.stringify(results,null,2))
 console.log('Verified',results.length,'browser PDF links')
} finally { await browser.close() }
