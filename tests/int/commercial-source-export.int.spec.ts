import { describe, expect, it } from 'vitest'
import { buildCustomerStaticSiteBundle, buildZipBuffer } from '@/platform/commercial/source-export'

describe('commercial customer source export', () => {
  it('generates a complete standalone site bundle and valid zip archive', () => {
    const files = buildCustomerStaticSiteBundle({
      slug: 'acme-fasteners',
      companyName: 'Acme Fasteners Co.',
      tagline: 'Export-grade stainless fasteners',
      primaryColor: '#1e3a8a',
      accentColor: '#f59e0b',
      defaultLocale: 'en',
      enabledLocales: ['en', 'es'],
      contact: { email: 'sales@acme.example', phone: '+86-571-0000' },
      categories: [{ id: 1, name: 'Hex Bolts', slug: 'hex-bolts' }],
      products: [
        {
          id: 10,
          title: 'DIN 933 Stainless Hex Bolt',
          model: 'M12',
          categoryName: 'Hex Bolts',
          summary: 'A4-80 marine grade bolt',
          description: 'Corrosion-resistant fastener for outdoor structures.',
        },
      ],
      cases: [{ id: 2, title: 'Port Bridge Project', summary: 'Supplied 50 tons' }],
      news: [],
      faqs: [{ id: 3, question: 'MOQ?', answer: '500 pcs per size.' }],
    })

    expect(files.map((f) => f.name)).toEqual(['index.html', 'styles.css', 'app.js', 'site-data.json', 'README.md'])
    const html = files[0].content
    expect(html).toContain('Acme Fasteners Co.')
    expect(html).toContain('DIN 933 Stainless Hex Bolt')
    expect(html).not.toContain('PAYLOAD_SECRET')

    const zip = buildZipBuffer(files)
    expect(zip.subarray(0, 4).toString('hex')).toBe('504b0304')
    expect(zip.toString('utf8')).toContain('site-data.json')
  })
})
