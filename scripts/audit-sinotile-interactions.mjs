import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch()
// Local preview only. Intercept all inquiry requests before entering test data.
const origin = new URL(process.env.SINOTILE_AUDIT_ORIGIN || 'http://localhost:3100')
assert(['localhost', '127.0.0.1'].includes(origin.hostname))
const zh = process.argv.includes('--zh')
const url = origin.origin + '/s/sinotile-sourcing/' + (zh ? 'zh' : 'en')
try {
  for (const width of [320, 390, 768, 1024, 1152, 1280, 1440]) {
    const p = await browser.newPage({ viewport: { width, height: 768 } })
    p.setDefaultTimeout(18000)
    const load = async (path) => {
      await p.goto(url + path)
      await p.waitForFunction(() =>
        decodeURIComponent(document.querySelector('.sts-float-whatsapp').href).includes(
          document.title,
        ),
      )
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width)
    }
    await load('')
    const triggers = await p.locator('button[aria-haspopup=dialog]:visible').all()
    assert(triggers.length >= 3, 'Expected header, hero and footer quote buttons')
    for (const trigger of triggers) {
      await trigger.click()
      const modal = p.locator('dialog.sts-dialog[open]')
      await modal.waitFor()
      for (const expanded of [false, true]) {
        if (expanded) await modal.locator('summary').click()
        const box = await modal.boundingBox()
        assert(Math.abs(box.x * 2 + box.width - width) < 2, 'Quote horizontal centering')
        assert(Math.abs(box.y * 2 + box.height - 768) < 2, 'Quote vertical centering')
        assert(box.y >= 12 && box.x >= 12)
        assert(await modal.evaluate((el) => el.scrollWidth === el.clientWidth))
        assert.equal(await modal.locator('[required]').count(), 2)
      }
      await modal.locator('button[type=submit]').scrollIntoViewIfNeeded()
      await p.keyboard.press('Escape')
      await modal.waitFor({ state: 'hidden' })
      assert(await trigger.evaluate((el) => document.activeElement === el))
    }
    await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    const mobile = await p.locator('.ed-mobile-menu').isVisible()
    if (mobile) {
      await p.locator('.ed-mobile-menu>summary').click()
      await p.locator('.ed-mobile-menu__panel summary').first().click()
      await p.keyboard.press('Escape')
      assert(!(await p.locator('.ed-mobile-menu').evaluate((e) => e.open)))
    } else {
      for (const name of ['products', 'materials', 'solutions', 'specs']) {
        const btn = p.locator('[data-menu=' + name + '] button')
        await btn.hover()
        await btn.click()
        assert.equal(await btn.getAttribute('aria-expanded'), 'true')
        assert.equal(
          await p.locator('#tenant-menu-' + name + ' .sts-all-link').getAttribute('href'),
          new URL(url).pathname + '/' + name,
        )
        await p.keyboard.press('Escape')
        assert.equal(await btn.getAttribute('aria-expanded'), 'false')
      }
    }
    await load('/products')
    const counts = []
    for (const button of await p.locator('.sts-filters button').all()) {
      await button.click()
      await p.waitForFunction(
        (i) =>
          document.querySelectorAll('.sts-filters button')[i].getAttribute('aria-pressed') ===
          'true',
        counts.length,
      )
      counts.push(await p.locator('.sts-card-grid--catalog a.sts-card:visible').count())
    }
    assert.deepEqual(counts, [12, 5, 2, 3, 2])
    await p.locator('.sts-filters button').first().click()
    const find = p.locator('.sts-catalog input[type=search]')
    if (zh) {
      await find.fill('琉璃瓦')
      await p.locator('.sts-catalog-item').first().waitFor()
      assert((await p.locator('.sts-catalog-item').count()) < 12)
      await p.locator('.sts-catalog-tools select').selectOption('desc')
      await find.clear()
    }
    await find.fill('no-such-product-83701')
    await p.locator('.sts-no-results button').click()
    assert.equal(await p.locator('.sts-catalog-item').count(), 12)
    const compare = p.locator('.sts-catalog-actions button[aria-pressed]')
    for (let i = 0; i < 3; i++) await compare.nth(i).click()
    assert(await compare.nth(3).isDisabled())
    await p.locator('.sts-compare-bar button').first().click()
    await p.locator('dialog[open].sts-compare table').waitFor()
    await p.keyboard.press('Escape')
    await p.locator('.sts-compare-bar button').last().click()
    await p.locator('.sts-catalog-actions button[aria-haspopup=dialog]').first().click()
    assert.equal(await p.locator('dialog[open] [required]').count(), 2)
    await p.keyboard.press('Escape')
    await load('/contact')
    await p.route('**/api/submit-inquiry', async (r) => {
      const input = r.request().postDataJSON()
      assert.equal(input.site, 'sinotile-sourcing')
      assert.equal(input.name, '')
      await r.fulfill({ status: 201, json: { ok: true } })
    })
    const f = p.locator('.ed-contact-form')
    assert.equal(await f.locator('[required]').count(), 2)
    await f.locator('[name=email]').fill('buyer@example.org')
    await f.locator('[name=message]').fill('Please quote glazed tiles.')
    await f.locator('[type=submit]').click()
    await p.locator('.ed-contact-success').waitFor()
    console.log(width, 'navigation filters search comparison RFQ contact OK')
    await p.close()
  }
} finally {
  await browser.close()
}
