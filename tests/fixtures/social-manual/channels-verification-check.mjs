import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import path from 'node:path'

const base='http://127.0.0.1:4180'
const evidence=process.env.SOCIAL_EVIDENCE_DIR
if (!evidence) throw Error('Evidence directory required')
const control=async body=>{
  const response=await fetch(base+'/__test/control',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
  assert.ok(response.ok)
}
const state=async()=>await (await fetch(base+'/__test/state')).json()
const wait=async fn=>{
  for(let i=0;i<150;i++){const result=await fn();if(result)return result;await new Promise(r=>setTimeout(r,150))}
  throw Error('Timed out waiting for isolated target')
}
const browser=await chromium.launch({headless:true})
const page=await browser.newPage({viewport:{width:1280,height:900}})
page.on('dialog',dialog=>void dialog.accept())
await page.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort())
try {
  await control({scenario:'channels-post-verify'})
  const initial=await state(), before=initial.submissions
  const existing=new Set(initial.targets.map(t=>t.id))
  const name='视频号验证等待验收 '+Date.now()
  await page.goto(base+'/tests/fixtures/social-manual/')
  await page.getByRole('button',{name:'视频发布',exact:true}).click()
  await page.getByPlaceholder('输入计划名称').fill(name)
  await page.getByLabel('视频号',{exact:true}).check()
  await page.locator('select').last().selectOption({label:'多平台示例.mp4'})
  await page.getByPlaceholder('填写文案，话题标签直接写在文案内').fill('白墙嵌青砖花窗造江南园林\n#砖雕')
  await page.getByRole('button',{name:'确认并发布'}).click()
  const target=await wait(async()=> (await state()).targets.find(t=>!existing.has(t.id) && t.platform==='wechat' && t.error==='等待本人在视频号窗口完成安全验证'))
  await page.getByRole('button',{name:'发布记录',exact:true}).click()
  const row=page.getByRole('row').filter({hasText:name}).filter({hasText:'视频号'})
  await row.getByRole('cell').filter({hasText:'等待本人验证'}).waitFor()
  await row.getByText('请在弹出的视频号窗口完成验证，原任务会继续。').waitFor()
  await page.screenshot({path:path.join(evidence,'channels-waiting-verification.png'),fullPage:true})
  await control({resume:true})
  await wait(async()=> (await state()).targets.find(t=>t.id===target.id && t.state==='unknown'))
  await row.getByRole('button',{name:'人工核实'}).waitFor()
  assert.equal((await state()).submissions,before+1)
  console.log('PASS 视频号后台等待本人验证、恢复原任务、单次提交、无回执待核实')
} finally {await browser.close()}
