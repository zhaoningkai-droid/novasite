import {chromium} from 'playwright'
import assert from 'node:assert/strict'

if (process.env.SOCIAL_NEXT_TEST !== 'true' || !process.env.SOCIAL_NEXT_TEST_PASSWORD)
  throw Error('Isolated Next test required')
const base='http://127.0.0.1:4190'
const browser=await chromium.launch({headless:true})
const context=await browser.newContext()
await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort())
const page=await context.newPage()
try {
  const login=await context.request.post(base+'/api/login',{form:{email:'editor@example.invalid',
    password:process.env.SOCIAL_NEXT_TEST_PASSWORD,redirect:'/workspace/companies'},maxRedirects:0,headers:{origin:base}})
  assert.equal(login.status(),303)
  await page.goto(base+'/workspace/fixture-a/social/publish')
  await page.getByPlaceholder('输入计划名称').fill('确认入口隔离计划')
  await page.getByLabel('抖音',{exact:true}).check()
  await page.locator('select').filter({has:page.locator('option',{hasText:'fixture.mp4'})}).selectOption({label:'fixture.mp4'})
  await page.getByPlaceholder('填写文案，话题标签直接写在文案内').fill('隔离确认文案')
  await page.getByRole('button',{name:'保存并排队',exact:true}).click()
  await page.getByText('计划已保存，未检测到发布服务，尚未发布。').waitFor()
  const response=await context.request.get(base+'/api/workspace/fixture-a/social?section=plans')
  const plan=(await response.json()).items.find(p=>p.name==='确认入口隔离计划')
  assert.ok(plan)
  await page.goto(base+'/workspace/fixture-a/social/records?plan='+plan.id)
  await page.getByText('等待人工确认').waitFor()
  const link=page.getByRole('link',{name:'前往发布计划确认'})
  assert.equal(await link.getAttribute('href'),'/workspace/fixture-a/social/plans?plan='+plan.id)
  await link.click()
  await page.getByText('当前显示指定计划。').waitFor()
  await page.getByText('确认入口隔离计划',{exact:true}).waitFor()
  const selected=await context.request.get(base+'/api/workspace/fixture-a/social?section=plans&plan='+plan.id)
  assert.deepEqual((await selected.json()).items.map(p=>p.id),[plan.id])
  const denied=await context.request.get(base+'/api/workspace/fixture-b/social?section=plans&plan='+plan.id)
  assert.equal(denied.status(),403)
  await page.getByRole('link',{name:'查看全部计划'}).click()
  await page.getByRole('heading',{name:'发布计划'}).waitFor()
  console.log('PASS real Next confirmation link, focused plan, all plans and cross-company denial')
} finally { await browser.close() }
