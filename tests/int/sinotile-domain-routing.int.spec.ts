// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { proxy } from '../../src/proxy'
import { matrixPages } from '../../src/platform/antique-tile/content'
import { guides } from '../../src/platform/antique-tile/guides'
import { siteHref } from '../../src/platform/site-url'

beforeEach(() => {
  // This suite covers pre-existing static bindings; commercial routing has separate tests.
  vi.stubEnv('NOVASITE_COMMERCIAL_V1', 'false')
  vi.stubEnv('PLATFORM_DOMAINS_ENABLED', 'true')
  vi.stubEnv('PLATFORM_ROOT_DOMAIN', 'example.org')
  vi.stubEnv('PLATFORM_ADMIN_HOST', 'admin.example.org')
  vi.stubEnv('PLATFORM_CUSTOM_DOMAINS', JSON.stringify({
    'sinotile-sourcing': { primary: 'tiles.example.net' },
    'other-company': { primary: 'other.example.net' },
  }))
  vi.stubEnv('MEDIA_ACCESS_CONTROL_ENABLED', 'false')
})
afterEach(() => vi.unstubAllEnvs())

function request(host: string, path: string) {
  return new NextRequest(`https://${host}${path}`, { headers: { host } })
}

describe('SinoTile custom domain routes', () => {
  it('rewrites each English matrix and guide path for the bound tenant', () => {
    const paths = [
      '/en', '/en/products', '/en/materials', '/en/solutions', '/en/specs', '/en/guides', '/en/about', '/en/contact', '/en/faqs',
      ...matrixPages.map(p => `/en/${p.dimension}/${p.slug}`),
      ...guides.map(g => `/en/guides/${g.slug}`),
    ]
    expect(new Set(paths).size).toBe(57)
    for (const path of paths) {
      const response = proxy(request('tiles.example.net', path))
      expect(response.headers.get('x-middleware-rewrite')).toBe(`https://tiles.example.net/s/sinotile-sourcing${path}`)
      expect(response.headers.get('x-middleware-request-x-novasite-site-slug')).toBe('sinotile-sourcing')
    }
  })
  it('keeps matrix and guide routes unavailable for another tenant', () => {
    expect(proxy(request('other.example.net', '/en/guides/example')).status).toBe(404)
    expect(proxy(request('other.example.net', '/en/specs/example')).status).toBe(404)
  })
  it('builds clean custom-domain links while retaining preview links', () => {
    expect(siteHref('sinotile-sourcing', 'en', '/guides/example', true)).toBe('/en/guides/example')
    expect(siteHref('sinotile-sourcing', 'en', '/guides/example')).toBe('/s/sinotile-sourcing/en/guides/example')
  })
})
