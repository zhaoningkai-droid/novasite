import { chromium } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

const origin = process.env.COMMERCIAL_TEST_ORIGIN
if (origin !== 'http://localhost:3199') throw new Error('Isolated local origin required')
const keys = [
 ['power-engineering-v1','zh'],['precision-light-v1','zh'],['executive-industrial-pro-v1','zh'],
 ['atelier-industry-v1','zh'],['allynav-v1','en'],['interior-575-v1','zh'],
 ['power-705-v1','zh'],['autoparts-571-v1','zh'],['machinery-710-v1','zh'],
 ['solar-test-655-v1','zh'],['plush-607-v1','zh'],['plush-712-v1','zh'],
 ['trinasolar-energy-v1','en'],['spec-supply-v1','en'],
]
const browser = await chromium.launch()
const results: object[] = []
try {
 for (const [key, lang] of keys) {
  const root = origin + '/template-demo/' + key + '/' + lang
  for (const [device, width, height] of [['desktop',1440,900],['mobile',390,844]] as const) {
   const context = await browser.newContext({ viewport: {width,height}, acceptDownloads: true })
   const blocked: string[] = []
   await context.route('**/*', route => {
    const request = route.request(), url = new URL(request.url())
    if ((url.origin === origin && ['GET','HEAD'].includes(request.method())) || ['data:','blob:'].includes(url.protocol)) return route.continue()
    blocked.push(url.origin + url.pathname)
    return route.abort()
   })
   const page = await context.newPage()
   const record: Record<string, unknown> = { key, device, blocked }
   try {
    const response = await page.goto(root, { waitUntil:'domcontentloaded', timeout:60000 })
    record.rootStatus = response?.status()
    if (response?.status() !== 200) { record.disposition = 'no standalone demo'; continue }
    const links = await page.locator('a[href]').evaluateAll(nodes => nodes.map(n => ({
     href: (n as HTMLAnchorElement).href, download: n.hasAttribute('download'),
     text: (n.textContent || '').trim().slice(0,60),
    })))
    const unique = [...new Map(links.map(link => [link.href,link])).values()]
    const internal = unique.filter(link => link.href.startsWith(root + '/') && !link.download)
    const downloads = unique.filter(link => link.download || /\.(pdf|zip|docx?|xlsx?)(?:[?#]|$)/i.test(link.href))
    record.externalLinks = unique.filter(link => !link.href.startsWith(root)).slice(0,40)
    record.downloads = await Promise.all(downloads.map(async link => {
     if (new URL(link.href).origin !== origin) return { ...link, result:'external blocked' }
     const res = await context.request.get(link.href, { timeout:15000, maxRedirects:0 })
     return { ...link, status:res.status(), contentType:res.headers()['content-type'], bytes:(await res.body()).length }
    }))
    const checked: object[] = []
    for (const link of internal.slice(0,4)) {
     const target = await page.goto(link.href, { waitUntil:'domcontentloaded', timeout:60000 })
     const reload = await page.reload({ waitUntil:'domcontentloaded', timeout:60000 })
     await page.goBack({ waitUntil:'domcontentloaded', timeout:60000 })
     checked.push({ href:link.href, status:target?.status(), reload:reload?.status(), back:page.url() })
     await page.goto(root, {waitUntil:'domcontentloaded',timeout:60000})
    }
    record.navigation = checked
   } catch (error) { record.error = String(error).slice(0,250) }
   finally { results.push(record); await context.close() }
  }
 }
 await writeFile('docs/evidence/customer-v1/step-01/navigation-audit.json',JSON.stringify(results,null,2))
 console.log('Recorded',results.length,'device/template combinations')
} finally { await browser.close() }
