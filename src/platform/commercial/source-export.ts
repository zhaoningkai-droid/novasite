const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

/** Zero-dependency uncompressed (STORE) ZIP builder compatible with macOS/Windows/Linux/Python. */
export function buildZipBuffer(files: Array<{ name: string; content: string | Buffer }>): Buffer {
  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8')
    const dataBuf = Buffer.isBuffer(file.content) ? file.content : Buffer.from(file.content, 'utf8')
    const sum = crc32(dataBuf)

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6) // UTF-8 filename flag
    local.writeUInt16LE(0, 8) // STORE
    local.writeUInt16LE(0, 10)
    local.writeUInt16LE(0, 12)
    local.writeUInt32LE(sum, 14)
    local.writeUInt32LE(dataBuf.length, 18)
    local.writeUInt32LE(dataBuf.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)

    localParts.push(local, nameBuf, dataBuf)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(0, 10)
    central.writeUInt16LE(0, 12)
    central.writeUInt16LE(0, 14)
    central.writeUInt32LE(sum, 16)
    central.writeUInt32LE(dataBuf.length, 20)
    central.writeUInt32LE(dataBuf.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE(0, 38)
    central.writeUInt32LE(offset, 42)

    centralParts.push(central, nameBuf)
    offset += local.length + nameBuf.length + dataBuf.length
  }

  const centralBuf = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(files.length, 8)
  eocd.writeUInt16LE(files.length, 10)
  eocd.writeUInt32LE(centralBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...localParts, centralBuf, eocd])
}

export interface CustomerExportBundle {
  slug: string
  companyName: string
  tagline: string
  primaryColor: string
  accentColor: string
  defaultLocale: string
  enabledLocales: string[]
  contact: {
    email?: string
    phone?: string
    whatsapp?: string
    address?: string
  }
  categories: Array<{ id: number; name: string; slug: string }>
  products: Array<{
    id: number
    title: string
    model?: string
    categoryName: string
    summary: string
    description: string
    image?: string
  }>
  cases: Array<{ id: number; title: string; summary: string }>
  news: Array<{ id: number; title: string; summary: string }>
  faqs: Array<{ id: number; question: string; answer: string }>
}

