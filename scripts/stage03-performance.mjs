import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
const phase = process.argv[2]
const origin = process.env.STAGE03_URL || 'http://127.0.0.1:3199'
if (!['before','after'].includes(phase) || new URL(origin).hostname !== '127.0.0.1') throw Error('Local only')
const routes = [
  '/template-demo/executive-industrial-pro-v1/en',
  '/template-demo/executive-industrial-pro-v1/en/products/element-01',
  '/template-demo/autoparts-571-v1/en',
  '/template-demo/autoparts-571-v1/en/products/sample-1',
  '/template-demo/plush-712-v1/zh',
  '/template-demo/plush-712-v1/zh/product/3.html',
]
const browser = await chromium.launch()
const results = []
try {
  for (const path of routes) for (const width of [390,1440]) {
    // Warm the development compiler before recording each route.
    const warm = await browser.newPage({viewport:{width,height:900}})
    await warm.goto(origin+path,{waitUntil:'domcontentloaded',timeout:120000})
    await warm.close()
    for (let sample=0; sample<3; sample++) {
      const page = await browser.newPage({viewport:{width,height:900}})
      await page.addInitScript(() => {
        window.stage03Metrics = { lcp:0, cls:0 }
        new PerformanceObserver(list => { for (const entry of list.getEntries()) window.stage03Metrics.lcp = entry.startTime }).observe({type:'largest-contentful-paint',buffered:true})
        new PerformanceObserver(list => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.stage03Metrics.cls += entry.value }).observe({type:'layout-shift',buffered:true})
      })
      const response = await page.goto(origin+path,{waitUntil:'load',timeout:120000})
      if (!response?.ok()) throw Error(path+' '+response?.status())
      await page.waitForTimeout(700)
      const metrics = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0]
        const resources = performance.getEntriesByType('resource')
        return {...window.stage03Metrics, domContentLoaded:nav.domContentLoadedEventEnd,
          transferBytes:resources.reduce((n,r)=>n+r.transferSize,0), requests:resources.length}
      })
      results.push({path,width,sample,...metrics})
      await page.close()
    }
  }
} finally { await browser.close() }
await mkdir('artifacts/novasite-stage03/performance',{recursive:true})
await writeFile('artifacts/novasite-stage03/performance/'+phase+'.json',JSON.stringify(results,null,2))
console.log('Recorded '+results.length+' local development samples')
