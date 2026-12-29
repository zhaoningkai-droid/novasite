import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import sharp from 'sharp'

if (process.env.STAGE05_MOCK_AI !== 'true') throw Error('Use the synthetic AI provider only')
const base = 'http://127.0.0.1:3204'
const out = 'artifacts/novasite-stage05'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ timeout: 30000, args: ['--disable-gpu'] })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
const start = Date.now()
const timings = []
try {
  const login = await context.request.post(base + '/api/login', {
    form: { email: 'stage04-admin@example.test', password: 'local-stage04-password', redirect: '/workspace/ai-builder' },
    maxRedirects: 0,
  })
  assert.equal(login.status(), 303)
  await page.goto(base + '/workspace/ai-builder', { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.getByRole('heading', { name: 'AI 智能填站工作台' }).waitFor()
  await page.screenshot({ path: out + '/01-ai-builder-entry.png', fullPage: true })

  const scenarios = [
    { code: 'A', count: 10, locales: ['en'], label: 'English-only' },
    { code: 'B', count: 30, locales: ['zh', 'en'], label: 'Chinese-English' },
    { code: 'C', count: 60, locales: ['en', 'es', 'de', 'fr', 'ru'], label: 'Five public languages' },
  ].filter((scenario) => scenario.code === process.env.STAGE05_ONLY)
  if (scenarios.length !== 1) throw Error('Set STAGE05_ONLY=A, B, or C. Each scenario runs in a fresh browser context.')
  for (const scenario of scenarios) {
    await page.getByRole('button', { name: '新建填站任务' }).click()
    await page.getByRole('heading', { name: 'AI 智能填站工作台' }).waitFor()
    await page.locator('.ai-builder__locales').waitFor({ state: 'visible', timeout: 30000 })
    const zh = page.locator('.ai-builder__chip').filter({ hasText: '简体中文' }).locator('input')
    if (await zh.isChecked() && !scenario.locales.includes('zh')) await zh.uncheck()
    if (!await zh.isChecked() && scenario.locales.includes('zh')) await zh.check()
    for (const locale of ['es', 'de', 'fr', 'ru']) {
      const label = { es: '西班牙语', de: '德语', fr: '法语', ru: '俄语' }[locale]
      const checkbox = page.locator('.ai-builder__chip').filter({ hasText: label }).locator('input')
      if (await checkbox.isChecked() !== scenario.locales.includes(locale)) await checkbox.setChecked(scenario.locales.includes(locale))
    }
    await page.getByLabel('网站默认公开语言').selectOption('en')
    await page.screenshot({ path: `${out}/02-${scenario.code}-languages.png`, fullPage: true })

    const raw = `SCENARIO=${scenario.code}\nPRODUCT_COUNT=${scenario.count}\nSynthetic test only. A sample industrial company with ${scenario.count} products. HX-M12 Bolt model HX-M12, material and exact size must be confirmed from customer supplied source. This fixture contains no genuine customer data.`
    await page.getByPlaceholder(/公司名、主营产品清单/).fill(raw)
    const png = await sharp({ create: { width: 720, height: 720, channels: 3, background: scenario.code === 'A' ? '#176B87' : '#BB7730' } }).png().toBuffer()
    await page.locator('input[type=file][accept="image/*"]').setInputFiles([
      { name: 'HX-M12-Bolt-Front.png', mimeType: 'image/png', buffer: png },
      { name: 'HX-M12-Bolt-Back.png', mimeType: 'image/png', buffer: png },
    ])
    await page.getByText(/已上传 2 张图片并保存到当前任务/).waitFor({ timeout: 30000 })
    await page.getByPlaceholder(/公司名、主营产品清单/).fill(raw)
    assert.equal(await page.getByPlaceholder(/公司名、主营产品清单/).inputValue(), raw)
    await page.screenshot({ path: `${out}/03-${scenario.code}-materials.png`, fullPage: true })

    const analyzeStart = Date.now()
    await page.getByRole('button', { name: 'AI 智能分析并生成整站草稿' }).click()
    await page.getByText(`产品与参数 (${scenario.count})`, { exact: true }).waitFor({ timeout: 90000 })
    const analyzeMs = Date.now() - analyzeStart
    await page.screenshot({ path: `${out}/04-${scenario.code}-company-review.png`, fullPage: true })
    await page.locator('.ai-builder__subtabs button').filter({ hasText: `产品与参数 (${scenario.count})` }).click()
    const firstCard = page.locator('.ai-builder__product-card').first()
    await firstCard.getByText('没有匹配客户图片', { exact: false }).waitFor()
    // Similar filenames are deliberately ambiguous. Operator explicitly assigns one image.
    await firstCard.locator('.ai-builder__image-match label').first().locator('input').check()
    await page.screenshot({ path: `${out}/05-${scenario.code}-product-image-review.png`, fullPage: true })
    await page.getByRole('button', { name: /下一步：选择\/匹配网站模板/ }).click()
    await page.screenshot({ path: `${out}/06-${scenario.code}-template-review.png`, fullPage: true })

    const buildStart = Date.now()
    await page.getByRole('button', { name: '生成网站预览草稿' }).click()
    await page.getByText('已生成预览站！', { exact: false }).waitFor({ timeout: 120000 })
    const buildMs = Date.now() - buildStart
    const summaryText = await page.locator('.ai-builder__summary-banner').innerText()
    const previewLink = page.getByRole('link', { name: /打开默认预览站/ })
    const previewPath = await previewLink.getAttribute('href')
    assert.ok(previewPath)
    await page.screenshot({ path: `${out}/07-${scenario.code}-build-summary.png`, fullPage: true })

    const previewPage = await context.newPage()
    await previewPage.goto(new URL(previewPath, base).href, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await previewPage.locator('body').waitFor()
    await previewPage.screenshot({ path: `${out}/08-${scenario.code}-public-preview-home.png`, fullPage: true })
    const chineseStatus = (await context.request.get(new URL(previewPath.replace(/\/en$/, '/zh'), base).href)).status()
    assert.equal(chineseStatus, scenario.locales.includes('zh') ? 200 : 404, 'Chinese preview must match the selected public locales')
    const sitemapStatus = (await context.request.get(new URL(previewPath.replace(/\/en$/, '/sitemap.xml'), base).href)).status()
    assert.equal(sitemapStatus, 404, 'building site sitemap must not be public')
    const sessionResponse = await context.request.get(base + '/api/platform/ai-builder/sessions')
    assert.ok(sessionResponse.ok())
    const { sessions } = await sessionResponse.json()
    const builtSession = sessions.find((item) => item.tenantId && item.buildSummary?.slug === new URL(previewPath, base).pathname.split('/')[2])
    assert.ok(builtSession, 'generated preview session must be recorded')
    const publishAttempt = await context.request.post(base + '/api/platform/ai-builder/action', {
      headers: { origin: base, 'content-type': 'application/json' },
      data: { action: 'publish', sessionId: builtSession.id },
    })
    assert.equal(publishAttempt.status(), 409, 'unconfirmed preview must reject formal publishing')
    const repeatBuild = await context.request.post(base + '/api/platform/ai-builder/build', {
      headers: { origin: base, 'content-type': 'application/json' },
      data: { sessionId: builtSession.id },
    })
    assert.equal(repeatBuild.status(), 409, 'a generated preview must not be imported a second time')
    const productLink = previewPage.locator('a[href*="/products/"]').first()
    if (await productLink.count()) {
      await productLink.click()
      await previewPage.waitForLoadState('domcontentloaded')
      await previewPage.screenshot({ path: `${out}/09-${scenario.code}-public-preview-product.png`, fullPage: true })
    }
    await previewPage.close()
    timings.push({ scenario: scenario.label, products: scenario.count, analyzeMs, buildMs, summary: summaryText, sitemapStatus, publishBlocked: publishAttempt.status(), repeatBuildBlocked: repeatBuild.status() })
    console.log(JSON.stringify(timings[timings.length - 1]))
  }
  await page.screenshot({ path: `${out}/10-session-list.png`, fullPage: true })
  console.log('STAGE05_SYNTHETIC_FLOW_OK', JSON.stringify({ totalMs: Date.now() - start, timings }))
} finally {
  await context.close()
  await browser.close()
}
