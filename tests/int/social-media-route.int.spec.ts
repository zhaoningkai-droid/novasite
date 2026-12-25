import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({query:vi.fn(),find:vi.fn(),resolve:vi.fn(),open:vi.fn()}))
vi.mock('payload',() => ({getPayload:async () => ({db:{pool:{query:mocks.query}},find:mocks.find})}))
vi.mock('@payload-config',() => ({default:{}}))
vi.mock('@/platform/social/meta-vault',() => ({openMetaContext:mocks.open}))
vi.mock('@/platform/social/media-file',async importOriginal => ({
  ...await importOriginal<typeof import('../../src/platform/social/media-file')>(),resolveSocialVideo:mocks.resolve,
}))
import { GET, HEAD } from '../../src/app/api/social/media/[token]/route'

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks() })
it('分段响应只返回校验版本，并拒绝变更文件和错误归属',async () => {
  const dir = await mkdtemp(path.join(tmpdir(),'social-route-test-'))
  try {
    vi.stubEnv('SOCIAL_META_PUBLIC_MEDIA_ENABLED','true')
    const file = path.join(dir,'video.mp4'), content = 'approved video'
    await writeFile(file,content)
    const hash = createHash('sha256').update(content).digest('hex')
    mocks.open.mockReturnValue({purpose:'social-video',tenant:1,target:'a'.repeat(36),asset:'b'.repeat(36),expires:Date.now()+60000})
    mocks.query.mockResolvedValue({rows:[{media_id:1,file_sha256:hash,file_bytes:14}]})
    mocks.find.mockResolvedValue({docs:[{filename:'video.mp4',mimeType:'video/mp4'}]})
    mocks.resolve.mockResolvedValue({file,bytes:14})
    const ctx = {params:Promise.resolve({token:'fixture'})}
    const request = new Request('https://example.test/',{headers:{range:'bytes=2-5'}})
    const response = await GET(request,ctx)
    expect(response.status).toBe(206)
    expect(response.headers.get('Content-Range')).toBe('bytes 2-5/14')
    expect(await response.text()).toBe('prov')
    expect((await HEAD(request,ctx)).status).toBe(206)
    await writeFile(file,'changed video!')
    expect((await GET(request,ctx)).status).toBe(404)
    mocks.query.mockResolvedValue({rows:[]})
    expect((await GET(request,ctx)).status).toBe(404)
  } finally { await rm(dir,{recursive:true,force:true}) }
})
