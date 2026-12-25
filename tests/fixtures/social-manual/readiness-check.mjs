import {chromium} from 'playwright'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:4180'
const control=async body=>{
  const response=await fetch(base+'/__test/control',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
  assert.ok(response.ok)
}
const browser=await chromium.launch({headless:true})
const page=await browser.newPage()
await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort())
try {
  await control({workerMode:'scheduled',platformReady:true})
  await page.goto(base+'/tests/fixtures/social-manual/')
  await page.getByLabel('Facebook',{exact:true}).check()
  await page.getByRole('button',{name:'确认并发布'}).waitFor()
  await page.getByLabel('视频号',{exact:true}).check()
  await control({workerMode:'scheduled',platformReady:false})
  await page.reload()
  await page.getByLabel('Facebook',{exact:true}).check()
  await page.getByText('Facebook / Instagram 本次尚不能确认发布。保存后请在发布计划中确认。').waitFor()
  await page.getByRole('button',{name:'保存并排队'}).waitFor()
  assert.equal(await page.getByRole('button',{name:'保存并发布'}).count(),0)
  await control({workerMode:'manual',platformReady:true})
  const api=base+'/api/workspace/fixture-a/social'
  const accounts=await (await page.request.get(api+'?section=accounts')).json()
  const assets=await (await page.request.get(api+'?section=assets')).json()
  const response=await page.request.post(api,{data:{action:'create-plan',requestKey:crypto.randomUUID(),
    name:'抖音到点确认',caption:'江南园林 #砖雕',assetId:assets.items.find(a=>a.filename==='多平台示例.mp4').id,
    accountIds:[accounts.items.find(a=>a.platform==='douyin').id],publishAt:new Date(Date.now()+5000).toISOString(),
    immediate:false,enabled:true}})
  assert.ok(response.ok(),await response.text())
  await page.getByRole('button',{name:'发布计划'}).click()
  await page.getByText('抖音到点确认',{exact:true}).waitFor()
  assert.equal(await page.getByRole('button',{name:'到点确认发布'}).count(),0)
  await page.getByRole('button',{name:'到点确认发布'}).waitFor({timeout:15000})
  const state=await (await fetch(base+'/__test/state')).json()
  assert.equal(state.submissions,0,'scheduled task must not publish without confirmation')
  await control({sauUnavailable:true})
  await page.getByRole('button',{name:'账号管理'}).click()
  await page.getByText(/抖音和视频号本地连接器尚未就绪/).waitFor()
  await page.getByText(/Instagram 视频发布需要启用平台可访问的 HTTPS 视频传输/).waitFor()
  assert.equal(await page.getByRole('row').filter({hasText:'视频号'}).getByRole('button',{name:'待接入'}).isDisabled(),true)
  console.log('PASS worker readiness, due-time confirmation and account setup guidance')
} finally {
  await control({workerMode:'manual',platformReady:true,sauUnavailable:false})
  await browser.close()
}
