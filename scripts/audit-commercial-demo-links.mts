import { chromium } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
if (process.env.COMMERCIAL_TEST_ORIGIN!=='http://localhost:3199') throw new Error('Local test origin required')
const browser=await chromium.launch()
const report=[]
try {
  const page=await browser.newPage()
  for (const key of ['power-705-v1','autoparts-571-v1']) {
    const base='http://localhost:3199/template-demo/'+key+'/zh'
    await page.goto(base,{waitUntil:'domcontentloaded'})
    const links=await page.locator('a[href]').evaluateAll(nodes=>nodes.map(n=>(n as HTMLAnchorElement).href))
    const unique=[...new Set(links.map(v=>new URL(v)).filter(u=>u.origin==='http://localhost:3199' &&
      (u.pathname===new URL(base).pathname || u.pathname.startsWith(new URL(base).pathname+'/'))).map(u=>u.origin+u.pathname+u.search))]
    const results=[]
    for (const url of unique) {
      const response=await page.request.get(url,{timeout:120000})
      results.push({path:new URL(url).pathname+new URL(url).search,status:response.status()})
    }
    report.push({key,links:results,externalOrOther:links.filter(v=>!v.startsWith(base) && !v.startsWith('http://localhost:3199/#')).length})
  }
  await writeFile('docs/evidence/customer-v1/step-01/link-audit.json',JSON.stringify(report,null,2))
  console.log(report.map(r=>({key:r.key,checked:r.links.length,failed:r.links.filter(l=>l.status!==200)})))
} finally { await browser.close() }
