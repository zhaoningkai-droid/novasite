import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
const origin = process.env.STAGE03_URL || 'http://127.0.0.1:3199'
if (new URL(origin).hostname !== '127.0.0.1') throw Error('Local only')
const sites = [
 ['executive-industrial-pro-v1','en','about','news/story-01','contact'],
 ['autoparts-571-v1','en','about','news/sample-1','contact'],
 ['plush-712-v1','zh','about/','article/10.html','contact/'],
]
const browser = await chromium.launch()
try {
 for (const [id,lang,about,article,contact] of sites) {
  const dir='artifacts/novasite-stage03/after/'+id+'/sections'
  await mkdir(dir,{recursive:true})
  for (const [name,path] of [['about',about],['article',article],['contact',contact]]) {
   for (const width of [390,1440]) {
    const page=await browser.newPage({viewport:{width,height:900}})
    const res=await page.goto(origin+'/template-demo/'+id+'/'+lang+'/'+path,{waitUntil:'domcontentloaded',timeout:120000})
    if (!res?.ok()) throw Error(id+' '+path+' '+res?.status())
    await page.addStyleTag({content:'nextjs-portal { display:none !important }'})
    await page.screenshot({path:dir+'/'+name+'-'+width+'.png',animations:'disabled'})
    console.log(id,name,width,await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:innerWidth})))
    await page.close()
   }
  }
 }
} finally { await browser.close() }
