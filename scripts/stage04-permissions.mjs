import { chromium } from 'playwright'
import assert from 'node:assert/strict'
if(process.env.STAGE04_ISOLATED!=='true') throw Error('Isolated local test only')
const base='http://127.0.0.1:3204'
const browser=await chromium.launch()
try {
 for(const [email,slug,other] of [['customer-a','stage04-a','stage04-b'],['customer-b','stage04-b','stage04-a']]) {
  const ctx=await browser.newContext()
  const login=await ctx.request.post(base+'/api/login',{form:{email:email+'@example.test',password:'local-stage04-password',redirect:'/workspace/companies'},maxRedirects:0})
  assert.equal(login.status(),303); assert.ok(!login.headers().location.includes('error='),login.headers().location)
  const page=await ctx.newPage()
  await page.goto(base+'/workspace/'+slug+'/website/content/news',{waitUntil:'domcontentloaded',timeout:120000})
  const locale=page.getByLabel('内容语言')
  await locale.waitFor()
  const initial=await locale.inputValue()
  if(slug.endsWith('a')) assert.equal(initial,'en')
  if(slug.endsWith('b')) {
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('select')).some(el=>Object.keys(el).some(k=>k.startsWith('__reactProps$')&&el[k]?.onChange)))
   await locale.selectOption('en')
   await page.waitForFunction(()=>document.querySelector('select[aria-label="内容语言"]')?.value==='en')
   await page.waitForTimeout(1000)
   await page.reload({waitUntil:'domcontentloaded'})
   assert.equal(await page.getByLabel('内容语言').inputValue(),'en')
  }
  const call=async (path,method='GET',body)=>page.evaluate(async ({path,method,body})=>{
   const r=await fetch(path,{method,redirect:'manual',headers:body?{'content-type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined})
   return {status:r.status,text:await r.text()}
  },{path,method,body})
  const forbidden=await call('/api/workspace/'+other+'/categories/products','POST',{name:'Forbidden'})
  assert.ok([403,409].includes(forbidden.status),'cross tenant '+forbidden.status+' '+forbidden.text)
  for(const section of ['geo','knowledge','video','social','website/sites']) {
   const response=await call('/workspace/'+slug+'/'+section)
   assert.ok([0,303,307,403,404].includes(response.status) || /NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND|NEXT_REDIRECT/.test(response.text),section+' '+response.status)
  }
  const mismatch=await call('/api/workspace/'+slug+'/homepage/banner','PATCH',{sourceLocale:'ar',mode:'banner',banners:[]})
  assert.equal(mismatch.status,409)
  console.log(slug,'initial',initial,'cross-tenant and restricted routes denied; stale language rejected')
  await ctx.close()
 }
} finally {await browser.close()}
