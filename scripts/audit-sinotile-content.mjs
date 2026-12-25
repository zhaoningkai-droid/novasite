import { chromium } from 'playwright'
import { readFile, writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'

const publicOrigin = new URL(process.env.SINOTILE_PUBLIC_ORIGIN || 'https://www.sinotilesourcing.com').origin
const origin = process.env.SINOTILE_AUDIT_ORIGIN || 'http://localhost:3100'
import { tsImport } from 'tsx/esm/api'
import sharp from 'sharp'
const { matrixPages, WHATSAPP } = await tsImport('../src/platform/antique-tile/content.ts', import.meta.url)
const { guides } = await tsImport('../src/platform/antique-tile/guides.ts', import.meta.url)
const slugs = matrixPages.map(item => item.slug)
const dimensions = matrixPages.map(item => item.dimension)
const guideSlugs = guides.map(item => item.slug)
const assets = JSON.parse(await readFile('public/sites/sinotile/image-sources.json', 'utf8'))
for (const asset of assets) {
  const data = await readFile('public/sites/sinotile/' + asset.file)
  const info = await sharp(data).metadata()
  if (data.length !== asset.webpBytes || info.width !== 1600 || info.height !== 1000 || info.format !== 'webp' ||
      (/fish-scale|thin-grey|asa-synthetic/.test(asset.file) && (data.length < 80000 || data.length > 180000 || asset.license !== 'CC0'))) throw Error(asset.file)
}
if (slugs.length !== 40 || guideSlugs.length !== 8) throw new Error(`Unexpected source counts: ${slugs.length}, ${guideSlugs.length}`)
const basePages = ['', '/about', '/contact', '/faqs', '/products', '/materials', '/solutions', '/specs', '/guides'].map((path) => ({ path, kind: 'index' }))
const urls = [...basePages, ...slugs.map((slug, i) => ({ path: `/${dimensions[i]}/${slug}`, kind: 'detail' })), ...guideSlugs.map((slug) => ({ path: `/guides/${slug}`, kind: 'guide' }))]
const paths = new Set(urls.map(u => u.path))
if (paths.size !== 57) throw Error('Duplicate site route')
for (const item of matrixPages) {
  if (new Set(item.related.map(path => path.split('/')[1])).size !== 3 ||
      item.related.some(path => !paths.has(path) || path.startsWith('/' + item.dimension + '/'))) throw Error(item.slug)
}
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage()
const results = []
const allLinks = new Set()
const fragments = new Map()
const images = new Set()
const unique = new Map()
const sensitive = /lorem ipsum|coming soon|yourcompany\.com|example\.com|\bTBD\b|\bplaceholder\b|hebei[ -]?de[ -]?xin|gmail\.com|de\s?xin|dannuo|sfrooftile|engineering-placeholder\.svg|(?:hebei|luoyang)\s+[a-z][a-z\s&.-]{0,45}\b(?:company|co\.?|ltd|limited)\b/i
try {
  for (const item of urls) {
    let res
    for (let attempt = 0; attempt < 3; attempt++) {
      try { res = await page.request.get(`${origin}/s/sinotile-sourcing/en${item.path}`, { timeout: 60000 }); if (res.status() === 200) break } catch { /* retry */ }
      await delay(1000 * (attempt + 1))
    }
    if (!res || res.status() !== 200) { results.push({ ...item, status: res?.status() || 0 }); continue }
    const html = await res.text()
    const metrics = await page.evaluate(({ html, kind }) => {
      const doc = new DOMParser().parseFromString(html, 'text/html')
      const main = doc.querySelector('main.sts')
      if (!main && !['/contact', '/faqs'].includes(new URL(doc.URL || 'http://localhost').pathname)) { /* legacy pages may not use sts */ }
      const root = main || doc.querySelector('main')
      if (!root) return { error: 'Missing page content' }
      const inspect = doc.cloneNode(true)
      inspect.querySelectorAll('script:not([type=\"application/ld+json\"]), style, .ed-language, .ed-mobile-menu__languages, .st-switch').forEach(node => node.remove())
      const text = inspect.documentElement.textContent || ''
      const attributes = [...inspect.querySelectorAll('*')].flatMap(node => ['alt','title','href','src','content'].map(key => node.getAttribute(key) || '')).join(' ')
      const schemas = [...doc.querySelectorAll('script[type=\"application/ld+json\"]')].map(node => { try { return JSON.parse(node.textContent || '{}') } catch { return {} } })
      const article = schemas.find(schema => schema['@type'] === 'Article')
      const articleValid = kind !== 'guide' || !!(article?.headline && article?.description && article?.datePublished && article?.dateModified && article?.author?.['@type'] === 'Organization' && article?.mainEntityOfPage)
      const links = [...doc.querySelectorAll('a[href]')].map(a => a.getAttribute('href'))
      const badFragments = links.filter(href => href?.startsWith('#') && href.length > 1 && !doc.getElementById(decodeURIComponent(href.slice(1))))
      const chinese = [...new Set((text + attributes).match(/[\u3400-\u9fff]/g) || [])].join('')
      const sensitiveText = text + attributes
      const opening = root.querySelector(kind === 'guide' ? '.sts-index__intro p' : '.sts-detail__hero p')?.textContent?.trim() || ''
      const scenario = kind === 'guide' ? [...root.querySelectorAll('article section')].find(section => section.querySelector('h2')?.textContent?.startsWith('Worked example:'))?.querySelector('p')?.textContent?.trim() : undefined
      const articleLinks = kind === 'guide' ? [...root.querySelectorAll('article a')].filter(a => /\/s\/sinotile-sourcing\/en\/(products|materials|solutions|specs)\//.test(a.getAttribute('href') || '')).length : undefined
      const copy = root.cloneNode(true)
      copy.querySelectorAll('dialog, script, style, nav, .sts-rfq, .sts-card, form, button').forEach(node => node.remove())
      const words = (copy.textContent.match(/[A-Za-z0-9]+(?:[’'-][A-Za-z0-9]+)*/g) || []).length
      const canonical = doc.querySelector('link[rel=canonical]')?.href
      const checks = []
      const og = doc.querySelector('meta[property="og:url"]')?.content
      if (!canonical || og !== canonical) checks.push('OG mismatch: '+og)
      if (!doc.querySelector('meta[name=robots]')?.content.includes('noindex')) checks.push('Preview is indexable')
      const urlOrigin = new URL(canonical).origin
      function inspectSchema(value) {
        if (typeof value === 'string' && /^https?:/.test(value)) {
          const host = new URL(value).origin
          if (host !== urlOrigin && host !== 'https://schema.org') checks.push('Unexpected schema origin: '+host)
        } else if (value && typeof value === 'object') {
          for (const [key, item] of Object.entries(value)) if (key !== 'sameAs') inspectSchema(item)
        }
      }
      inspectSchema(schemas)
      const rawSchemas = JSON.stringify(schemas)
      if (/localhost|127\.0\.0\.1|\/s\/sinotile-sourcing\//i.test(rawSchemas)) checks.push('Local schema URL')
      if (!schemas.some(v => v['@type'] === 'Organization' && v.name && v.url)) checks.push('Missing organization')
      if (kind === 'index' && !schemas.some(s=>['WebPage','CollectionPage','AboutPage','ContactPage','FAQPage'].includes(s['@type']))) checks.push('Missing page schema')
      if (kind !== 'index') {
        if (!schemas.some(v => v['@type'] === 'BreadcrumbList' && v.itemListElement?.at(-1)?.item === canonical)) checks.push('Incorrect breadcrumbs')
        if (!root.querySelector('.sts-quick table caption')) checks.push('No quick reference')
      }
      if (kind === 'guide' && (!Number.isFinite(Date.parse(article?.datePublished)) || !Number.isFinite(Date.parse(article?.dateModified)) || !article.author?.name)) checks.push('Missing article date or author')
      for (const form of doc.querySelectorAll('form:has([name=message])')) {
        if (!form.querySelector('[name=website][tabindex="-1"]') || [...form.querySelectorAll('[required]')].map(el=>el.name).sort().join() !== 'email,message') checks.push('Inquiry field mismatch')
      }
      if (/\b(?:ASTM C1167|EN 1304|EN 539-2)[ -]certified|certified (?:to|under) (?:ASTM C1167|EN 1304|EN 539-2)|100% unbreakable|best quality/i.test(text)) checks.push('Unsupported marketing claim')
      if (canonical?.includes('container-and-crating') && !/ISPM-15[\s\S]*fumigation/i.test(text)) checks.push('Packing reference missing')
      if (kind === 'detail' && /fish-scale|thin-grey|asa-synthetic/.test(root.querySelector('figure img')?.getAttribute('src')) && !root.querySelector('figcaption')) checks.push('Missing reference caption')
      if (doc.querySelector('a[href="#request-quote"]')) checks.push('Legacy quote jump')
      if (doc.querySelectorAll('h1').length !== 1 || !doc.title || !doc.querySelector('meta[name=description]')?.content || !canonical) checks.push('Missing or ambiguous metadata')
      if (schemas.some(schema => !schema['@type'])) checks.push('Invalid JSON-LD')
      if (article && (article.mainEntityOfPage !== canonical || article.headline !== root.querySelector('h1')?.textContent || Date.parse(article.dateModified) < Date.parse(article.datePublished))) checks.push('Article mismatch')
      if (kind === 'detail') {
        const faq = schemas.find(schema => schema['@type'] === 'FAQPage')?.mainEntity
        const rows = [...root.querySelectorAll('.sts-faqs details')]
        if (!faq || faq.length !== rows.length || rows.length < 5 || rows.some((row,i) => row.querySelector('summary').textContent !== faq[i]?.name || row.querySelector('p').textContent !== faq[i]?.acceptedAnswer?.text)) checks.push('FAQ mismatch')
        const product = schemas.filter(schema => schema['@type'] === 'Product')
        if (product.length !== Number(/\/(products|specs)\//.test(canonical)) || product.some(p => p.offers || p.aggregateRating || p.url !== canonical)) checks.push('Product mismatch')
      }
      const pics = [...doc.querySelectorAll('img')]
      if (pics.some(img => !img.hasAttribute('alt') || !img.getAttribute('src'))) checks.push('Missing image attribute')
      return { checks, pics:pics.map(img => img.getAttribute('src')), ids:[...doc.querySelectorAll('[id]')].map(el=>el.id), canonical, metaTitle:doc.title, description:doc.querySelector('meta[name=description]')?.content, words, links: articleLinks, title: root.querySelector('h1')?.textContent?.trim(), chinese, sensitiveText, articleValid, hrefs: links, opening, scenario, badFragments }
    }, { html, kind: item.kind })
    const violations = metrics.checks || []
    if (!metrics.hrefs?.some(href=>href.startsWith(WHATSAPP.split('?')[0]))) violations.push('Missing WhatsApp')
    for (const src of metrics.pics || []) if (src?.startsWith('/')) images.add(src)
    for (const key of ['metaTitle','description','canonical']) {
      const id = key + ':' + metrics[key]
      if (unique.has(id)) violations.push('Repeated ' + key + ' with ' + unique.get(id))
      unique.set(id,item.path)
    }
    if (metrics.canonical !== publicOrigin+'/en'+item.path) violations.push('Wrong canonical path')
    if (metrics.chinese) violations.push(`Chinese characters: ${metrics.chinese}`)
    const rawChinese = [...new Set((html.replaceAll('简体中文', '').replaceAll('繁體中文', '').replaceAll('中文', '').match(/[\u3400-\u9fff]/g) || []))].join('')
    if (rawChinese) violations.push(`Chinese characters in raw HTML: ${rawChinese}`)
    const found = metrics.sensitiveText?.match(sensitive)
    if (found) violations.push(`Sensitive content: ${found[0]}`)
    if (!metrics.articleValid) violations.push('Incomplete Article JSON-LD')
    if (metrics.badFragments?.length) violations.push(`Broken fragments: ${metrics.badFragments.join(', ')}`)
    if (sensitive.test(html.replace(/\bplaceholder(?=\\?["=])/gi, ''))) violations.push('Sensitive string in raw HTML')
    const cleanResponse = await page.request.get(`${origin}/s/sinotile-sourcing/en${item.path}`, { timeout: 60000, headers: { 'x-novasite-site-slug': 'sinotile-sourcing' } })
    const cleanHtml = await cleanResponse.text()
    const cleanLinks = await page.evaluate(html => {
      const doc = new DOMParser().parseFromString(html, 'text/html')
      return [...doc.querySelectorAll('a[href]')].map(a => a.getAttribute('href'))
    }, cleanHtml)
    const expectedLinks = (metrics.hrefs || []).map(href => href.replace(/^\/s\/sinotile-sourcing(?=\/)/, ''))
    if (cleanResponse.status() !== 200 || !cleanLinks.length ||
        cleanLinks.some(href => /localhost|127\.0\.0\.1|\/s\/sinotile-sourcing\//i.test(href)) ||
        JSON.stringify(cleanLinks.sort()) !== JSON.stringify(expectedLinks.sort())) {
      violations.push('Custom-domain links differ from preview targets')
    }
    for (const href of metrics.hrefs || []) {
      if (!href || /^(?:mailto:|tel:|#)/i.test(href)) continue
      try {
        const target = new URL(href, `${origin}/s/sinotile-sourcing/en${item.path}`)
        if (target.origin === new URL(origin).origin && /^https?:$/.test(target.protocol)) { if (target.pathname!=='/s/sinotile-sourcing/zh'+item.path && (!target.pathname.startsWith('/s/sinotile-sourcing/en') || !paths.has(target.pathname.slice('/s/sinotile-sourcing/en'.length)))) violations.push('Outside English catalog: '+href)
          const hash = target.hash.slice(1); target.hash = ''; allLinks.add(target.href)
          if (hash) fragments.set(target.href+'#'+hash, [target.pathname,decodeURIComponent(hash)]) }
        else if (!/^https?:$/.test(target.protocol)) violations.push(`Unsupported link: ${href}`)
      } catch { violations.push(`Invalid link: ${href}`) }
    }
    const { sensitiveText, hrefs, ...safeMetrics } = metrics
    results.push({ ...item, status: res.status(), ...safeMetrics, violations })
    console.log(`${item.kind} ${item.path} ${metrics.words ?? 'ERROR'}${metrics.links === undefined ? '' : ` links=${metrics.links}`}`)
  }
} finally { /* browser remains open for link checks */ }
const linkErrors = []
const sitemap = await page.request.get(origin + '/s/sinotile-sourcing/sitemap.xml')
let sitemapStatus = 'not public'
if (sitemap.ok()) {
  const locations = [...(await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1])
  if (![57,114].includes(locations.length) || urls.some(row=>!locations.includes(publicOrigin+'/en'+row.path))) linkErrors.push({status:'Sitemap mismatch'})
  sitemapStatus = locations.length
} else if (sitemap.status() !== 404 || process.env.SINOTILE_REQUIRE_PUBLISHED === '1') {
  linkErrors.push({status:'Sitemap unavailable: '+sitemap.status()})
}
for (const item of urls) if (!allLinks.has(new URL('/s/sinotile-sourcing/en'+item.path,origin).href)) linkErrors.push({url:item.path,status:'No incoming links'})
for (const [url,[pathname,id]] of fragments) {
  if (!results.find(row => '/s/sinotile-sourcing/en'+row.path === pathname)?.ids?.includes(id)) linkErrors.push({ url, status:'Missing anchor' })
}
for (const src of images) {
  const response = await page.request.get(new URL(src, origin).href)
  if (response.status() !== 200 || !response.headers()['content-type']?.startsWith('image/')) linkErrors.push({url:src,status:'Missing image'})
}
for (const url of allLinks) {
  try { const response = await page.request.get(url, { timeout: 30000 }); if (response.status() !== 200 || response.url() !== url) linkErrors.push({ url, status: response.status() }) }
  catch (error) { linkErrors.push({ url, status: String(error) }) }
}
const details = results.filter(r => r.kind === 'detail' && r.words !== undefined)
const guideResults = results.filter(r => r.kind === 'guide')
await browser.close()
const openingCounts = new Map()
for (const result of results.filter(r => r.kind === 'detail')) openingCounts.set(result.opening, (openingCounts.get(result.opening) || 0) + 1)
const duplicateOpenings = [...openingCounts].filter(([opening, count]) => !opening || count > 1)
const guideOpenings = results.filter(r => r.kind === 'guide').map(r => r.opening)
const guideScenarios = results.filter(r => r.kind === 'guide').map(r => r.scenario)
const guideDuplicates = guideOpenings.some(value => !value) || guideScenarios.some(value => !value) || new Set(guideOpenings).size !== 8 || new Set(guideScenarios).size !== 8
const photos = results.flatMap(r=>r.pics || []).filter(src=>src.endsWith('.webp'))
const sourceByFile = new Map(assets.map(asset=>['/sites/sinotile/'+asset.file,asset.sourcePage]))
const heroPhotos = results.filter(r=>r.kind==='detail').map(r=>r.pics?.find(src=>src.endsWith('.webp')))
const usage = list => ({ placements:list.length, distinct:new Set(list).size, repeatedPercent:Math.round(1000*(1-new Set(list).size/list.length))/10 })
if (photos.some(src=>!sourceByFile.has(src))) linkErrors.push({status:'Missing image provenance'})
const summary = { publicOrigin, sitemapStatus, photoUsage: usage(photos), sourceUsage: usage(photos.map(file=>sourceByFile.get(file))), detailHeroes:usage(heroPhotos), detailSources:usage(heroPhotos.map(file=>sourceByFile.get(file))), imagesChecked:images.size, fragmentsChecked:fragments.size, pages: results.length, linksChecked: allLinks.size, linkErrors, duplicateOpenings, guideDuplicates, details: { count: details.length, min: Math.min(...details.map(r => r.words)), max: Math.max(...details.map(r => r.words)), average: Math.round(details.reduce((sum, r) => sum + r.words, 0) / details.length * 10) / 10 }, guides: guideResults, errors: results.filter(r => r.status !== 200 || r.error || (r.kind !== 'index' && r.words < (r.kind === 'guide' ? 1100 : 700)) || r.violations?.length || (r.kind === 'guide' && (r.words > 1500 || r.links < 5 || r.links > 6))) }
await writeFile('/tmp/sinotile-content-audit.json', JSON.stringify({ summary, results }, null, 2))
console.log(JSON.stringify(summary, null, 2))
if (summary.errors.length || linkErrors.length || duplicateOpenings.length || guideDuplicates || details.length !== 40 || guideResults.length !== 8) process.exitCode = 1
