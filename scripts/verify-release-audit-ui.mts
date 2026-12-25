import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
const base=process.env.COMMERCIAL_TEST_ORIGIN
if(base!=='http://localhost:3199')throw new Error('Only isolated local 3199 is allowed')
const dir='docs/evidence/customer-v1/release-audit'
const browser=await chromium.launch()
const results:unknown[]=[]
try{
 const context=await browser.newContext()
 const login=await context.request.post(base+'/api/login',{form:{email:'admin@example.test',password:'local-test-password-123'},headers:{origin:base},maxRedirects:0})
 assert.equal(login.status(),303)
 assert.ok(login.headers()['set-cookie']?.includes('payload-token'))
 const page=await context.newPage()
 let fail=true
 await page.route('**/api/platform/commercial',async route=>{
  if(route.request().method()==='GET' && fail){await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({message:'隔离测试：模拟暂时无法读取'})})}
  else await route.continue()
 })
 await page.goto(base+'/showcase-admin',{waitUntil:'domcontentloaded'})
 await page.getByRole('button',{name:'重新读取',exact:true}).waitFor({timeout:60000})
 assert.equal(await page.getByText('正在读取管理数据…',{exact:true}).count(),0)
 fail=false
 await page.getByRole('button',{name:'重新读取',exact:true}).click()
 await page.locator('.metrics').waitFor({timeout:60000})
 results.push({scenario:'Read failure stops loading and retry restores the console',passed:true})
 await page.unroute('**/api/platform/commercial')
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000})
  await page.locator('.console-sidebar nav button').filter({hasText:'展示设置'}).click()
  await page.getByRole('heading',{name:'上线前检查',exact:true}).waitFor()
  assert.equal(await page.locator('.release-checklist>div').count(),6)
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)
  assert.equal(overflow,false,'Console horizontal overflow '+width)
  await page.screenshot({path:dir+'/settings-'+width+'.png',fullPage:true})
  results.push({scenario:'Settings and six launch checks',width,horizontalOverflow:overflow})
 }
 for(const path of ['/workspace/account','/activate?token='+'A'.repeat(43)]){
  await page.goto(base+path,{waitUntil:'domcontentloaded'})
  await page.locator('.account-security form').waitFor({timeout:60000})
  for(const width of [1440,390]){
   await page.setViewportSize({width,height:900})
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false)
   await page.screenshot({path:dir+'/'+(path.startsWith('/activate')?'activation':'password')+'-'+width+'.png'})
  }
  results.push({scenario:path.startsWith('/activate')?'First password setup':'Password change',desktopAndMobile:true})
 }
 await writeFile(dir+'/ui-results.json',JSON.stringify(results,null,2))
 console.log('Isolated desktop/mobile console, retry and account form checks passed')
}finally{await browser.close()}
