import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..')
const evidence=process.env.SOCIAL_EVIDENCE_DIR || path.join(root,'docs/social-center/evidence')
const base='http://127.0.0.1:4180'
const control=async body=>{const r=await fetch(base+'/__test/control',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});assert.ok(r.ok)}
const state=async()=>await (await fetch(base+'/__test/state')).json()
const wait=async fn=>{for(let i=0;i<100;i++){const v=await fn();if(v)return v;await new Promise(r=>setTimeout(r,150))}throw Error('Timed out')}
const browser=await chromium.launch({headless:true})
const page=await browser.newPage({viewport:{width:1280,height:900}})
await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort())
let last
let acceptPublication=true, confirmation=''
page.on('dialog',dialog=>{
 confirmation=dialog.message()
 if (acceptPublication) void dialog.accept()
 else void dialog.dismiss()
})
page.on('request',r=>{if(r.method()==='POST' && r.url().endsWith('/social') && r.postDataJSON()?.action==='create-plan') last=r.postDataJSON()})
try {
 await page.goto(base+'/tests/fixtures/social-manual/')
 const form=async name=>{
  await page.getByRole('button',{name:'视频发布',exact:true}).click()
  await page.getByPlaceholder('输入计划名称').fill(name)
  await page.getByLabel('抖音',{exact:true}).check()
  await page.locator('select').last().selectOption({label:'园林示例.mp4'})
  await page.getByPlaceholder('填写文案，话题标签直接写在文案内').fill('江南园林 #砖雕')
 }
 const submit=async name=>{
  const before=(await state()).targets.length
  await form(name)
  await page.getByRole('button',{name:'确认并发布',exact:true}).click()
  await wait(async()=> (await state()).targets.length===before+1)
  const id=(await state()).targets.at(-1).id
  return id
 }
 await control({scenario:'verify'})
 await form('验证流程')
 await page.getByLabel(/视频含 AI 生成内容/).check()
 await page.screenshot({path:path.join(evidence,'douyin-manual-form.png'),fullPage:true})
 const initialCount=(await state()).targets.length
 acceptPublication=false
 await page.getByRole('button',{name:'确认并发布',exact:true}).click()
 assert.match(confirmation,/立即公开发布.*公司：fixture-a.*抖音.*fixture123.*园林示例.mp4.*江南园林/s)
 assert.equal((await state()).targets.length,initialCount,'cancel must not create a task')
 acceptPublication=true
 await page.getByRole('button',{name:'确认并发布',exact:true}).click()
 assert.equal(last?.confirmedDouyin,true)
 await wait(async()=> (await state()).targets.some(t=>t.error==='等待本人在抖音窗口完成安全验证'))
 const first=(await state()).targets.find(t=>t.error==='等待本人在抖音窗口完成安全验证').id
 const replay=await page.request.post(base+'/api/workspace/fixture-a/social',{data:last})
 assert.ok(replay.ok())
 await page.getByRole('button',{name:'发布记录',exact:true}).click()
 await page.getByRole('cell').filter({hasText:'等待本人验证'}).waitFor()
 await page.screenshot({path:path.join(evidence,'douyin-manual-verification.png'),fullPage:true})
 await control({resume:true})
 await wait(async()=> (await state()).targets.find(t=>t.id===first)?.state==='unknown')
 assert.equal((await state()).submissions,1,'replay must not submit twice')
 await control({scenario:'normal'})
 const unconfirmed=await page.request.post(base+'/api/workspace/fixture-a/social',{
   data:{...last,requestKey:crypto.randomUUID(),confirmedDouyin:false}
 })
 assert.ok(unconfirmed.ok())
 await wait(async()=> (await state()).targets.length===initialCount+2)
 await new Promise(r=>setTimeout(r,700))
 const unconfirmedTarget=(await state()).targets.find(t=>t.state==='waiting' && t.attempts===0)
 assert.ok(unconfirmedTarget,'unconfirmed task must remain waiting')
 assert.equal((await state()).submissions,1,'unconfirmed task must not submit')
 await page.getByRole('cell',{name:'发布中 · 待核实',exact:true}).waitFor({timeout:15000})
 await page.screenshot({path:path.join(evidence,'douyin-manual-unknown.png'),fullPage:true})
 for(const [scenario,expected] of [['expired','failed'],['mismatch','failed'],['upload-failed','failed'],['normal','unknown']]){
  await control({scenario})
  const id=await submit('场景 '+scenario)
  const row=await wait(async()=> (await state()).targets.find(t=>t.id===id && t.state===expected))
  assert.equal(row.state,expected)
  console.log('PASS',scenario,expected)
 }
 const before=(await state()).submissions
 const targetCount=(await state()).targets.length
 await control({enabled:false,scenario:'normal'})
 await page.reload()
 await page.getByRole('button',{name:'视频发布',exact:true}).click()
 await page.getByPlaceholder('输入计划名称').fill('关闭发送')
 await page.getByLabel('抖音',{exact:true}).check()
 await page.locator('select').last().selectOption({label:'园林示例.mp4'})
 await page.getByPlaceholder('填写文案，话题标签直接写在文案内').fill('关闭发送')
 await page.getByRole('button',{name:'保存并排队'}).click()
 await wait(async()=> (await state()).targets.length===targetCount+1)
 await control({enabled:true})
 await new Promise(r=>setTimeout(r,700))
 assert.equal((await state()).submissions,before,'old waiting task must not be submitted')
 const cross=await page.request.post(base+'/api/workspace/fixture-b/social',{data:last})
 assert.equal(cross.status(),422,'cross-company asset rejected')
 await page.getByLabel('切换公司').selectOption('fixture-b')
 await page.getByRole('button',{name:'发布记录',exact:true}).click()
 await page.getByText('暂无记录',{exact:true}).waitFor()
 const recover=await page.request.post(base+'/__test/recover',{data:{id:first}})
 assert.ok(recover.ok())
 const recovered=(await state()).targets.find(t=>t.id===first)
 assert.equal(recovered.state,'unknown')
 assert.equal((await state()).submissions,before)
 await page.getByLabel('切换公司').selectOption('fixture-a')
 await page.getByRole('button',{name:'视频发布',exact:true}).click()
 await page.locator('input[type=file]').setInputFiles(path.join(root,'tests/fixtures/social-manual/sample.mp4'))
 await page.getByText('视频已保存至当前公司素材。').waitFor()
 console.log('PASS verification continuation, idempotency, disabled send, old task isolation, tenant isolation, interrupted recovery, upload registration')
 console.log(JSON.stringify(await state()))
} finally {await browser.close()}
