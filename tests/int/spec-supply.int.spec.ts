import { it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Tenant } from '@/payload-types'
import { isSinoTile } from '@/platform/antique-tile/content'
import { getNewTemplate } from '@/platform/new-templates/registry'
import { renderSelectedTemplate } from '@/platform/new-templates/selected'
import { TemplateShell } from '@/platform/new-templates/Shell'
const { find } = vi.hoisted(() => ({ find: vi.fn() }))
vi.mock('payload', () => ({ getPayload: async () => ({ find }) }))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('@/components/RichText', () => ({ default: () => null }))
const template = getNewTemplate('spec-supply-v1')!
const site = {
  id: 52,
  slug: 'factory-b',
  branding: { companyName: 'Factory B' },
  enabledLocales: ['en'],
  selectedTemplate: template,
} as unknown as Tenant
it('keeps the SinoTile matrix exclusive to its English site under both template keys', async () => {
  expect(isSinoTile(site, 'en')).toBe(false)
  const sino = { ...site, slug: 'sinotile-sourcing' }
  expect(isSinoTile(sino, 'en')).toBe(true)
  expect(isSinoTile(sino, 'zh')).toBe(false)
  expect(
    isSinoTile({ ...sino, selectedTemplate: { key: 'executive-industrial-pro-v1' } }, 'en'),
  ).toBe(true)
  expect(await renderSelectedTemplate(sino, 'en', ['products', 'glazed-roof-tiles'])).toBeNull()
})
it('renders only tenant CMS content and keeps authenticated previews non-submitting', async () => {
  find.mockImplementation(async ({ collection }) => ({
    docs: collection === 'products' ? [{ id: 4, title: 'Pump rotor', slug: 'rotor' }] : [],
    totalPages: 1,
  }))
  for (const path of [[], ['products']]) {
    const children = await renderSelectedTemplate(site, 'en', path)
    const html = renderToStaticMarkup(
      await TemplateShell({
        children,
        site,
        template,
        locale: 'en',
        base: '/s/factory-b/en',
        preview: true,
      }),
    )
    expect(html).toContain('Factory B')
    expect(html).toContain('/s/factory-b/en/products/rotor')
    expect(html).not.toMatch(/sinotile|8613930070808/i)
    expect(html).toContain('nt-supply')
    expect(html).toContain('disabled=""')
  }
  for (const [q] of find.mock.calls)
    expect(JSON.stringify(q.where)).toContain('"tenant":{"equals":52}')
})
it('uses the configured SinoTile banner and disables submission on company previews', async () => {
  find.mockImplementation(async ({ collection }) => ({
    docs: collection === 'products' ? [{ id: 4, title: 'Pump rotor', slug: 'rotor' }] : [],
  }))
  const { renderTemplatePage } = await import('@/platform/new-templates/render')
  const { SupplyHome } = await import('@/platform/antique-tile/SupplyHome')
  const { createElement } = await import('react')
  const sino = {
    ...site,
    slug: 'sinotile-sourcing',
    fixedPages: {
      homepage: { banners: [{ title: 'Custom roof schedule', desktopImage: '/roof.webp' }] },
    },
  }
  const home = renderToStaticMarkup(createElement(SupplyHome, { site: sino, clean: true }))
  expect(home).toContain('Custom roof schedule')
  expect(home).toContain('/roof.webp')
  expect(home).not.toContain('/s/sinotile-sourcing/en/')
  const opts = {
    site,
    locale: 'en' as const,
    template,
    base: '/template-preview/factory-b/spec-supply-v1/en',
    preview: true,
  }
  const html = renderToStaticMarkup(await renderTemplatePage(opts))
  expect(html).toContain('disabled=""')
  expect(html).toContain('/template-preview/factory-b/spec-supply-v1/en/products/rotor')
})
