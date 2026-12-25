import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import path from 'node:path'

const base='http://127.0.0.1:4180'
const evidence=process.env.SOCIAL_EVIDENCE_DIR
if (!evidence) throw Error('Evidence directory required')
const state=async()=>await (await fetch(base+'/__test/state')).json()
const wait=async fn=>{
  for(let i=0;i<160;i++) {const result=await fn();if(result)return result;await new Promise(r=>setTimeout(r,150))}
  throw Error('Timed out: '+JSON.stringify(await state()))
}
const browser=await chromium.launch({headless:true})
const page=await browser.newPage({viewport:{width:1280,height:900}})
await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort())
page.on('dialog',d=>void d.accept())
page.on('response',async r=>{
  if (r.url().endsWith('/social') && !r.ok()) console.error('Social request failed',r.status(),await r.text())
})
try {
  const before=(await state()).targets.length
  await page.goto(base+'/tests/fixtures/social-manual/')
  await page.getByRole('button',{name:'视频发布',exact:true}).click()
  await page.getByPlaceholder('输入计划名称').fill('混合平台验收')
  for (const label of ['抖音','视频号','Facebook','Instagram']) await page.getByLabel(label,{exact:true}).check()
  await page.locator('select').last().selectOption({label:'多平台示例.mp4'})
  await page.getByPlaceholder('填写文案，话题标签直接写在文案内').fill('白墙嵌青砖花窗造江南园林\n#园林')
  await page.screenshot({path:path.join(evidence,'mixed-form.png'),fullPage:true})
  await page.getByRole('button',{name:'确认并发布'}).click()
  await wait(async()=> (await state()).targets.length===before+4)
  const rows=await wait(async()=>{
    const rows=(await state()).targets.slice(-4)
    return rows.length===4 && rows.every(r=>['published','unknown'].includes(r.state)) && rows
  })
  assert.deepEqual(Object.fromEntries(rows.map(r=>[r.platform,r.state])),
    {douyin:'unknown',wechat:'unknown',facebook:'published',instagram:'published'})
  await page.getByRole('button',{name:'发布记录',exact:true}).click()
  const channel=page.getByRole('row').filter({hasText:'混合平台验收'}).filter({hasText:'视频号'})
  await channel.getByRole('button',{name:'人工核实'}).waitFor()
  await page.screenshot({path:path.join(evidence,'mixed-records.png'),fullPage:true})
  await channel.getByRole('button',{name:'人工核实'}).click()
  const dialog=page.getByRole('dialog',{name:'核实平台作品'})
  await dialog.locator('select').selectOption('published')
  await dialog.getByRole('checkbox').check()
  await dialog.getByRole('button',{name:'保存核实结果'}).click()
  await wait(async()=> (await state()).targets.find(r=>r.id===rows.find(r=>r.platform==='wechat').id)?.state==='published')
  await channel.getByRole('cell',{name:'发布成功 · 人工确认'}).waitFor()
  await page.getByRole('row').filter({hasText:'混合平台验收'}).filter({hasText:'Facebook'})
    .getByRole('cell',{name:'发布成功',exact:true}).waitFor()
  await page.screenshot({path:path.join(evidence,'mixed-manual-confirmed.png'),fullPage:true})
  assert.equal((await state()).targets.length,before+4)
  const createsBefore=(await state()).instagramCreates
  const control=async scenario=>{
    const response=await fetch(base+'/__test/control',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({scenario})})
    assert.equal(response.ok,true)
  }
  await control('media-unavailable')
  try {
    await page.getByRole('button',{name:'视频发布',exact:true}).click()
    await page.getByPlaceholder('输入计划名称').fill('Instagram 地址不可用验收')
    await page.getByLabel('Instagram',{exact:true}).check()
    await page.locator('select').last().selectOption({label:'多平台示例.mp4'})
    await page.getByPlaceholder('填写文案，话题标签直接写在文案内').fill('视频地址检查')
    await page.getByRole('button',{name:'确认并发布'}).click()
    const failed=await wait(async()=> (await state()).targets.find(r=>r.platform==='instagram' && r.state==='failed'))
    assert.match(failed.error,/Instagram 视频地址无法读取/)
    assert.equal((await state()).instagramCreates,createsBefore)
    await page.getByRole('button',{name:'发布记录',exact:true}).click()
    await page.getByRole('row').filter({hasText:'Instagram 地址不可用验收'}).getByRole('cell',{name:'发布失败',exact:true}).waitFor()
    await page.screenshot({path:path.join(evidence,'instagram-transfer-blocked.png'),fullPage:true})
  } finally { await control('normal') }
  console.log('PASS mixed UI → executor → simulated platform → records; manual verification; unavailable Instagram media blocked before submission')
} catch(error) {
  console.error('Page:',await page.locator('body').innerText())
  throw error
} finally {await browser.close()}
