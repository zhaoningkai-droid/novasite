import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
const browser=await chromium.launch()
try{
 const page=await browser.newPage()
 await page.goto('http://localhost:3100/showcase')
 assert.equal(await page.locator('.showcase-grid article').count(),14)
 await page.evaluate(async()=>Promise.all(Array.from(document.images,img=>img.decode())))
 for(const width of [1440,768,390]){
  await page.setViewportSize({width,height:1000})
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.screenshot({path:'docs/evidence/customer-v1/template-expansion/showcase-'+width+'.png',fullPage:true})
 }
 console.log('Current fourteen-template collection captured at three widths')
}finally{await browser.close()}