export function buildCustomerStaticSiteBundle(bundle: CustomerExportBundle): Array<{ name: string; content: string }> {
  const safeJson = JSON.stringify(bundle, null, 2)
  const primary = /^#[0-9a-f]{3,8}$/i.test(bundle.primaryColor) ? bundle.primaryColor : '#1d4ed8'
  const accent = /^#[0-9a-f]{3,8}$/i.test(bundle.accentColor) ? bundle.accentColor : '#f97316'

  const indexHtml = `<!DOCTYPE html>
<html lang="${bundle.defaultLocale || 'zh'}" dir="${bundle.defaultLocale === 'ar' ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeXml(bundle.companyName)}</title>
  <link rel="stylesheet" href="./styles.css" />
</head>
<body style="--primary:${primary};--accent:${accent}">
  <header class="ns-header">
    <div class="ns-wrap ns-header-row">
      <strong class="ns-brand">${escapeXml(bundle.companyName)}</strong>
      <nav class="ns-nav">
        <a href="#products">Products</a>
        <a href="#cases">Cases</a>
        <a href="#faqs">FAQ</a>
        <a href="#contact">Contact</a>
      </nav>
    </div>
  </header>
  <section class="ns-hero">
    <div class="ns-wrap">
      <h1>${escapeXml(bundle.companyName)}</h1>
      <p>${escapeXml(bundle.tagline || 'Professional Industrial & Export Solutions')}</p>
      <a class="ns-btn" href="#contact">Get a Quote</a>
    </div>
  </section>
  <main class="ns-wrap">
    <section id="products" class="ns-section">
      <h2>Products</h2>
      <div id="category-tabs" class="ns-tabs"></div>
      <div id="product-grid" class="ns-grid"></div>
    </section>
    <section id="cases" class="ns-section">
      <h2>Cases &amp; News</h2>
      <div id="cases-grid" class="ns-grid"></div>
    </section>
    <section id="faqs" class="ns-section">
      <h2>FAQ</h2>
      <div id="faq-list" class="ns-faq"></div>
    </section>
    <section id="contact" class="ns-section ns-contact">
      <h2>Contact Us</h2>
      <p>${escapeXml(bundle.contact.address || '')}</p>
      <p>Email: ${escapeXml(bundle.contact.email || '—')} | Phone: ${escapeXml(bundle.contact.phone || '—')}</p>
    </section>
  </main>
  <footer class="ns-footer">&copy; ${new Date().getFullYear()} ${escapeXml(bundle.companyName)}</footer>
  <script id="site-data" type="application/json">${safeJson.replace(/</g, '\\u003c')}</script>
  <script src="./app.js"></script>
</body>
</html>
`

  const stylesCss = `*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;color:#1e293b;background:#f8fafc;line-height:1.6}
.ns-wrap{max-width:1180px;margin:0 auto;padding:0 20px}
.ns-header{background:#fff;border-bottom:1px solid #e2e8f0;position:sticky;top:0;z-index:10}
.ns-header-row{height:64px;display:flex;align-items:center;justify-content:space-between;gap:16px}
.ns-brand{font-size:18px;color:var(--primary)}
.ns-nav{display:flex;gap:18px;font-size:14px}.ns-nav a{color:#475569;text-decoration:none}.ns-nav a:hover{color:var(--primary)}
.ns-hero{background:linear-gradient(135deg,var(--primary),#0f172a);color:#fff;padding:64px 0}
.ns-hero h1{margin:0 0 10px;font-size:clamp(26px,4vw,42px)}.ns-hero p{margin:0 0 22px;opacity:.9;max-width:640px}
.ns-btn{display:inline-block;background:var(--accent);color:#fff;padding:10px 22px;border-radius:8px;text-decoration:none;font-weight:600}
.ns-section{padding:44px 0;border-bottom:1px solid #e2e8f0}
.ns-tabs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:18px}
.ns-tabs button{border:1px solid #cbd5e1;background:#fff;padding:6px 14px;border-radius:999px;cursor:pointer}
.ns-tabs button.active{background:var(--primary);color:#fff;border-color:var(--primary)}
.ns-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:18px}
.ns-card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:18px}
.ns-card h3{margin:0 0 8px;font-size:16px}.ns-card small{color:#64748b;display:block;margin-bottom:6px}
.ns-faq details{background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:12px 16px;margin-bottom:10px}
.ns-faq summary{font-weight:600;cursor:pointer}
.ns-footer{text-align:center;padding:24px;font-size:13px;color:#64748b}
`

  const appJs = `(function(){
  var raw = document.getElementById('site-data');
  if (!raw) return;
  var data = JSON.parse(raw.textContent || '{}');
  var activeCat = 'ALL';
  var tabs = document.getElementById('category-tabs');
  var grid = document.getElementById('product-grid');
  function esc(s){ return String(s||'').replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]}); }
  function renderProducts(){
    var list = (data.products || []).filter(function(p){ return activeCat === 'ALL' || p.categoryName === activeCat; });
    grid.innerHTML = list.length ? list.map(function(p){
      return '<article class="ns-card"><small>' + esc(p.categoryName) + (p.model ? ' · ' + esc(p.model) : '') + '</small><h3>' + esc(p.title) + '</h3><p>' + esc(p.summary || p.description) + '</p></article>';
    }).join('') : '<p>No products yet.</p>';
  }
  if (tabs) {
    var cats = ['ALL'].concat((data.categories || []).map(function(c){ return c.name; }));
    tabs.innerHTML = cats.map(function(c){
      return '<button type="button" class="' + (c === activeCat ? 'active' : '') + '" data-cat="' + esc(c) + '">' + (c === 'ALL' ? 'All' : esc(c)) + '</button>';
    }).join('');
    tabs.addEventListener('click', function(e){
      var btn = e.target.closest('button[data-cat]');
      if (!btn) return;
      activeCat = btn.getAttribute('data-cat');
      Array.prototype.forEach.call(tabs.querySelectorAll('button'), function(b){ b.classList.toggle('active', b === btn); });
      renderProducts();
    });
  }
  renderProducts();
  var casesEl = document.getElementById('cases-grid');
  if (casesEl) {
    var items = (data.cases || []).concat(data.news || []);
    casesEl.innerHTML = items.map(function(i){ return '<article class="ns-card"><h3>' + esc(i.title) + '</h3><p>' + esc(i.summary) + '</p></article>'; }).join('');
  }
  var faqEl = document.getElementById('faq-list');
  if (faqEl) {
    faqEl.innerHTML = (data.faqs || []).map(function(f){ return '<details><summary>' + esc(f.question) + '</summary><p>' + esc(f.answer) + '</p></details>'; }).join('');
  }
})();
`

  const readmeMd = `# ${bundle.companyName} — Standalone Export Package

Generated by NovaSite Commercial Platform.

## Files Included
- \`index.html\`: Standalone responsive website entry
- \`styles.css\`: Theme stylesheet
- \`app.js\`: Client-side filtering and rendering logic
- \`site-data.json\`: Structured backup of company branding, categories, products, cases, news and FAQs

## Quick Deployment
Upload this folder directly to Cloudflare Pages, Vercel, Netlify, GitHub Pages, or any static Nginx/Apache web server.
`

  return [
    { name: 'index.html', content: indexHtml },
    { name: 'styles.css', content: stylesCss },
    { name: 'app.js', content: appJs },
    { name: 'site-data.json', content: safeJson },
    { name: 'README.md', content: readmeMd },
  ]
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (ch) =>
    ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '&' ? '&amp;' : ch === '"' ? '&quot;' : '&#39;',
  )
}
