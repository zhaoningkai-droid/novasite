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
try {
  const before=(await state()).targets.length
  await page.goto(base+'/tests/fixtures/social-manual/')
  await page.getByPlaceholder('输入计划名称').fill('国内辅助发布验收')
  for(const label of ['快手','小红书']) await page.getByLabel(label,{exact:true}).check()
  await page.locator('select').last().selectOption({label:'多平台示例.mp4'})
  await page.getByPlaceholder('填写文案，话题标签直接写在文案内').fill('江南园林介绍视频\n#园林')
  await page.getByLabel(/视频含 AI 生成内容/).check()
  await page.screenshot({path:path.join(evidence,'domestic-form.png'),fullPage:true})
  await page.getByRole('button',{name:'确认并发布'}).click()
  const rows=await wait(async()=>{
    const rows=(await state()).targets.slice(-2)
    return (await state()).targets.length===before+2 && rows.every(r=>r.state==='unknown') && rows
  })
  assert.deepEqual(rows.map(r=>r.platform).sort(),['kuaishou','xiaohongshu'])
  assert.ok(rows.every(r=>r.attempts===1))
  assert.equal((await state()).domesticAiRequests,2,JSON.stringify(rows))
  assert.equal((await state()).domesticBridgeCalls,4)
  await page.getByRole('button',{name:'发布记录',exact:true}).click()
  const row=page.getByRole('row').filter({hasText:'国内辅助发布验收'}).filter({hasText:'快手'})
  await row.getByRole('button',{name:'人工核实'}).click()
  const dialog=page.getByRole('dialog',{name:'核实平台作品'})
  await dialog.locator('select').selectOption('published')
  await dialog.getByRole('checkbox').check()
  await dialog.getByRole('button',{name:'保存核实结果'}).click()
  await wait(async()=> (await state()).targets.find(r=>r.id===rows.find(r=>r.platform==='kuaishou').id)?.state==='published')
  await row.getByRole('cell',{name:'发布成功 · 人工确认'}).waitFor()
  const xhs=page.getByRole('row').filter({hasText:'国内辅助发布验收'}).filter({hasText:'小红书'})
  await xhs.getByRole('button',{name:'人工核实'}).waitFor()
  await page.screenshot({path:path.join(evidence,'domestic-records.png'),fullPage:true})
  assert.equal((await state()).targets.length,before+2)
  console.log('PASS 国内双平台工作台、执行器、待核实及单平台人工确认，均为模拟')
} finally {await browser.close()}
