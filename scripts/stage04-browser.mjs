import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import sharp from 'sharp'

const base='http://127.0.0.1:3204'
if (process.env.STAGE04_ISOLATED !== 'true') throw Error('Set STAGE04_ISOLATED=true for local fixture testing')
const dir='artifacts/novasite-stage04/after'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch()
const login=async (email) => {
 const ctx=await browser.newContext({viewport:{width:1440,height:900}})
 const r=await ctx.request.post(base+'/api/login',{form:{email:email+'@example.test',password:'local-stage04-password',redirect:'/workspace/companies'},maxRedirects:0})
 assert.equal(r.status(),303); assert.ok(!r.headers().location.includes('error='),r.headers().location)
 return ctx
}
const shot=async(page,name)=>page.screenshot({path:dir+'/'+name+'.png',fullPage:true})
const api=async(ctx,path,data,method='POST')=>{
 const r=await ctx.request.fetch(base+'/api/workspace/'+path,{method,headers:{origin:base,'content-type':'application/json'},data})
 const body=await r.json().catch(()=>({}))
 assert.ok(r.ok(),path+' '+r.status()+' '+JSON.stringify(body).slice(0,500))
 return body
}
const contexts=[]
try {
 for (const [slug,email] of [['stage04-a','customer-a'],['stage04-b','customer-b']]) {
  const ctx=await login(email);contexts.push(ctx)
  const page=await ctx.newPage()
  await page.goto(base+'/workspace/'+slug+'/website/analytics')
  await page.getByRole('heading',{name:'网站数据'}).first().waitFor()
  await shot(page,slug+'-dashboard')
  assert.equal(await page.getByRole('link',{name:'站点与模板'}).count(),0)
  await page.goto(base+'/workspace/'+slug+'/website/homepage')
  await page.getByRole('button',{name:'保存当前模块'}).first().waitFor()
  await shot(page,slug+'-homepage')
  await page.getByText('轮播图',{exact:true}).first().click()
  await shot(page,slug+'-banner')
  const cat=await api(ctx,slug+'/categories/products',{name:'Fixture category '+slug})
  const category=cat.category.id
  const image=await sharp({create:{width:800,height:800,channels:3,background:slug.endsWith('a')?'#1680a0':'#ab642f'}}).png().toBuffer()
  const upload=await ctx.request.post(base+'/api/workspace/'+slug+'/media',{headers:{origin:base},multipart:{file:{name:'stage04.png',mimeType:'image/png',buffer:image},alt:'Fixture image',productImage:'true'}})
  assert.equal(upload.status(),201,await upload.text())
  const media=(await upload.json()).media.id
  const product=await api(ctx,slug+'/products/manage',{sourceLocale:slug.endsWith('a')?'en':'zh',idempotencyKey:randomUUID(),title:'Fixture product '+slug,summary:'Product summary',detailHTML:'<p>Size 800 mm</p>',category,gallery:[media],tags:['800 mm'],publish:true})
  await page.goto(base+'/workspace/'+slug+'/website/content')
  await page.getByText('Fixture product '+slug,{exact:true}).first().waitFor()
  await shot(page,slug+'-products')
  await page.goto(base+'/workspace/'+slug+'/website/content/'+product.id+'/edit')
  await page.getByText('产品图片',{exact:false}).first().waitFor()
  await shot(page,slug+'-product-edit')
  for (const kind of ['news','blog']) {
   const categoryPath=kind==='news'?'news':'posts'
   const cat=await api(ctx,slug+'/categories/'+categoryPath,{name:'Fixture '+kind+' '+slug})
   const categoryID=cat.category?.id
   assert.ok(categoryID,JSON.stringify(cat))
   const article=await api(ctx,slug+'/'+kind+'/manage',{sourceLocale:slug.endsWith('a')?'en':'zh',idempotencyKey:randomUUID(),title:'English '+kind+' '+slug,summary:'Summary',description:'Summary',bodyText:'Article body for customer test.',category:categoryID,cover:media,publish:true})
   await page.goto(base+'/workspace/'+slug+'/website/content/'+kind)
   await page.getByText('English '+kind+' '+slug,{exact:true}).first().waitFor()
   await shot(page,slug+'-'+kind)
   await page.goto(base+'/workspace/'+slug+'/website/content/'+kind+'/'+article.id+'/edit')
   await page.getByRole('heading',{name:kind==='news'?'编辑新闻':'编辑博客'}).waitFor()
   await shot(page,slug+'-'+kind+'-edit')
  }
  await page.goto(base+'/workspace/'+slug+'/website/contact')
  await page.getByRole('button',{name:'保存联系信息'}).waitFor()
  await shot(page,slug+'-contact')
  await page.goto(base+'/workspace/'+slug+'/website/inquiries')
  await page.getByRole('heading',{name:'询盘收件箱'}).first().waitFor()
  await shot(page,slug+'-inquiries')
  console.log('Completed content setup',slug,product.id,media)
 }
 const cross=await contexts[0].request.get(base+'/workspace/stage04-b/website/content',{maxRedirects:0})
 assert.ok([404,303,307].includes(cross.status()),'cross page '+cross.status())
 const forbidden=await contexts[0].request.post(base+'/api/workspace/stage04-b/categories/products',{headers:{origin:base},data:{name:'Forbidden'}})
 assert.ok([403,409].includes(forbidden.status()),'cross write '+forbidden.status())
 console.log('Cross-tenant page and write denied')
} finally {for(const ctx of contexts) await ctx.close(); await browser.close()}
