// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/(sites)/s/[site]/sitemap.xml/route'
import { matrixPages } from '@/platform/antique-tile/content'
import { guides } from '@/platform/antique-tile/guides'

const fixture = vi.hoisted(() => ({
  selectedTemplate: { key: 'executive-industrial-pro-v1' },
  slug: 'sinotile-sourcing', status: 'published', seo: { indexingEnabled: true },
  defaultLocale: 'en', enabledLocales: ['en'],
}))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: async () => ({ find: async () => ({ docs: [] }) }) }))
vi.mock('@/platform/site', () => ({
  getSite: async (slug: string) => ({ ...fixture, slug }),
  isSiteLocale: (value: string) => value === 'en',
  getBaseURL: () => 'https://tiles.example.net',
}))
const load = (site = fixture.slug) => GET(new Request('https://tiles.example.net/sitemap.xml'), { params: Promise.resolve({ site }) })

describe('SinoTile sitemap with empty CMS collections', () => {
  it('lists the complete English catalog once on the bound origin', async () => {
    const xml = await (await load()).text()
    const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1])
    expect(locs).toHaveLength(57)
    expect(new Set(locs).size).toBe(57)
    for (const path of [...matrixPages.map(p => p.dimension + '/' + p.slug), ...guides.map(g => 'guides/' + g.slug)]) {
      expect(locs).toContain('https://tiles.example.net/en/' + path)
    }
  })
  it('keeps the generic sitemap for another company', async () => {
    const xml = await (await load('other-company')).text()
    expect(xml).toContain('/en/news')
    expect(xml).not.toContain('/en/guides')
  })
  it('keeps unpublished and non-indexable sites out of search', async () => {
    try {
      fixture.status = 'building'
      expect((await load()).status).toBe(404)
      fixture.status = 'published'
      fixture.seo.indexingEnabled = false
      expect((await load()).status).toBe(404)
    } finally {
      fixture.status = 'published'
      fixture.seo.indexingEnabled = true
    }
  })
})
