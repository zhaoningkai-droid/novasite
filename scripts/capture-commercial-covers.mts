import { chromium } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
if (process.env.COMMERCIAL_TEST_ORIGIN !== 'http://localhost:3199') throw new Error('Only isolated local origin allowed')
const dir='docs/evidence/customer-v1/step-01/covers'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch()
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  for (const key of ['power-705-v1','autoparts-571-v1']) {
    await page.goto('http://localhost:3199/template-demo/'+key+'/zh',{waitUntil:'networkidle'})
    await page.addStyleTag({content:'nextjs-portal { display: none !important }'})
    await page.screenshot({path:dir+'/'+key+'.png'})
  }
} finally { await browser.close() }
