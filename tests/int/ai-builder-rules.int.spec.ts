import { afterEach, describe, expect, it, vi } from 'vitest'
import { matchUploadedImages, resolvePublicLocales, sanitizeSessionImages } from '@/platform/ai-builder/rules'
import { analyzeRawMaterials } from '@/platform/ai-builder/analyze'
import { extractDocumentText } from '@/platform/ai-builder/extract'
import type { UploadedImageAsset } from '@/platform/ai-builder/schema'

const image = (id: number, filename: string): UploadedImageAsset => ({
  id,
  filename,
  url: '/api/media/file/' + encodeURIComponent(filename),
})

describe('AI builder language and image safety', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('blocks a raw source over the analysis limit before it can silently drop trailing products', async () => {
    await expect(analyzeRawMaterials({ rawText: 'x'.repeat(45_001), uploadedImages: [], templates: [] }))
      .rejects.toThrow(/45000 字符上限/)
  })

  it('reports when extracted text exceeds the document limit', async () => {
    const extracted = await extractDocumentText('large-catalog.txt', Buffer.from('x'.repeat(60_001)))
    expect(extracted.text.length).toBe(60_000)
    expect(extracted.warnings[0]).toMatch(/已截取前段内容/)
  })

  it('rejects a model response cut off at its output token limit', async () => {
    vi.stubEnv('DEEPSEEK_API_KEY', 'synthetic-test-key')
    vi.stubGlobal('fetch', async () => Response.json({
      choices: [{ finish_reason: 'length', message: { content: '{"draft":' } }],
    }))
    await expect(analyzeRawMaterials({ rawText: 'synthetic complete source', uploadedImages: [], templates: [] }))
      .rejects.toThrow(/输出达到单次长度上限/)
  })

  it('keeps selected public locales exact and permits internal Chinese source with English-only output', () => {
    expect(resolvePublicLocales(['en'], 'en')).toEqual(['en'])
    expect(resolvePublicLocales(['zh', 'en'], 'en')).toEqual(['zh', 'en'])
    expect(resolvePublicLocales(['en', 'es', 'de', 'fr', 'ru'], 'en')).toEqual(['en', 'es', 'de', 'fr', 'ru'])
    expect(() => resolvePublicLocales(['en'], 'zh')).toThrow(/默认语言/)
    expect(() => resolvePublicLocales([], 'en')).toThrow(/至少选择/)
  })

  it('matches an exact and unique filename and leaves similar names for human review', () => {
    expect(matchUploadedImages('Bolt M12', [image(1, 'bolt-m12.jpg')])).toEqual([image(1, 'bolt-m12.jpg')])
    expect(matchUploadedImages('Bolt M12', [image(1, 'bolt-m12.jpg'), image(2, 'bolt-m12-front.png')])).toEqual([])
    expect(matchUploadedImages('Bolt M12', [image(1, 'bolt-m12-front.png'), image(2, 'bolt-m12-back.png')])).toEqual([])
  })

  it('rejects media ids or URLs that were not uploaded in this task', () => {
    const owned = [image(1, 'bolt-m12.jpg')]
    expect(sanitizeSessionImages(owned, owned)).toEqual(owned)
    expect(() => sanitizeSessionImages([image(2, 'other-company.jpg')], owned)).toThrow(/当前建站任务/)
    expect(() => sanitizeSessionImages([{ ...owned[0], url: '/sites/another-tenant/image.png' }], owned)).toThrow(/当前建站任务/)
  })
})
