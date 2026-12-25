import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
const origin=process.env.COMMERCIAL_TEST_ORIGIN
if(origin!=='http://localhost:3199') throw new Error('Isolated local origin required')
const browser=await chromium.launch()
const results:unknown[]=[]
try {
 for(const key of ['power-705-v1','autoparts-571-v1']) {
  for(const lang of ['zh','en','es','ar','id','de']) {
   const context=await browser.newContext({viewport:{width:390,height:844}})
   const writes:string[]=[]
   await context.route('**/*',r=>{
    const req=r.request(), u=new URL(req.url())
    if(u.origin===origin && ['GET','HEAD'].includes(req.method())) return r.continue()
    if(['blob:','data:'].includes(u.protocol)) return r.continue()
    if(!['GET','HEAD'].includes(req.method())) writes.push(u.pathname)
    return r.abort()
   })
   const page=await context.newPage()
   const root=origin+'/template-demo/'+key+'/'+lang
   try {
    const response=await page.goto(root,{waitUntil:'domcontentloaded'})
    assert.equal(response?.status(),200)
    assert.ok((await page.locator('body').innerText()).length>100)
    if(lang==='zh') {
     await page.getByRole('button',{name:'菜单',exact:true}).click()
     await page.getByRole('button',{name:'产品中心',exact:true}).click()
     const link=page.locator('a[href="'+new URL(root).pathname+'/products"]').first()
     await link.click()
     await page.waitForURL('**/products')
     await page.goBack()
     await page.getByRole('button',{name:'获取报价',exact:true}).first().click()
     const dialog=page.getByRole('dialog')
     await dialog.waitFor()
     await dialog.getByRole('button',{name:'关闭'}).click()
     await page.goto(root+'/contact')
     const form=page.locator('form.nt-inquiry').first()
     await form.locator('[name=name]').fill('Demo Visitor')
     await form.locator('[name=company]').fill('Demo Company')
     await form.locator('[name=email]').fill('demo@example.test')
     await form.locator('[name=phone]').fill('123456789')
     await form.locator('[name=message]').fill('Demonstration inquiry only')
     await form.getByRole('button',{name:'提交询盘'}).click()
     await form.getByText('演示提交成功，没有发送或保存真实询盘。').waitFor()

    }
    assert.deepEqual(writes,[])
    results.push({key,lang,status:'pass',title:await page.title(),writes})
   } catch(e) {results.push({key,lang,status:'fail',error:String(e).slice(0,350),writes})}
   finally {await context.close()}
  }
 }
 await writeFile('docs/evidence/customer-v1/step-01/interaction-audit.json',JSON.stringify(results,null,2))
 console.log(JSON.stringify(results))
} finally {await browser.close()}
