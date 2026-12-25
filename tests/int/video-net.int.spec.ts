import { expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

vi.mock('../../src/platform/workspace-settings-api', () => ({
  settingsEditorRoles: ['editor'],
  workspaceSettingsScope: async (slug: string) =>
    slug === 'demo'
      ? { company: { slug, id: 99991 } }
      : { error: new Response(null, { status: 403 }) },
}))
import { handleVideoMaterialCollect } from '../../src/platform/video/api'
const collect = (body: object, slug = 'demo') =>
  handleVideoMaterialCollect(
    new Request('http://localhost/collect', {
      method: 'POST',
      body: JSON.stringify({ platform: 'commons_video', ...body }),
    }),
    slug,
  )
it('rejects unscoped and non-numeric public video imports before any download', async () => {
  expect((await collect({ keyword: 'demo' }, 'other')).status).toBe(403)
  expect((await collect({ action: 'import', id: 'bad' })).status).toBe(400)
})
it.runIf(process.env.NOVASITE_LIVE_MEDIA === '1')(
  'searches and imports an actual Commons video in isolated storage',
  async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'net-clips-'))
    vi.stubEnv('NOVASITE_VIDEO_STORAGE_ROOT', dir)
    try {
      const data = await (await collect({ keyword: '中式屋顶翻新' })).json()
      expect(data.items?.length).toBeGreaterThan(0)
      const clip = data.items[0]
      expect(clip.media).toBeUndefined()
      const res = await (await collect({ action: 'import', id: clip.id })).json()
      expect(res.ok, res.message).toBe(true)
      expect(res.uploadedFootage[0].name).toBe('net_commons_video_' + clip.id + '.mp4')
      expect(res.uploadedFootage[0].sizeMb).toBeGreaterThan(0)
    } finally {
      vi.unstubAllEnvs()
      await rm(dir, { recursive: true, force: true })
    }
  },
  180000,
)
