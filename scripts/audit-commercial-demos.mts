import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
const base = process.env.COMMERCIAL_TEST_ORIGIN
if (base !== 'http://localhost:3199') throw new Error('Only isolated local origin allowed')
const keys = [
  ['power-engineering-v1','zh'],['precision-light-v1','zh'],['executive-industrial-pro-v1','zh'],
  ['atelier-industry-v1','zh'],['allynav-v1','en'],['interior-575-v1','zh'],
  ['power-705-v1','zh'],['autoparts-571-v1','zh'],['machinery-710-v1','zh'],
  ['solar-test-655-v1','zh'],['plush-607-v1','zh'],['plush-712-v1','zh'],
  ['trinasolar-energy-v1','en'],['spec-supply-v1','en'],
]
const dir='docs/evidence/customer-v1/step-01'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch()
const results: unknown[]=[]
try {
  for (const [key,lang] of keys) {
    const row: Record<string, unknown>={key,lang}
    for (const [device,width,height] of [['desktop',1440,900],['mobile',390,844]] as const) {
      const context=await browser.newContext({viewport:{width,height}})
      await context.route('**/*', route => {
        const url=new URL(route.request().url())
        return url.origin===base || url.protocol==='data:' || url.protocol==='blob:' ? route.continue() : route.abort()
      })
      const page=await context.newPage()
      const errors:string[]=[]
      page.on('pageerror',e=>errors.push(e.message.slice(0,180)))
      try {
        const response=await page.goto(base+'/template-demo/'+key+'/'+lang,{waitUntil:'domcontentloaded',timeout:120000})
        await page.locator('body').waitFor()
        await page.screenshot({path:dir+'/'+key+'-'+device+'.png',timeout:30000})
        row[device]={status:response?.status(),title:await page.title(),bodyLength:(await page.locator('body').innerText()).length,
          links:await page.locator('a[href]').count(),brokenImages:await page.locator('img').evaluateAll(imgs=>imgs.filter(i=>i.complete && !i.naturalWidth).length),errors}
      } catch(e) { row[device]={error:String(e).slice(0,250)} }
      await context.close()
    }
    results.push(row)
    await writeFile(dir+'/browser-audit.json',JSON.stringify(results,null,2))
    console.log(key,JSON.stringify(row))
  }
} finally { await browser.close() }
