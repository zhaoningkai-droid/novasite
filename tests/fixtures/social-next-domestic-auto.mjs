import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

if (process.env.SOCIAL_NEXT_TEST !== 'true' || process.env.SOCIAL_NEXT_DOMESTIC_AUTO_TEST !== 'true' ||
    process.env.SOCIAL_NEXT_FAKE_BRIDGE !== 'true') throw Error('Isolated fake bridge required')
const base='http://127.0.0.1:4190'
const browser=await chromium.launch({headless:true})
const context=await browser.newContext()
await context.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort())
const page=await context.newPage()
let confirmation=''
page.on('dialog',async d=>{confirmation=d.message(); await d.accept()})
try {
  const login=await context.request.post(base+'/api/login',{form:{email:'editor@example.invalid',
    password:process.env.SOCIAL_NEXT_TEST_PASSWORD,redirect:'/workspace/companies'},maxRedirects:0,headers:{origin:base}})
  assert.equal(login.status(),303)
  await page.goto(base+'/workspace/fixture-a/social/publish')
  await page.getByPlaceholder('输入计划名称').fill('国内确认提交隔离验收')
  for (const label of ['快手','小红书']) await page.getByLabel(label,{exact:true}).check()
  await page.locator('select').filter({has:page.locator('option',{hasText:'fixture.mp4'})}).selectOption({label:'fixture.mp4'})
  await page.getByPlaceholder('填写文案，话题标签直接写在文案内').fill('隔离测试文案\n#测试')
  await page.getByRole('button',{name:'确认并发布',exact:true}).click()
  await page.getByText(/已确认本次发布安排/).waitFor()
  assert.match(confirmation,/核对后由服务提交公开发布/)
  let rows=[]
  for (let i=0;i<160;i++) {
    const r=await context.request.get(base+'/api/workspace/fixture-a/social?section=records')
    rows=(await r.json()).items.filter(x=>x.name==='国内确认提交隔离验收')
    if (rows.length===2 && rows.every(x=>x.state==='published')) break
    await new Promise(resolve=>setTimeout(resolve,250))
  }
  assert.equal(rows.length,2)
  assert.ok(rows.every(x=>x.state==='published' && x.attempts===1),JSON.stringify(rows))
  const calls=(await readFile(process.env.SOCIAL_NEXT_FAKE_LOG,'utf8')).trim().split('\n').map(JSON.parse)
  assert.deepEqual(calls.map(x=>x.platform).sort(),['kuaishou','xiaohongshu'].sort())
  console.log('PASS real Next workbench, per-target confirmation, worker and fake domestic acknowledgments, one call per platform')
} finally {await browser.close()}
