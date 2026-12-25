import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const origin = new URL(process.env.SINOTILE_AUDIT_ORIGIN || 'http://localhost:3100')
assert(['localhost', '127.0.0.1'].includes(origin.hostname))
const base = '/s/sinotile-sourcing'
const browser = await chromium.launch()
try {
  const p = await browser.newPage()
  const paths = new Set([''])
  const titles = new Set()
  for (const path of paths) {
    const res = await p.request.get(origin.origin + base + '/zh' + path, { timeout: 90000 })
    assert.equal(res.status(), 200, path)
    const m = await p.evaluate(
      (html) => {
        const doc = new DOMParser().parseFromString(html, 'text/html')
        return {
          lang: doc.documentElement.lang,
          title: doc.title,
          h1: doc.querySelectorAll('h1').length,
          canonical: doc.querySelector('[rel=canonical]')?.href,
          links: Array.from(doc.links, (a) => a.getAttribute('href')),
          sw: doc.querySelector('.st-switch')?.getAttribute('href'),
        }
      },
      await res.text(),
    )
    assert.equal(m.lang, 'zh-CN', path)
    assert.equal(m.h1, 1, path)
    assert.equal(m.sw, base + '/en' + path, path)
    assert.equal(new URL(m.canonical).pathname, '/zh' + path)
    assert.match(m.title, /\p{Script=Han}/u)
    titles.add(m.title)
    for (const link of m.links)
      if (link.startsWith(base + '/zh/')) paths.add(link.slice((base + '/zh').length))
  }
  assert.equal(paths.size, 57)
  assert.equal(titles.size, 57)
  console.log('57 Chinese pages, unique titles, canonical URLs and English switches OK')
  for (const width of [320, 390, 1440]) {
    await p.setViewportSize({ width, height: 840 })
    for (const path of ['', '/products', '/products/glazed-roof-tiles', '/guides', '/contact']) {
      await p.goto(origin.origin + base + '/zh' + path)
      await p.waitForTimeout(350)
      const w = await p.evaluate(() => document.documentElement.scrollWidth)
      assert.equal(w, width, path)
      if (path === '') await p.screenshot({ path: '/tmp/sinotile-zh-' + width + '.png' })
    }
    await p.locator('.ed-header__inner>.sts-button').click()
    assert.equal(await p.locator('dialog[open] [required]').count(), 2)
    await p.keyboard.press('Escape')
    await p.locator('.st-switch').click()
    await p.waitForURL('**/en/contact')
    assert.equal(await p.locator('.st-switch').getAttribute('href'), base + '/zh/contact')
    console.log(width, 'navigation & quote OK')
  }
} finally {
  await browser.close()
}
