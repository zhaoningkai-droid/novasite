import { chromium } from 'playwright'
import { writeFile } from 'node:fs/promises'
const origin = process.env.STAGE03_URL || 'http://127.0.0.1:3199'
if (new URL(origin).hostname !== '127.0.0.1') throw Error('Local only')
const sites = [
 ['executive-industrial-pro-v1','en',['','/products','/products/element-01','/about','/news/story-01','/contact']],
 ['autoparts-571-v1','en',['','/products','/products/sample-1','/about','/news/sample-1','/contact']],
 ['plush-712-v1','zh',['','/product/','/product/3.html','/about/','/article/10.html','/contact/']],
]
const browser=await chromium.launch(), results=[]
try {
 for (const [id,lang,paths] of sites) for (const width of [360,390,430,1440,1920]) {
  const page=await browser.newPage({viewport:{width,height:900}})
  for(const path of paths) {
   const r=await page.goto(origin+'/template-demo/'+id+'/'+lang+path,{waitUntil:'domcontentloaded',timeout:120000})
   await page.evaluate(()=>document.fonts.ready)
   const dimensions=await page.evaluate(()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth}))
   results.push({id,path,status:r?.status(),...dimensions})
  }
  await page.close()
 }
} finally {await browser.close()}
await writeFile('artifacts/novasite-stage03/layout-check.json',JSON.stringify(results,null,2))
console.log('Pages:',results.length,'overflow or HTTP issues:',results.filter(r=>r.scroll>r.viewport||r.status!==200).length)
