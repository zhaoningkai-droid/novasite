import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { tsImport } from 'tsx/esm/api'
const origin = new URL(process.env.SINOTILE_AUDIT_ORIGIN || 'http://localhost:3100')
assert(['localhost', '127.0.0.1'].includes(origin.hostname))
const root = origin.origin + '/s/sinotile-sourcing/'
const { matrixPages } = await tsImport('../src/platform/antique-tile/content.ts', import.meta.url)
const { guides } = await tsImport('../src/platform/antique-tile/guides.ts', import.meta.url)
const b = await chromium.launch()
try {
  const p = await b.newPage()
  for (const path of [
    ...matrixPages.map((x) => x.dimension + '/' + x.slug),
    ...guides.map((x) => 'guides/' + x.slug),
  ]) {
    const [en, zh] = await Promise.all(
      ['en', 'zh'].map(async (lang) => {
        const r = await p.request.get(root + lang + '/' + path)
        assert.equal(r.status(), 200, path)
        return p.evaluate(
          (html) => {
            const m = new DOMParser().parseFromString(html, 'text/html').querySelector('main')
            const nodes = (sel) => Array.from(m.querySelectorAll(sel))
            return {
              counts: [
                'h2',
                'table',
                'tr',
                'article p',
                'article li',
                'details',
                'input[type=checkbox]',
                'form',
              ].map((s) => nodes(s).length),
              links: nodes('article a,.sts-card').map((a) =>
                a.getAttribute('href').split('/').slice(-2).join('/'),
              ),
              leaks: nodes('article p,article li, h2,td,.sts-faqs p')
                .filter((n) => /[a-z]{3,} [a-z]{3,} [a-z]{3,}/i.test(n.textContent))
                .map((n) => n.textContent.slice(0, 80)),
              chars: (m.querySelector('article')?.textContent.match(/\p{Script=Han}/gu) || [])
                .length,
            }
          },
          await r.text(),
        )
      }),
    )
    assert.deepEqual(zh.counts, en.counts, path)
    assert.deepEqual(zh.links, en.links, path)
    assert.deepEqual(zh.leaks, [], path)
    if (path.startsWith('guides/')) {
      assert(zh.chars > 700)
      console.log(path, zh.chars, zh.links.length)
    }
  }
  console.log('48 matched')
  for (const path of [
    '',
    'contact',
    'faqs',
    'about',
    'guides',
    'products',
    'materials',
    'solutions',
    'specs',
  ]) {
    const response = await p.goto(root + 'zh' + (path ? '/' + path : ''))
    assert.equal(response.status(), 200)
    assert.match(await p.locator('main h1').innerText(), /\p{Script=Han}/u)
    const missed = await p
      .locator('main h2,main h3,main p,main summary,main .ed-faq-page__answer')
      .evaluateAll((nodes) =>
        nodes.map((n) => n.textContent).filter((t) => /[a-z]{3,} [a-z]{3,} [a-z]{3,}/i.test(t)),
      )
    assert.deepEqual(missed, [], path)
  }
  console.log('9 Chinese landing pages checked')
} finally {
  await b.close()
}
