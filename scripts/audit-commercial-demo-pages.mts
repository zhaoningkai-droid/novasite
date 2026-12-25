import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
const origin=process.env.COMMERCIAL_TEST_ORIGIN
if(origin!=='http://localhost:3199') throw new Error('Isolated local origin required')
const keys=[['power-engineering-v1','zh'],['precision-light-v1','zh'],['executive-industrial-pro-v1','zh'],['atelier-industry-v1','zh'],['allynav-v1','en'],['interior-575-v1','zh'],['power-705-v1','zh'],['autoparts-571-v1','zh'],['machinery-710-v1','zh'],['solar-test-655-v1','zh'],['plush-607-v1','zh'],['plush-712-v1','zh'],['trinasolar-energy-v1','en'],['spec-supply-v1','en']]
const dir='docs/evidence/customer-v1/step-01'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch()
const results:unknown[]=[]
try {
 for(const [key,lang] of keys) {
  const root=origin+'/template-demo/'+key+'/'+lang
  const queue=[root], seen=new Set(queue)
  const pages:unknown[]=[]
  for(let index=0;index<queue.length;index++) {
   const url=queue[index]
   const devices:Record<string,unknown>={}
   for(const [device,width,height] of [['desktop',1440,900],['mobile',390,844]] as const) {
    const context=await browser.newContext({viewport:{width,height}})
    const blocked:string[]=[], errors:string[]=[]
    await context.route('**/*',r=>{
      const req=r.request(), u=new URL(req.url())
      if((u.origin===origin && ['GET','HEAD'].includes(req.method())) || ['data:','blob:'].includes(u.protocol)) return r.continue()
      blocked.push(u.origin+u.pathname); return r.abort()
    })
    const page=await context.newPage()
    page.on('pageerror',e=>errors.push(e.message.slice(0,150)))
    try {
     const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000})
     const info=await page.evaluate(()=>({
       title:document.title, text:document.body.innerText.slice(0,180),
       length:document.body.innerText.length,
       images:[...document.images].filter(i=>i.complete&&!i.naturalWidth).map(i=>i.getAttribute('src')).slice(0,15),
       forms:document.forms.length,
       links:[...document.querySelectorAll<HTMLAnchorElement>('a[href]')].map(a=>a.href),
       downloads:[...document.querySelectorAll<HTMLAnchorElement>('a[download]')].map(a=>a.href)
     }))
     const outside=info.links.filter(h=>!h.startsWith(root))
     for(const h of info.links) {
      const u=new URL(h); u.hash=''; u.search=''
      if(u.origin===origin&&(u.href===root||u.href.startsWith(root+'/'))&&!seen.has(u.href)) { seen.add(u.href); queue.push(u.href) }
     }
     devices[device]={status:response?.status(),finalPath:new URL(page.url()).pathname,title:info.title,text:info.text,length:info.length,brokenImages:info.images,forms:info.forms,downloads:info.downloads,otherLinks:[...new Set(outside)].slice(0,30),errors,blocked:[...new Set(blocked)].slice(0,15)}
    } catch(e) {devices[device]={error:String(e).slice(0,200)}}
    finally {await context.close()}
   }
   pages.push({path:new URL(url).pathname,devices})
  }
  results.push({key,lang,pages})
  await writeFile(dir+'/page-audit.json',JSON.stringify(results,null,2))
  console.log(key,queue.length)
 }
} finally {await browser.close()}
