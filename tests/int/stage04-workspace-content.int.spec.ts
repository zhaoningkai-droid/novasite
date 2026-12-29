import { describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'
import type { User } from '@/payload-types'
import { workspaceContentLanguages } from '@/platform/workspace-content-languages'
import { inquiryFormCopy } from '@/platform/inquiry/form-copy'

describe('stage 04 content language display', () => {
  it('reads alternate titles within the same tenant without fallback', async () => {
    const find = vi.fn().mockResolvedValue({ docs: [{ id: 4, title: 'Grey brick' }] })
    const result = await workspaceContentLanguages({ find } as unknown as Payload, { id: 2 } as User,
      'news', 17, [4], 'zh', ['zh', 'en'])
    expect(find).toHaveBeenCalledWith(expect.objectContaining({
      collection: 'news', locale: 'en', fallbackLocale: false, overrideAccess: false,
      where: { and: [{ tenant: { equals: 17 } }, { id: { in: [4] } }] },
    }))
    expect(result.get(4)).toEqual({ title: 'Grey brick', locale: 'en', translated: true })
  })
  it('does not query when there are no records', async () => {
    const find = vi.fn()
    const result = await workspaceContentLanguages({ find } as unknown as Payload, {} as User,
      'products', 17, [], 'en', ['en'])
    expect(result.size).toBe(0)
    expect(find).not.toHaveBeenCalled()
  })
  it('uses English labels for English inquiry forms', () => {
    const copy = inquiryFormCopy('en')
    expect(Object.values(copy).join(' ')).not.toMatch(/\p{Script=Han}/u)
    expect(copy.submit).toBe('Send inquiry')
  })
})
