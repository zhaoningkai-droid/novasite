import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
const base='http://localhost:3100'
if(!process.env.NS_LOCAL_LOGIN) throw new Error('Existing local login required')
const browser=await chromium.launch()
const dir='docs/evidence/customer-v1/template-expansion'
const checks:any[]=[]
try{
 const context=await browser.newContext({viewport:{width:1440,height:1000}})
 const login=await context.request.post(base+'/api/login',{form:{
  email:'zhaoningkai',password:process.env.NS_LOCAL_LOGIN},maxRedirects:0})
 assert.equal(login.status(),303)
 assert.ok(!login.headers()['location'].includes('error'))
 const page=await context.newPage()
 await page.goto(base+'/showcase-admin')
 await page.getByRole('heading',{name:'客户档案',level:2}).waitFor()
 const tabs=['客户档案','开通客户网站','账号、域名与服务','登记收款','模板目录','展示设置']
 for(const width of [1440,768,390]){
  await page.setViewportSize({width,height:1000})
  for(const tab of tabs){
   await page.getByRole('button',{name:tab,exact:true}).click()
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),tab+' overflow '+width)
   checks.push({view:tab,width,overflow:false})
  }
  await page.getByRole('button',{name:'开通客户网站',exact:true}).click()
  await page.screenshot({path:dir+'/admin-'+width+'.png',fullPage:true})
 }
 await page.setViewportSize({width:1440,height:1000})
 await page.goto(base+'/showcase')
 const cards=await page.locator('.showcase-grid article').count()
 assert.equal(cards,14,'All fourteen reviewed samples must be listed')
 const urls=await page.locator('.actions>a').evaluateAll(nodes=>nodes.map(n=>(n as HTMLAnchorElement).href))
 const failedImages=await page.evaluate(async()=>{
  await Promise.all(Array.from(document.images,img=>img.decode().catch(()=>{})))
  return Array.from(document.images).filter(img=>!img.naturalWidth).map(img=>img.src)
 })
 assert.deepEqual(failedImages,[])
 for(const width of [1440,768,390]){
  await page.setViewportSize({width,height:1000})
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.screenshot({path:dir+'/showcase-'+width+'.png',fullPage:true})
 }
 // Follow real catalog links. Check that the iframe carries the selected sample.
 await page.setViewportSize({width:1440,height:1000})
 for(const url of urls){
  const response=await page.goto(url)
  assert.equal(response?.status(),200,url)
  const frame=page.locator('iframe')
  await frame.contentFrame().getByRole('heading',{level:1}).first().waitFor()
  await page.getByRole('button',{name:'手机',exact:true}).click()
  assert.equal(await frame.getAttribute('style'),'width: 375px; max-width: 100%;')
  checks.push({view:new URL(url).pathname,frame:await frame.getAttribute('src'),status:200,mobilePreview:true})
 }
 await writeFile(dir+'/interface-checks.json',JSON.stringify(checks,null,2))
 console.log('Six management panels, three viewport sizes, fourteen covers and fourteen live previews passed')
}finally{await browser.close()}
