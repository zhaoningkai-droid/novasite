import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
if(process.env.STAGE04_ISOLATED!=='true') throw Error('Isolated local test only')
const browser=await chromium.launch()
try {
 for (const [port,dir] of [[3205,'before'],[3204,'after']]) {
  const base='http://127.0.0.1:'+port
  await mkdir('artifacts/novasite-stage04/'+dir,{recursive:true})
  const ctx=await browser.newContext({viewport:{width:1440,height:900}})
  const r=await ctx.request.post(base+'/api/login',{form:{email:'customer-a@example.test',password:'local-stage04-password',redirect:'/workspace/companies'},maxRedirects:0})
  assert.equal(r.status(),303)
  const page=await ctx.newPage()
  for (const [path,name] of [['website/content/news','english-news-list'],['website/homepage','homepage-language'],['website/analytics','analytics-customer']]) {
   await page.goto(base+'/workspace/stage04-a/'+path)
   await page.locator('main').first().waitFor()
   await page.addStyleTag({content:'nextjs-portal{display:none!important}'})
   await page.screenshot({path:'artifacts/novasite-stage04/'+dir+'/'+name+'.png'})
  }
  await ctx.close()
 }
} finally {await browser.close()}
