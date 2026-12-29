/** Local synthetic-only replacement for the DeepSeek HTTP endpoint. */
if (process.env.STAGE05_MOCK_AI !== 'true') throw new Error('Synthetic AI mock requires STAGE05_MOCK_AI=true')

const originalFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (url !== 'https://api.deepseek.com/chat/completions') return originalFetch(input, init)
  const request = JSON.parse(String(init?.body || '{}'))
  const prompt = String(request.messages?.find((message) => message.role === 'user')?.content || '')
  try {
    const translation = JSON.parse(prompt)
    if (translation.fields && typeof translation.fields === 'object') {
      const tag = ({ Spanish: 'ES', German: 'DE', French: 'FR', Russian: 'RU', 'Simplified Chinese': 'ZH' })[translation.targetLanguage] || 'TR'
      const translations = Object.fromEntries(Object.entries(translation.fields).map(([key, value]) => [key, `${tag} translation ${String(value)}`]))
      return Response.json({
        choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ translations }) } }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      })
    }
  } catch { /* The site analysis prompt is intentionally not a translation payload. */ }
  const scenario = prompt.match(/SCENARIO=([A-Z])/i)?.[1]?.toUpperCase() || 'A'
  const count = Math.max(1, Math.min(60, Number(prompt.match(/PRODUCT_COUNT=(\d+)/)?.[1] || 10)))
  const acceptanceOrder = prompt.match(/ACCEPTANCE_ORDER=([AB])/i)?.[1]?.toUpperCase()
  const acceptanceSlug = prompt.match(/SITE_SLUG=([a-z0-9-]+)/i)?.[1]
  const companyName = acceptanceOrder ? `Acceptance Synthetic Order ${acceptanceOrder}` : `Stage05 Synthetic ${scenario}`
  const products = Array.from({ length: count }, (_, index) => ({
    title: acceptanceOrder ? `SKU-${String(index + 1).padStart(4, '0')}` : index === 0 ? 'HX-M12 Bolt' : `Synthetic Fastener ${String(index + 1).padStart(3, '0')}`,
    model: acceptanceOrder ? `SKU-${String(index + 1).padStart(4, '0')}` : index === 0 ? 'HX-M12' : `NX-${String(index + 1).padStart(4, '0')}`,
    category: index < Math.ceil(count / 2) ? 'Bolts' : 'Nuts',
    summary: `Synthetic test product ${index + 1}`,
    detailHtml: `<h3>Product overview</h3><p>Synthetic QA fixture ${index + 1}. Confirm all specifications with the customer.</p>`,
    keywords: `synthetic product ${index + 1}`,
    tags: ['synthetic test'],
    featured: index < 3,
    specs: [{ group: 'Test data', label: 'Model', value: acceptanceOrder ? `SKU-${String(index + 1).padStart(4, '0')}` : index === 0 ? 'HX-M12' : `NX-${String(index + 1).padStart(4, '0')}` }, ...(acceptanceOrder ? [{ group: 'Test data', label: 'Thread / Grade / Length', value: 'M12 × 1.75 / Grade 8.8 / 40 mm' }] : [])],
  }))
  const draft = {
    companyName,
    englishName: `${companyName} Industrial Co.`,
    suggestedSlug: acceptanceSlug || `stage05-synthetic-${scenario.toLowerCase()}`,
    industry: '工业制造',
    tagline: 'Synthetic preview content for isolated testing.',
    primaryColor: '#0B3B60',
    accentColor: '#F97316',
    contact: { email: `qa-${scenario.toLowerCase()}@example.test`, phone: '+1 202 555 0147', whatsapp: '', address: 'Synthetic test address' },
    homepage: {
      banners: [{ title: `${companyName} product preview`, description: 'Synthetic test site', imageUrl: '' }],
      advantagesTitle: '', advantages: [], companyIntroTitle: 'Company overview', companyIntro: 'Synthetic test company. No real business claims.',
      strengthTitle: '', strengthItems: [], casesTitle: '', categoriesTitle: 'Product categories', productsTitle: 'Products', newsTitle: '', faqTitle: '',
      inquiryTitle: 'Contact us', inquiryDescription: 'Synthetic test form.',
    },
    about: { title: 'About this synthetic test', intro: 'Synthetic test company profile.', certificates: '' },
    seo: { titleSuffix: companyName, defaultDescription: 'Synthetic QA fixture.' },
    categories: [{ name: 'Bolts', description: '' }, { name: 'Nuts', description: '' }],
    products,
    cases: [],
    faqs: [],
  }
  const response = { draft, recommendedTemplates: [{ key: 'stage05-synthetic-template', name: 'Stage05 Synthetic B2B', reason: 'Synthetic QA fixture', score: 100 }] }
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(response) } }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}
