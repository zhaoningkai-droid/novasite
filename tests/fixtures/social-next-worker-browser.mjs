// Real workbench and worker, with a local subprocess stub in place of every platform.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

if (process.env.SOCIAL_NEXT_FAKE_BRIDGE!=='true' ||
    new URL(process.env.DATABASE_URL).pathname!=='/novasite_social_next_test')
  throw Error('Isolated fake bridge required')
const base='http://127.0.0.1:4190'
const browser=await chromium.launch({headless:true})
const context=await browser.newContext()
await context.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort())
const page=await context.newPage()
page.on('dialog',dialog=>void dialog.accept())
try {
  const login=await context.request.post(base+'/api/login',{form:{
    email:'editor@example.invalid',password:process.env.SOCIAL_NEXT_TEST_PASSWORD,redirect:'/workspace/companies'
  },maxRedirects:0,headers:{origin:base}})
  assert.equal(login.headers().location,'/workspace/fixture-a/website/analytics')
  await page.goto(base+'/workspace/fixture-a/social/publish')
  await page.getByPlaceholder('输入计划名称').fill('正式工作进程隔离联测')
  for (const label of ['抖音','视频号','快手','小红书']) await page.getByLabel(label,{exact:true}).check()
  await page.locator('select').filter({has:page.locator('option',{hasText:'fixture.mp4'})}).selectOption({label:'fixture.mp4'})
  await page.getByPlaceholder('填写文案，话题标签直接写在文案内').fill('隔离平台视频发布验收\n#测试')
  await page.getByRole('button',{name:'确认并发布',exact:true}).click()
  await page.getByText(/已确认本次发布安排/).waitFor()
  let rows=[]
  for (let i=0;i<160;i++) {
    const response=await context.request.get(base+'/api/workspace/fixture-a/social?section=records')
    rows=(await response.json()).items.filter(r=>r.name==='正式工作进程隔离联测')
    if(rows.length===4 && rows.every(r=>r.platform==='douyin'?r.state==='failed':r.state==='unknown')) break
    await new Promise(resolve=>setTimeout(resolve,250))
  }
  assert.equal(rows.length,4)
  assert.ok(rows.every(r=>r.attempts===1 && (r.platform==='douyin'?r.state==='failed':r.state==='unknown')),JSON.stringify(rows))
  await page.goto(base+'/workspace/fixture-a/social/records')
  await page.getByRole('row').filter({hasText:'正式工作进程隔离联测'}).first().waitFor()
  const douyin=page.getByRole('row').filter({hasText:'正式工作进程隔离联测'}).filter({hasText:'抖音'})
  await douyin.getByRole('button',{name:'重新发布'}).click()
  for (let i=0;i<120;i++) {
    const response=await context.request.get(base+'/api/workspace/fixture-a/social?section=records')
    rows=(await response.json()).items.filter(r=>r.name==='正式工作进程隔离联测')
    if(rows.length===4 && rows.every(r=>r.state==='unknown')) break
    await new Promise(resolve=>setTimeout(resolve,250))
  }
  assert.ok(rows.every(r=>r.state==='unknown' && r.attempts===1),JSON.stringify(rows))
  const calls=(await readFile(process.env.SOCIAL_NEXT_FAKE_LOG,'utf8')).trim().split('\n').map(JSON.parse)
  assert.deepEqual(calls.map(c=>c.platform).sort(),['douyin','douyin','kuaishou','wechat','xiaohongshu'].sort())
  const admin=await context.request.post(base+'/api/login',{form:{
    email:'admin@example.invalid',password:process.env.SOCIAL_NEXT_TEST_PASSWORD,redirect:'/workspace/companies'
  },maxRedirects:0,headers:{origin:base}})
  assert.equal(admin.status(),303)
  await page.goto(base+'/workspace/fixture-a/social/records')
  for (const [platform,label,link] of [
    ['kuaishou','快手','https://www.kuaishou.com/short-video/fixture123'],
    ['xiaohongshu','小红书','https://www.xiaohongshu.com/explore/fixture123'],
  ]) {
    const row=page.getByRole('row').filter({hasText:'正式工作进程隔离联测'}).filter({hasText:label})
    await row.getByRole('button',{name:'核实平台结果'}).click()
    const candidate=row.getByRole('link',{name:'打开候选作品核对'})
    await candidate.waitFor()
    assert.equal(await candidate.getAttribute('href'),link)
    if (process.env.SOCIAL_NEXT_EVIDENCE_DIR)
      await page.screenshot({path:process.env.SOCIAL_NEXT_EVIDENCE_DIR+'/domestic-candidate-'+platform+'.png',fullPage:true})
    await row.getByRole('button',{name:'人工核实'}).click()
    await page.getByLabel('核实结果').selectOption('published')
    assert.equal(await page.getByPlaceholder(label+'作品链接').inputValue(),link)
    assert.equal(await page.getByRole('button',{name:'保存核实结果'}).isDisabled(),true)
    await page.getByRole('button',{name:'关闭',exact:true}).click()
    const response=await context.request.get(base+'/api/workspace/fixture-a/social?section=records')
    assert.equal((await response.json()).items.find(r=>r.name==='正式工作进程隔离联测' && r.platform===platform).state,'unknown')
  }
  const after=(await readFile(process.env.SOCIAL_NEXT_FAKE_LOG,'utf8')).trim().split('\n').map(JSON.parse)
  assert.deepEqual(after,calls,'inspection must never submit another publication')
  console.log('PASS real workbench candidate links, manual review and unchanged unknown states')
  console.log('PASS real workbench, manual worker, four offline targets and single-target retry')
} finally {await browser.close()}
