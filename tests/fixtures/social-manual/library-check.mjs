import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import path from 'node:path'

const base='http://127.0.0.1:4180'
const evidence=process.env.SOCIAL_EVIDENCE_DIR
if (!evidence) throw Error('Evidence directory required')
const state=async()=>await (await fetch(base+'/__test/state')).json()
const browser=await chromium.launch({headless:true})
const page=await browser.newPage({viewport:{width:1280,height:900}})
await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort())
page.on('dialog',d=>void d.accept())
try {
  const before=(await state()).targets.length
  await page.goto(base+'/tests/fixtures/social-manual/')
  await page.getByRole('button',{name:'视频发布',exact:true}).click()
  await page.getByRole('button',{name:'从公司视频库选择'}).click()
  await page.getByLabel('搜索公司视频').fill('园林')
  await page.getByRole('button',{name:'搜索视频'}).click()
  await page.getByRole('button',{name:'选择 · 公司园林视频.mp4'}).click()
  await page.getByText('已选择公司视频。').waitFor()
  await page.getByLabel('所选视频预览').waitFor()
  await page.getByPlaceholder('输入计划名称').fill('公司视频库验收')
  await page.getByLabel('Facebook',{exact:true}).check()
  await page.getByPlaceholder('填写文案，话题标签直接写在文案内').fill('园林视频 #园林')
  await page.screenshot({path:path.join(evidence,'company-video-selected.png'),fullPage:true})
  await page.getByRole('button',{name:'确认并发布'}).click()
  let rows=[]
  for(let i=0;i<160;i++) {
    rows=(await state()).targets.slice(before)
    if(rows.length===1 && rows[0].state==='published') break
    await new Promise(r=>setTimeout(r,150))
  }
  assert.equal(rows.length,1)
  assert.equal(rows[0].platform,'facebook')
  assert.equal(rows[0].state,'published')
  await page.getByRole('button',{name:'发布记录',exact:true}).click()
  await page.getByRole('row').filter({hasText:'公司视频库验收'}).getByRole('cell',{name:'发布成功',exact:true}).waitFor()
  await page.getByLabel('切换公司').selectOption('fixture-b')
  await page.getByRole('button',{name:'视频发布',exact:true}).click()
  await page.getByRole('button',{name:'从公司视频库选择'}).click()
  await page.getByText('未找到视频。').waitFor()
  assert.equal(await page.getByRole('button',{name:'选择 · 公司园林视频.mp4'}).count(),0)
  console.log('PASS isolated company video search → registration → plan → executor → record; company switch isolation')
} catch(error) {
  console.error('Page:',await page.locator('body').innerText())
  throw error
} finally {await browser.close()}
