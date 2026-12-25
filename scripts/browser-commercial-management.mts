import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'

const base = process.env.COMMERCIAL_TEST_ORIGIN
if (base !== 'http://localhost:3199') throw new Error('Only isolated local tests allowed')
const browser = await chromium.launch()
try {
  const context = await browser.newContext()
  const login = await context.request.post(base + '/api/login', {
    form: { email: 'admin@example.test', password: 'local-test-password-123' },
    maxRedirects: 0,
  })
  assert.equal(login.status(), 303)
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.goto(base + '/showcase-admin')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('开通客户网站')
  const field = (name: string) => page.locator('form:visible [name="' + name + '"]')
  const slug = 'audit' + Date.now()
  await field('name').fill(slug)
  await field('slug').fill(slug)
  await field('email').fill(slug + '@example.test')
  await field('template').selectOption({ index: 1 })
  await field('deal').fill('199.99')
  await click('创建并生成设密链接')
  await page.locator('textarea:visible').waitFor()
  const guest = await browser.newPage()
  const draft = await guest.goto(base + '/s/' + slug + '/zh')
  assert.equal(draft?.status(), 404)
  await click('客户档案')
  await page
    .locator('article')
    .filter({ hasText: slug })
    .getByRole('button', { name: '收款' })
    .click()
  await field('amount').fill('88.88')
  await field('date').fill('2026-10-16')
  await click('登记')
  await page
    .locator('p')
    .filter({ hasText: /建站款.*88\.88/ })
    .waitFor()
  await field('kind').selectOption('reversal')
  await field('reversal').selectOption({ index: 1 })
  assert.equal(await field('amount').inputValue(), '88.88')
  await field('date').fill('2026-10-16')
  await click('登记')
  await page
    .locator('p')
    .filter({ hasText: /冲正.*88\.88/ })
    .waitFor()
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 })
    for (const name of [
      '客户档案',
      '开通客户网站',
      '账号、域名与服务',
      '登记收款',
      '模板目录',
      '展示设置',
    ]) {
      await click(name)
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name + ' overflow ' + width,
      )
    }
  }
  console.log(
    'Provision, anonymous draft check, payment, reversal and six responsive tabs passed',
    draft?.status(),
  )
} finally {
  await browser.close()
}
