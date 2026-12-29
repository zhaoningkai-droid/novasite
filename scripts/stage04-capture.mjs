import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
if(process.env.STAGE04_ISOLATED!=='true') throw Error('Isolated local test only')
const base='http://127.0.0.1:3204', dir='artifacts/novasite-stage04/after'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch()
const shot=async(page,name)=>{await page.addStyleTag({content:'nextjs-portal{display:none!important}'});await page.screenshot({path:dir+'/'+name+'.png'})}
try {
 for(const role of ['stage04-admin','operator','customer-a','customer-b']) {
  const ctx=await browser.newContext({viewport:{width:1440,height:900}})
  const page=await ctx.newPage()
  await page.goto(base+'/login',{waitUntil:'domcontentloaded',timeout:120000})
  await page.locator('[name=email]').fill(role+'@example.test')
  await page.locator('[name=password]').fill('local-stage04-password')
  await page.getByRole('button',{name:'登录工作台'}).click()
  await page.waitForURL('**/workspace/**',{timeout:120000})
  if(role==='stage04-admin') {
   await page.getByText('Stage04 Industrial Stone',{exact:true}).first().waitFor({timeout:120000})
   await shot(page,'admin-companies')
  } else {
   await page.goto(base+'/workspace/'+(role==='customer-b'?'stage04-b':'stage04-a')+'/website/analytics',{waitUntil:'domcontentloaded',timeout:120000})
   await page.getByRole('heading',{name:'网站数据'}).first().waitFor({timeout:120000})
   await shot(page,role+'-dashboard-menu')
  }
  if(role==='customer-a') {
   for(const [path,name] of [['homepage','homepage'],['content','products'],['content/news','news'],['content/blog','blog'],['media','images'],['contact','contact'],['inquiries','inquiries']]) {
    await page.goto(base+'/workspace/stage04-a/website/'+path,{waitUntil:'domcontentloaded',timeout:120000})
    await page.locator('main').first().waitFor({timeout:120000})
    await shot(page,'customer-'+name)
   }
   await page.goto(base+'/workspace/stage04-a/website/homepage',{waitUntil:'domcontentloaded',timeout:120000})
   await page.getByText('轮播图',{exact:true}).first().waitFor()
   await shot(page,'customer-banner-editor')
   const link=page.getByRole('link',{name:/预览网站/}).first()
   const href=await link.getAttribute('href')
   await page.goto(new URL(href,base).href,{waitUntil:'domcontentloaded',timeout:120000})
   await shot(page,'customer-site-preview')
  }
  console.log('Browser login and capture',role,page.url())
  await ctx.close()
 }
} finally {await browser.close()}
