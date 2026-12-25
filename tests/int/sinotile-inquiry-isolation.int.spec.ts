import type { PayloadRequest } from 'payload'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { submitInquiryEndpoint } from '@/endpoints/submitInquiry'

afterEach(() => vi.unstubAllEnvs())

describe('SinoTile two-field RFQ stays within its tenant', () => {
  async function submit(slug: string, website = '') {
    vi.stubEnv('PLATFORM_DOMAINS_ENABLED', 'false')
    vi.stubEnv('NOVASITE_COMMERCIAL_V1', 'false')
    vi.stubEnv('INQUIRY_PERSISTENCE_ENABLED', 'false')
    const create = vi.fn().mockResolvedValue({ id: 1 })
    const find = vi.fn().mockResolvedValue({ docs: [{ id: 37, slug, fixedPages: { homepage: {} } }] })
    const req = {
      headers: new Headers(),
      json: async () => ({ site: slug, website, email: 'buyer@example.com', message: 'Please quote roof tiles to my drawing.' }),
      payload: { find, create },
    } as unknown as PayloadRequest
    return { response: await submitInquiryEndpoint.handler?.(req), create }
  }

  it('drops a filled honeypot without persisting the lead', async () => {
    const { response, create } = await submit('sinotile-sourcing', 'spam')
    expect(response?.status).toBe(200)
    expect(create).not.toHaveBeenCalled()
  })

  it('accepts email and requirements for the SinoTile site', async () => {
    const { response, create } = await submit('sinotile-sourcing')
    expect(response?.status).toBe(201)
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      collection: 'leads',
      data: expect.objectContaining({ tenant: 37, name: 'Not provided', email: 'buyer@example.com' }),
    }))
  })

  it('keeps existing required fields on another customer site', async () => {
    const { response, create } = await submit('another-company')
    expect(response?.status).toBe(400)
    expect(create).not.toHaveBeenCalled()
  })
})
