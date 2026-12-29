import { chromium } from '@playwright/test'
import sharp from 'sharp'
import { testCatalog } from './commercial-test-catalog.mts'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
const base=process.env.COMMERCIAL_TEST_ORIGIN
if (base!=='http://localhost:3199') throw new Error('Only isolated local origin allowed')
const browser=await chromium.launch()
const admin=await browser.newContext()
const customer=await browser.newContext({viewport:{width:1440,height:900}})
try {
  assert.equal((await admin.request.post(base+'/api/login',{form:{email:'admin@example.test',password:'local-test-password-123'},maxRedirects:0})).status(),303)
  const templates=await testCatalog(base)
  const email='browser-'+randomUUID()+'@example.test'
  const slug='browser-'+randomUUID().slice(0,12)
  const created=await admin.request.post(base+'/api/platform/commercial',{data:{action:'provision',requestId:randomUUID(),name:'Browser Test Company',slug,email,templateId:templates[0],plan:'basic',tier:'activity',dealFen:49900,locales:['zh']}})
  assert.equal(created.status(),200,await created.text())
  const invitation=(await created.json()).invitation
  const token=new URL(invitation.path,base).searchParams.get('token')
  const activated=await customer.request.post(base+'/api/account/activate',{headers:{origin:base},data:{token,password:'local-client-password-123'}})
  assert.equal(activated.status(),200)
  const page=await customer.newPage()
  const forbiddenRequests:string[]=[]
  page.on('request',request=>{if (/\/api\/workspace\/[^/]+\/(ai|translations)(\/|\?|$)/.test(request.url())) forbiddenRequests.push(request.url())})
  await page.goto(base+'/login')
  await page.locator('input[name=email]').fill(email)
  await page.locator('input[name=password]').fill('local-client-password-123')
  await page.locator('button[type=submit]').click()
  await page.waitForURL('**/workspace/'+slug+'/website/analytics')
  assert.equal(await page.getByRole('link',{name:'NovaSite 公司列表'}).count(),0)
  for (const section of ['homepage','about','navigation','contact']) {
    await page.goto(base+'/workspace/'+slug+'/website/'+section)
    const label=({homepage:'保存当前模块',about:'编辑内容',navigation:'添加',contact:'保存联系信息'} as Record<string,string>)[section]
    assert.equal(await page.getByRole('button',{name:label,exact:true}).first().isEnabled(),true,section+' editable')
  }
  await page.locator('#contact-address').fill('Test address')
  await page.locator('#contact-email').fill('contact@example.test')
  await page.locator('#contact-phone').fill('+1 555 0100')
  await page.getByRole('button',{name:'保存联系信息'}).click()
  await page.getByRole('status').filter({hasText:'已保存'}).waitFor()
  await page.goto(base+'/workspace/'+slug+'/website/faqs')
  await page.getByRole('button',{name:'添加问题'}).click()
  await page.getByRole('dialog').locator('input[required]').fill('Test question')
  await page.getByRole('dialog').locator('textarea').fill('Test answer')
  await page.getByRole('button',{name:'保存问题'}).click()
  await page.getByText('Test question',{exact:true}).waitFor()
  assert.equal(await page.getByRole('button',{name:'翻译',exact:true}).count(),0)
  await page.goto(base+'/workspace/'+slug+'/website/categories')
  await page.getByRole('button',{name:'新增分类'}).click()
  assert.equal(await page.getByRole('dialog').isVisible(),true)
  await page.getByRole('button',{name:'关闭编辑'}).click()
  await page.goto(base+'/workspace/'+slug+'/website/profile')
  assert.equal(await page.getByRole('button',{name:'保存',exact:true}).isEnabled(),true)
  await page.goto(base+'/workspace/'+slug+'/website/contact')
  await page.locator('#contact-address').waitFor()
  await page.getByRole('status').filter({hasText:'已保存'}).count()
  const api='/api/workspace/'+slug
  const category=await customer.request.post(base+api+'/categories/products',{headers:{origin:base},data:{name:'Test category'}})
  assert.equal(category.status(),200,await category.text())
  const image=await sharp({create:{width:32,height:32,channels:3,background:'#1680a0'}}).png().toBuffer()
  const media=await customer.request.post(base+api+'/media',{headers:{origin:base},multipart:{
    file:{name:'test.png',mimeType:'image/png',buffer:image},alt:'Test image',productImage:'true'}})
  assert.equal(media.status(),201,await media.text())
  const mediaData=await media.json()
  const product=await customer.request.post(base+api+'/products/manage',{headers:{origin:base},data:{
    idempotencyKey:randomUUID(),title:'Test product',summary:'Test',detailHTML:'<p>Test detail</p>',
    category:(await category.json()).category.id,gallery:[mediaData.media.id],tags:['Test'],publish:true}})
  assert.equal(product.status(),200,await product.text())
  assert.equal((await product.json()).published,true)
  // A second customer must never reuse the first customer's uploaded media.
  const otherSlug='browser-'+randomUUID().slice(0,12)
  const otherEmail='browser-'+randomUUID()+'@example.test'
  const other=await admin.request.post(base+'/api/platform/commercial',{data:{action:'provision',requestId:randomUUID(),name:'Other Test Company',slug:otherSlug,email:otherEmail,templateId:templates[0],plan:'basic',tier:'activity',dealFen:49900,locales:['zh']}})
  assert.equal(other.status(),200,await other.text())
  const otherContext=await browser.newContext()
  try {
    const otherToken=new URL((await other.json()).invitation.path,base).searchParams.get('token')
    assert.equal((await otherContext.request.post(base+'/api/account/activate',{headers:{origin:base},data:{token:otherToken,password:'local-client-password-123'}})).status(),200)
    assert.equal((await otherContext.request.post(base+'/api/login',{form:{email:otherEmail,password:'local-client-password-123'},maxRedirects:0})).status(),303)
    const otherCategory=await otherContext.request.post(base+'/api/workspace/'+otherSlug+'/categories/products',{headers:{origin:base},data:{name:'Other category'}})
    assert.equal(otherCategory.status(),200,await otherCategory.text())
    const cross=await otherContext.request.post(base+'/api/workspace/'+otherSlug+'/products/manage',{headers:{origin:base},data:{idempotencyKey:randomUUID(),title:'Cross test',summary:'Test',detailHTML:'<p>Test</p>',category:(await otherCategory.json()).category.id,gallery:[mediaData.media.id],tags:['Test'],publish:true}})
    assert.equal(cross.status(),403,await cross.text())
  } finally { await otherContext.close() }

  await page.goto(base+'/workspace/'+slug+'/website/content')
  await page.getByText('Test product',{exact:true}).first().waitFor()
  assert.deepEqual(forbiddenRequests,[])
  await page.screenshot({path:'docs/evidence/customer-v1/step-05/customer-contact-desktop.png',fullPage:true})
  await page.setViewportSize({width:390,height:844})
  await page.reload()
  await page.getByRole('button',{name:'打开功能导航'}).click()
  await page.getByRole('dialog').waitFor()
  await page.screenshot({path:'docs/evidence/customer-v1/step-05/customer-navigation-mobile.png',fullPage:true})
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('dialog').count(),0)
  console.log('Customer browser login, editable sections, contact save, mobile navigation and translation isolation passed')
} finally { await browser.close() }
