import asyncio
from pathlib import Path
from patchright.async_api import async_playwright
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(channel='chromium',headless=True)
  context=await browser.new_context(viewport={'width':1280,'height':900},device_scale_factor=1)
  async def route(r):
   if r.request.url.startswith('http://127.0.0.1:4178/'): await r.continue_()
   else: await r.abort()
  await context.route('**/*',route)
  page=await context.new_page()
  await page.goto('http://127.0.0.1:4178/tests/fixtures/social-demo/')
  out=Path('docs/social-center/evidence')
  for label,slug in [('账号管理','accounts'),('视频发布','publish'),('发布计划','plans'),('发布记录','records')]:
   await page.get_by_role('button',name=label,exact=True).click()
   await page.get_by_role('heading',name=label,exact=True).wait_for()
   if slug=='accounts': await page.get_by_text('示例砖雕账号').first.wait_for()
   if slug=='publish':
    await page.get_by_label('抖音',exact=True).check()
    await page.get_by_placeholder('输入计划名称').fill('园林介绍')
    await page.get_by_placeholder('填写文案，话题标签直接写在文案内').fill('江南园林 #砖雕')
    await page.locator('select').last.select_option('demo-video')
   if slug=='plans': await page.get_by_text('园林介绍').first.wait_for()
   if slug=='records':
    await page.get_by_text('示例失败原因').wait_for()
    await page.get_by_text('发布成功 · 人工确认',exact=True).wait_for()
    overdue=page.get_by_role('row').filter(has_text='旧测试计划')
    await overdue.get_by_text('已超时 · 未执行',exact=True).wait_for()
    assert await overdue.get_by_role('button').count()==0
   await page.screenshot(path=str(out/('isolated-'+slug+'.png')),full_page=True)
  await page.get_by_role('button',name='视频发布',exact=True).click()
  for scheduled,enabled in [(False,True),(True,True),(False,False),(True,False)]:
   await page.get_by_placeholder('输入计划名称').fill('四种组合测试')
   await page.get_by_placeholder('填写文案，话题标签直接写在文案内').fill('园林 #测试')
   await page.locator('select').last.select_option('demo-video')
   await page.get_by_label('抖音',exact=True).check()
   await page.get_by_label('定时发布' if scheduled else '立即发布',exact=True).check()
   if scheduled: await page.get_by_label('定时发布时间（北京时间）').fill('2030-01-01T10:00')
   await page.get_by_label('立即开启' if enabled else '暂不开启',exact=True).check()
   await page.get_by_role('button',name=('保存定时计划' if scheduled else '保存并排队') if enabled else '保存计划',exact=True).click()
   await page.wait_for_function("document.querySelector('input[placeholder=输入计划名称]')?.value === ''")
   import json
   post=json.loads(await page.locator('html').get_attribute('data-demo-posts'))[-1]
   assert post['immediate'] is (not scheduled) and post['enabled'] is enabled, post
   if scheduled: assert post['publishAt']=='2030-01-01T02:00:00.000Z', post
  await page.get_by_role('button',name='发布记录',exact=True).click()
  await page.get_by_label('切换公司').select_option('demo-b')
  await page.get_by_text('暂无记录').wait_for()
  await page.get_by_role('button',name='视频发布',exact=True).click()
  assert await page.get_by_placeholder('输入计划名称').input_value()==''
  assert await page.get_by_label('抖音',exact=True).is_disabled()
  print('PASS 四页截图、切换公司后清空表单并禁用无账号平台')
  await browser.close()
asyncio.run(main())
