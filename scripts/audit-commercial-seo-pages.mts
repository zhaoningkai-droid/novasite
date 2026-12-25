import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'

const base = process.env.COMMERCIAL_TEST_ORIGIN
const url = process.env.DATABASE_URL
if (base !== 'http://localhost:3199' || !url || new URL(url).hostname !== '127.0.0.1' ||
    new URL(url).port !== '63150' || new URL(url).pathname !== '/commercial_app')
  throw new Error('Only the isolated local commercial_app is allowed')
const db = new Pool({ connectionString: url })
try {
  const tenant = (await db.query("SELECT id,slug,seo_indexing_enabled FROM tenants WHERE slug LIKE 'delivery-%' AND status='published' ORDER BY id DESC LIMIT 1")).rows[0]
  assert.ok(tenant, 'Run the isolated delivery smoke first')
  const product = (await db.query('SELECT slug FROM products WHERE tenant_id=$1 LIMIT 1', [tenant.id])).rows[0]
  assert.ok(product?.slug)
  const login = await fetch(base + '/api/login', { method: 'POST', headers: { origin: base }, redirect: 'manual',
    body: new URLSearchParams({ email: 'admin@example.test', password: 'local-test-password-123' }) })
  const cookie = login.headers.getSetCookie().map(v => v.split(';')[0]).join('; ')
  assert.match(cookie, /payload-token=/)
  async function create(collection: string, data: object) {
    const response = await fetch(base + '/api/' + collection + '?locale=zh', { method: 'POST',
      headers: { cookie, origin: base!, 'content-type': 'application/json' }, body: JSON.stringify(data) })
    const result = await response.json()
    assert.equal(response.status, 201, collection + ' ' + JSON.stringify(result))
    return result.doc
  }
  const suffix = randomUUID()
  const lexical = { root: { type: 'root', version: 1, direction: 'ltr', format: '', indent: 0,
    children: [{ type: 'paragraph', version: 1, direction: 'ltr', format: '', indent: 0,
      children: [{ type: 'text', version: 1, text: 'Audit content', format: 0, detail: 0, mode: 'normal', style: '' }] }] } }
  const newsCategory = await create('news-categories', { tenant: tenant.id, name: 'Audit news', slug: 'audit-' + suffix })
  const caseCategory = await create('case-categories', { tenant: tenant.id, name: 'Audit cases', slug: 'audit-' + suffix })
  const common = { tenant: tenant.id, title: 'Audit article', slug: 'audit-' + suffix, content: lexical, _status: 'published' }
  const news = await create('news', { ...common, category: newsCategory.id, summary: 'Audit news summary' })
  const cases = await create('cases', { ...common, category: caseCategory.id, summary: 'Audit case summary' })
  const blog = await create('posts', common)
  await db.query('UPDATE tenants SET seo_indexing_enabled=true WHERE id=$1 AND slug=$2', [tenant.id, tenant.slug])
  try {
    const paths = ['', '/products', '/products/' + product.slug, '/news', '/news/' + news.slug,
      '/cases', '/cases/' + cases.slug, '/blog', '/blog/' + blog.slug, '/about', '/contact', '/faqs']
    const sitemap = await (await fetch(base + '/s/' + tenant.slug + '/sitemap.xml')).text()
    for (const path of paths) {
      const response = await fetch(base + '/s/' + tenant.slug + '/zh' + path, { headers: { 'user-agent': 'Googlebot' } })
      assert.equal(response.status, 200, path)
      const html = await response.text()
      const links = html.match(/<link\b[^>]*>/g) || []
      const canonical = links.find(link => link.includes('rel="canonical"'))?.match(/href="([^"]+)"/)?.[1]
      assert.ok(canonical?.endsWith('/zh' + path), path + ' canonical: ' + canonical)
      assert.ok(sitemap.includes(canonical!), path + ' missing sitemap entry')
      assert.ok(!links.some(link => link.includes('hreflang="en"')), path + ' unexpected English alternate')
      assert.ok(!html.includes('name="robots" content="noindex'), path + ' unexpected noindex')
    }
    const robots = await (await fetch(base + '/s/' + tenant.slug + '/robots.txt')).text()
    assert.match(robots, /Sitemap:/)
    const locales = (await db.query('SELECT value FROM tenants_enabled_locales WHERE parent_id=$1', [tenant.id])).rows
    assert.ok(!locales.some(row => row.value === 'en'), 'Fixture must be Chinese-only')
    const inserted = (await db.query(
      'INSERT INTO tenants_enabled_locales ("order",parent_id,value) VALUES (99,$1,\'en\') RETURNING id',
      [tenant.id])).rows[0].id
    try {
      const articlePath = '/s/' + tenant.slug
      const readHtml = async (path: string) => (await fetch(base + path, { headers: { 'user-agent': 'Googlebot' } })).text()
      const untranslated = await readHtml(articlePath + '/en/news/' + news.slug)
      assert.match(untranslated, /noindex/, 'Untranslated page must not be indexed')
      const translated = await fetch(base + '/api/news/' + news.id + '?locale=en', {
        method: 'PATCH', headers: { cookie, origin: base!, 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'English audit article', summary: 'English summary', content: lexical }),
      })
      assert.equal(translated.status, 200, await translated.text())
      const english = await readHtml(articlePath + '/en/news/' + news.slug)
      const languageLinks = (english.match(/<link\b[^>]*>/g) || []).filter(link => /hreflang=/i.test(link))
      assert.ok(languageLinks.some(link => /hreflang="zh"/i.test(link)), JSON.stringify(languageLinks))
      assert.ok(languageLinks.some(link => /hreflang="en"/i.test(link)), JSON.stringify(languageLinks))
      assert.ok(!english.includes('name="robots" content="noindex'))
    } finally {
      await db.query('DELETE FROM tenants_enabled_locales WHERE id=$1 AND parent_id=$2', [inserted, tenant.id])
    }
    console.log('Local SEO: 12 page canonicals, language links, sitemap and robots passed')
  } finally {
    await db.query('UPDATE tenants SET seo_indexing_enabled=$1 WHERE id=$2 AND slug=$3',
      [tenant.seo_indexing_enabled, tenant.id, tenant.slug])
  }
} finally { await db.end() }
