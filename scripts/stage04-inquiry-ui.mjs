import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
if(process.env.STAGE04_ISOLATED!=='true') throw Error('Isolated local test only')
const base='http://127.0.0.1:3204', dir='artifacts/novasite-stage04/after'
const browser=await chromium.launch(), ctx=await browser.newContext({viewport:{width:1440,height:900}})
const page=await ctx.newPage()
const shot=async name=>{await page.addStyleTag({content:'nextjs-portal{display:none!important}'});await page.screenshot({path:dir+'/'+name+'.png'})}
try {
 const r=await ctx.request.post(base+'/api/login',{form:{email:'customer-a@example.test',password:'local-stage04-password',redirect:'/workspace/companies'},maxRedirects:0});assert.equal(r.status(),303)
 const name='Stage04 screenshot inquiry'
 await page.goto(base+'/workspace/stage04-a/website/inquiries',{waitUntil:'domcontentloaded',timeout:120000})
 const row=page.getByText(name,{exact:true}).first()
 await row.waitFor({timeout:30000}).catch(async()=>{
  console.log('Inbox text', (await page.locator('main').innerText()).slice(0,1500))
  throw Error('Inquiry not found in inbox')
 })
 const view=page.getByRole('button',{name:'查看 '+name+' 的询盘'})
 await view.evaluate(el=>new Promise(resolve=>{const check=()=>Object.keys(el).some(k=>k.startsWith('__reactProps$')&&typeof el[k]?.onClick==='function')?resolve(true):setTimeout(check,50);check()}))
 await view.click()
 const detail=page.getByRole('heading',{name:'询盘详情'})
 await detail.waitFor()
 await page.waitForFunction(() => {
  const heading=Array.from(document.querySelectorAll('h1,h2,h3,[role="heading"]')).find(el=>el.textContent?.trim()==='询盘详情')
  return Boolean(heading && heading.getBoundingClientRect().width>0 && getComputedStyle(heading).visibility==='visible')
 })
 await page.getByText(name,{exact:true}).first().waitFor({timeout:30000})
 await page.getByText('正在读取询盘…',{exact:true}).waitFor({state:'hidden',timeout:30000}).catch(()=>{})
 await page.waitForTimeout(700)
 await shot('customer-inquiry-detail')
 console.log('Synthetic inquiry detail verified')
 await page.getByRole('button',{name:/关闭|Close/}).click().catch(()=>{})
 await page.goto(base+'/workspace/stage04-a/website/media',{waitUntil:'domcontentloaded',timeout:120000})
 await page.getByRole('heading',{name:'企业图片'}).waitFor()
 const galleryImage=await (await import('sharp')).default({create:{width:960,height:640,channels:3,background:'#1281a8'}}).png().toBuffer()
 const upload=await ctx.request.post(base+'/api/workspace/stage04-a/media',{multipart:{file:{name:'stage04-gallery-proof.png',mimeType:'image/png',buffer:galleryImage},alt:'Stage04 gallery proof image',productImage:'true'}})
 assert.equal(upload.status(),201,await upload.text())
 await page.reload({waitUntil:'domcontentloaded'})
 await page.getByText('Stage04 gallery proof image',{exact:true}).first().waitFor({timeout:30000})
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('.workspace-image-library img')).every(img=>img.complete&&img.naturalWidth>0),{},{timeout:30000})
 await page.getByPlaceholder('名称或图片说明').fill('stage04-gallery-proof.png')
 await page.getByRole('button',{name:'搜索'}).click()
 await page.getByText('stage04-gallery-proof.png',{exact:true}).waitFor({timeout:30000})
 await page.waitForTimeout(700)
 await shot('customer-image-library')
 console.log('Uploaded synthetic image and verified media library')
} finally {await ctx.close();await browser.close()}
