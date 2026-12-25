import {chromium} from 'playwright'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:4180'
const state=async()=>await (await fetch(base+'/__test/state')).json()
const control=async scenario=>{
  const response=await fetch(base+'/__test/control',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({scenario})})
  assert.equal(response.ok,true)
}
const wait=async fn=>{
  for(let i=0;i<160;i++) {const result=await fn();if(result)return result;await new Promise(r=>setTimeout(r,150))}
  throw Error('Timed out: '+JSON.stringify(await state()))
}
const browser=await chromium.launch({headless:true})
const page=await browser.newPage({viewport:{width:1280,height:900}})
await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort())
page.on('dialog',d=>void d.accept())
try {
  const existing=new Set((await state()).targets.map(t=>t.id))
  await control('upload-failed')
  await page.goto(base+'/tests/fixtures/social-manual/')
  await page.getByPlaceholder('输入计划名称').fill('国内四平台单条补发验收')
  for(const label of ['抖音','视频号','快手','小红书']) await page.getByLabel(label,{exact:true}).check()
  await page.locator('select').last().selectOption({label:'多平台示例.mp4'})
  await page.getByPlaceholder('填写文案，话题标签直接写在文案内').fill('白墙嵌青砖花窗造江南园林\n#园林')
  await page.getByRole('button',{name:'确认并发布'}).click()
  const rows=await wait(async()=>{
    const rows=(await state()).targets.filter(t=>!existing.has(t.id))
    return rows.length===4 && rows.every(t=>['unknown','failed'].includes(t.state)) && rows
  })
  assert.deepEqual(Object.fromEntries(rows.map(r=>[r.platform,r.state])),
    {douyin:'failed',wechat:'unknown',kuaishou:'unknown',xiaohongshu:'unknown'})
  await control('normal')
  await page.getByRole('button',{name:'发布记录',exact:true}).click()
  const row=platform=>page.getByRole('row').filter({hasText:'国内四平台单条补发验收'}).filter({hasText:platform})
  await row('抖音').getByRole('button',{name:'重新发布'}).click()
  await wait(async()=> (await state()).targets.find(t=>t.id===rows.find(r=>r.platform==='douyin').id)?.state==='unknown')
  const rejected=await page.request.post(base+'/api/workspace/fixture-a/social',{data:{
    action:'retry-domestic',id:rows.find(r=>r.platform==='xiaohongshu').id,confirmed:true}})
  assert.equal(rejected.ok(),false)
  await row('快手').getByRole('button',{name:'人工核实'}).click()
  const dialog=page.getByRole('dialog',{name:'核实平台作品'})
  await dialog.getByLabel('原发布视频').waitFor()
  await dialog.locator('select').selectOption('published')
  await dialog.getByRole('checkbox').check()
  await dialog.getByRole('button',{name:'保存核实结果'}).click()
  const final=await wait(async()=>{
    const rows=(await state()).targets.filter(t=>!existing.has(t.id))
    return rows.some(t=>t.platform==='kuaishou' && t.state==='published') && rows
  })
  assert.equal(final.length,4)
  assert.equal(final.find(r=>r.platform==='douyin').attempts,1)
  assert.ok(final.filter(r=>r.platform!=='douyin').every(r=>r.attempts===1))
  assert.equal(final.find(r=>r.platform==='xiaohongshu').state,'unknown')
  console.log('PASS 四平台独立处理、仅失败目标补发、待核实拒绝重发、单平台人工核实')
} finally {await control('normal');await browser.close()}
