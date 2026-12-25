import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'

const origin=process.env.COMMERCIAL_TEST_ORIGIN || 'http://localhost:3100'
if(!['http://localhost:3100','http://localhost:3199'].includes(origin)) throw new Error('Local origin required')
const keys=[
 'power-engineering-v1','precision-light-v1','executive-industrial-pro-v1','atelier-industry-v1',
 'allynav-v1','interior-575-v1','power-705-v1','autoparts-571-v1','machinery-710-v1',
 'solar-test-655-v1','plush-607-v1','plush-712-v1','trinasolar-energy-v1','spec-supply-v1',
]
const selected=process.argv.slice(2)
const dir='docs/evidence/customer-v1/template-expansion'
await mkdir(dir+'/covers',{recursive:true})
const browser=await chromium.launch()
const report:any[]=[]
try {
 for(const key of keys.filter(k=>!selected.length || selected.includes(k))){
  const root=origin+'/template-demo/'+key+'/zh'
  const record:any={key,pages:[],devices:[],errors:[]}
  const context=await browser.newContext({viewport:{width:1440,height:1000}})
  await context.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url())
   if(url.origin===origin && ['GET','HEAD'].includes(req.method())) return route.continue()
   if(['data:','blob:'].includes(url.protocol)) return route.continue()
   return route.abort()
  })
  const page=await context.newPage()
  page.on('pageerror',error=>record.errors.push(error.message.slice(0,200)))
  try {
   let response=await page.goto(root,{waitUntil:'load',timeout:90000})
   if(response?.status()===500) response=await page.reload({waitUntil:'load',timeout:90000})
   record.status=response?.status()
   // Force lazy images to load before checking their availability.
   await page.evaluate(async()=>{
    document.querySelectorAll('img').forEach(img=>img.loading='eager')
    await Promise.all(Array.from(document.images,img=>img.decode().catch(()=>{})))
    await document.fonts.ready
   })
   await page.waitForFunction(() => Array.from(document.images)
     .filter(img=>img.getAttribute('src'))
     .every(img=>img.complete && img.naturalWidth>0), null, {timeout:15000}).catch(()=>{})
   record.home=await page.evaluate(()=>({
    title:document.querySelector('h1')?.textContent,
    textLength:document.body.innerText.length,
    overflow:document.documentElement.scrollWidth>innerWidth,
    brokenImages:Array.from(document.images).filter(i=>!i.naturalWidth).map(i=>i.getAttribute('src')),
    links:Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).map(a=>({href:a.href,text:a.innerText.slice(0,60)})),
   }))
   await page.screenshot({path:dir+'/covers/'+key+'.png',animations:'disabled'})
   const urls=[...new Set(record.home.links.map((l:any)=>l.href as string))].filter((href:any)=>{
    const u=new URL(href)
    return u.origin===origin && u.pathname.startsWith(new URL(root).pathname+'/') &&
      !/sitemap|\.(pdf|webp|png|zip)$/.test(u.pathname)
   }) as string[]
   const queue=urls.filter(h=>!h.includes('#'))
   for(const url of queue.slice(0,8)){
    const res=await page.goto(url,{waitUntil:'domcontentloaded',timeout:60000})
    record.pages.push({url:new URL(url).pathname,status:res?.status(),
      textLength:(await page.locator('body').innerText()).length})
    const detail=await page.locator('a[href]').evaluateAll((nodes,root)=>nodes.map(n=>(n as HTMLAnchorElement).href)
      .find(h=>h.startsWith(root+'/') && /\/(sample-[0-9]+|[0-9]+\.html|[^/]+\.html)$/.test(new URL(h).pathname)),root)
    if(detail&&!record.pages.some((p:any)=>p.url===new URL(detail).pathname)){
     const detailRes=await page.goto(detail,{waitUntil:'domcontentloaded',timeout:60000})
     record.pages.push({url:new URL(detail).pathname,status:detailRes?.status(),
       textLength:(await page.locator('body').innerText()).length})
    }
   }
   await page.setViewportSize({width:390,height:844})
   await page.goto(root,{waitUntil:'load',timeout:60000})
   record.devices.push(await page.evaluate(()=>({width:innerWidth,
    overflow:document.documentElement.scrollWidth>innerWidth,
    title:document.querySelector('h1')?.textContent})))
   const menu=page.getByRole('button',{name:/^菜单$|^Menu$/}).first()
   if(await menu.isVisible()){
    await menu.click()
    record.mobileMenu=await page.locator('a').filter({hasText:/产品|Products|联系|Contact/}).first().isVisible()
   }
   await page.screenshot({path:dir+'/'+key+'-mobile.png',animations:'disabled'})
   record.externalLinks=record.home.links.filter((l:any)=>!l.href.startsWith(root)&&!l.href.startsWith('mailto:')&&!l.href.startsWith('tel:'))
   delete record.home.links
  }catch(error){record.error=String(error).slice(0,260)}
  finally{
   await context.close()
   report.push(record)
   await writeFile(dir+'/audit'+(selected.length?'-selected':'')+'.json',JSON.stringify(report,null,2))
   console.log(key,record.status,'pages',record.pages.length,'broken',record.home?.brokenImages.length,
     'mobile',JSON.stringify(record.devices),record.error||'')
  }
 }
}finally{await browser.close()}
