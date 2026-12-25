import { describe, expect, it } from 'vitest'
import { sanitizeRichHTML } from '@/platform/sanitizeRichHTML'

describe('sanitizeRichHTML security', () => {
  it('preserves safe formatting, links and tenant media images', () => {
    const html =
      '<h2>Title</h2><p style="color:#2563eb;text-align:center">Hello <strong>world</strong></p>' +
      '<a href="https://example.com/spec" target="_blank">Spec</a>' +
      '<img src="/api/media/file/product-01.webp" alt="Product">'
    const output = sanitizeRichHTML(html)
    expect(output).toContain('<h2>Title</h2>')
    expect(output).toContain('style="color:#2563eb;text-align:center"')
    expect(output).toContain('<a href="https://example.com/spec" target="_blank" rel="noopener noreferrer">Spec</a>')
    expect(output).toContain('<img src="/api/media/file/product-01.webp" alt="Product">')
  })

  it('strips script, svg, iframe, event handlers and nested comment bypasses', () => {
    const payloads = [
      '<script>alert(1)</script><p>ok</p>',
      '<scr<!--x-->ipt>alert(1)</scr<!--x-->ipt><p>ok</p>',
      '<svg onload="alert(1)"><circle /></svg><p>ok</p>',
      '<iframe src="https://evil.com"></iframe><p>ok</p>',
      '<p onclick="alert(1)" onmouseover=alert(2)>ok</p>',
      '<img src="/api/media/file/a.jpg" onerror="alert(1)"><p>ok</p>',
    ]
    for (const payload of payloads) {
      const result = sanitizeRichHTML(payload)
      expect(result.toLowerCase()).not.toContain('alert')
      expect(result.toLowerCase()).not.toContain('onload')
      expect(result.toLowerCase()).not.toContain('onerror')
      expect(result.toLowerCase()).not.toContain('onclick')
      expect(result.toLowerCase()).not.toContain('<script')
      expect(result.toLowerCase()).not.toContain('<svg')
      expect(result.toLowerCase()).not.toContain('<iframe')
      expect(result).toContain('ok')
    }
  })

  it('blocks javascript:, data:, vbscript: and slash-separated attribute bypasses in links', () => {
    const badLinks = [
      '<a href="javascript:alert(1)">click</a>',
      '<a/href="javascript:alert(1)">click</a>',
      '<a href="&#x6a;avascript:alert(1)">click</a>',
      '<a href="java\tscript:alert(1)">click</a>',
      '<a href="data:text/html,<script>alert(1)</script>">click</a>',
      '<a href="//evil.com/phish">click</a>',
    ]
    for (const link of badLinks) {
      const result = sanitizeRichHTML(link)
      expect(result).not.toContain('href=')
      expect(result).not.toContain('evil.com')
      expect(result).toContain('<a>click</a>')
    }
  })

  it('blocks external image sources outside /api/media/file/', () => {
    expect(sanitizeRichHTML('<img src="https://evil.com/track.png" alt="x">')).toBe('')
    expect(sanitizeRichHTML('<img src="javascript:alert(1)">')).toBe('')
  })
})
