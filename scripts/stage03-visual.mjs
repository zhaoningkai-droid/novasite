import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
const phase = process.argv[2] || 'after'
const root = process.env.STAGE03_URL || 'http://127.0.0.1:3199'
if (!['before','after'].includes(phase) || new URL(root).hostname !== '127.0.0.1') throw Error('Local screenshots only')
const sites = [
  ['executive-industrial-pro-v1','en','products','products/element-01','news/story-01'],
  ['autoparts-571-v1','en','products','products/sample-1','news/sample-1'],
  ['plush-712-v1','zh','product/','product/3.html','article/10.html'],
]
const browser = await chromium.launch()
try {
for (const [id, lang, list, detail, article] of sites.filter(s => !process.env.STAGE03_SITE || s[0] === process.env.STAGE03_SITE)) {
 const base = root+'/template-demo/'+id+'/'+lang
 const dir = 'artifacts/novasite-stage03/'+phase+'/'+id
 await mkdir(dir,{recursive:true})
 const page = await browser.newPage()
 for (const [name,width,height,route] of [
  ['home-desktop',1440,900,''],['home-mobile',390,844,''],
  ['products-mobile',390,844,'/'+list],['detail-desktop',1440,900,'/'+detail],
  ['detail-mobile',390,844,'/'+detail],
 ]) {
  await page.setViewportSize({width,height})
  let response
  for (let attempt=0; attempt<3; attempt++) {
   response=await page.goto(base+route,{waitUntil:'domcontentloaded',timeout:120000})
   if (response?.ok()) break
  }
  if (!response?.ok()) throw Error(name+' '+response?.status())
  await page.evaluate(async()=>{await document.fonts.ready; await Promise.all([...document.images].filter(i=>i.loading!=='lazy').map(i=>i.decode().catch(()=>{})))})
  await page.addStyleTag({content:'nextjs-portal { display: none !important }'})
  await page.screenshot({path:dir+'/'+name+'.png',animations:'disabled'})
  console.log(id,name,await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth})))
 }
 // Capture the real inquiry form, using the contact page when the template has no inline form.
 let form=page.locator('form:visible').first()
 if (!await form.count()) {
  await page.goto(base+(id==='plush-712-v1'?'/contact/':'/contact'),{waitUntil:'domcontentloaded',timeout:120000})
  form=page.locator('form:visible').first()
 }
 if (await form.count()) {
  await form.scrollIntoViewIfNeeded({timeout:10000})
  await page.screenshot({path:dir+'/inquiry-mobile.png',animations:'disabled'})
 } else console.log(id,'no form found')
 for(const route of ['/'+list,'/'+detail,id==='plush-712-v1'?'/about/':'/about','/'+article,id==='plush-712-v1'?'/contact/':'/contact']) {
  const r=await page.goto(base+route,{waitUntil:'domcontentloaded',timeout:120000})
  console.log(id,route,r?.status())
 }
 for(const width of [360,430,1920]) {
  await page.setViewportSize({width,height:900})
  await page.goto(base+'/'+detail,{waitUntil:'domcontentloaded',timeout:120000})
  console.log(id,'overflow',width,await page.evaluate(()=>document.documentElement.scrollWidth))
 }
 await page.close()
}
} finally { await browser.close() }
