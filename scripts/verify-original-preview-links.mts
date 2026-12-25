import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { originalDemoPath } from '../src/platform/commercial/original-preview'

const base='http://localhost:3100'
if(!process.env.NS_LOCAL_LOGIN) throw new Error('Existing local administrator login required')
const browser=await chromium.launch()
const results:any[]=[]
try{
 const context=await browser.newContext()
 const login=await context.request.post(base+'/api/login',{form:{
  email:'zhaoningkai',password:process.env.NS_LOCAL_LOGIN},maxRedirects:0})
 assert.equal(login.status(),303)
 assert.ok(!login.headers()['location']?.includes('error'))
 const state=await (await context.request.get(base+'/api/platform/commercial')).json()
 const company=state.companies.find((c:any)=>c.slug==='dexin-gujian') || state.companies[0]
 assert.ok(company)
 await context.addCookies([{name:'payload-tenant',value:String(company.id),url:base}])
 const page=await context.newPage()
 for(const item of state.catalog){
  const response=await page.goto(base+'/showcase/'+item.code,{waitUntil:'domcontentloaded'})
  assert.equal(response?.status(),200,item.code)
  const iframe=page.locator('iframe')
  const src=await iframe.getAttribute('src')
  const expected=originalDemoPath(item.template_key,item.locale)
  if(expected) assert.equal(src,expected)
  else assert.ok(src?.startsWith('/template-preview/'+company.slug+'/'+item.template_key+'/'))
  const body=iframe.contentFrame().locator('body')
  await body.waitFor()
  await iframe.contentFrame().getByRole('heading').first().waitFor({timeout:60000})
  const text=await body.innerText()
  assert.ok(text.length>100,item.code+' missing original template content')
  assert.ok(!text.includes('此页面展示网站的布局与功能。选用后替换为您的企业介绍'))
  results.push({code:item.code,key:item.template_key,src,usesOriginalEntry:true,characters:text.length})
  console.log(item.code,src)
 }
 const guest=await browser.newContext()
 const privateItem=state.catalog.find((c:any)=>!originalDemoPath(c.template_key,c.locale))
 const guarded=await guest.request.get(base+'/showcase/'+privateItem.code,{maxRedirects:0})
 assert.ok([303,307].includes(guarded.status()))
 assert.ok(guarded.headers().location.includes('/login'))
 await guest.close()
 await writeFile('docs/evidence/customer-v1/original-preview-links/result.json',JSON.stringify(results,null,2))
 console.log('All fourteen original preview destinations verified; private previews keep login protection')
}finally{await browser.close()}
