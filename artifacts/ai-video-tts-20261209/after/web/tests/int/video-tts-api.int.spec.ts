// User-required tenant isolation at the authenticated API boundary; fake companies and keys only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { getDefaultAudioSpec } from '../../src/platform/video/presets'

const fixtures = vi.hoisted(() => ({ audio: new Map<number, Record<string, unknown>>(), denied: false }))
vi.mock('../../src/platform/workspace-settings-api', () => ({
  settingsEditorRoles: ['editor'],
  workspaceSettingsScope: vi.fn(async (slug: string) => fixtures.denied
    ? { error: new Response(null, { status: 403 }) }
    : { company: { id: slug === 'a' ? 101 : 202 }, user: { id: 1 }, payload: { db: { pool: {} } } }),
}))
vi.mock('../../src/platform/video/store', () => ({
  createVideoTenantStore: (_pool: unknown, id: number) => ({
    getSettings: async () => ({ defaultAudioSpec: fixtures.audio.get(id) }),
    saveSettings: async ({ defaultAudioSpec }: { defaultAudioSpec: Record<string, unknown> }) => {
      fixtures.audio.set(id, { ...fixtures.audio.get(id), ...defaultAudioSpec })
    },
  }),
}))
import { handleVideoTtsConfig } from '../../src/platform/video/tts-api'
import { readTtsKey } from '../../src/platform/video/tts-secrets'

let root: string
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'novasite-tts-api-'))
  vi.stubEnv('VIDEO_ENGINE_ROOT', root)
  fixtures.denied = false
  fixtures.audio = new Map([[101, getDefaultAudioSpec() as unknown as Record<string, unknown>],
    [202, getDefaultAudioSpec() as unknown as Record<string, unknown>]])
})
afterEach(async () => { vi.unstubAllEnvs(); await rm(root, { recursive: true, force: true }) })
const request = (body?: unknown) => new Request('http://localhost/tts', body === undefined ? {} : {
  method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
})

describe('TTS configuration API authorization', () => {
  it('ignores supplied tenant IDs and isolates model, key, key deletion and music', async () => {
    const response = await handleVideoTtsConfig(request({ tenantId: 202, apiKey: 'company-a-fixture',
      audioSpec: { ttsProvider: 'gemini_flash_lite_tts', bgmEnabled: false } }), 'a')
    expect(response.status).toBe(200)
    expect(await readTtsKey(root, 101)).toBe('company-a-fixture')
    expect(await readTtsKey(root, 202)).toBe('')
    expect(fixtures.audio.get(101)?.bgmEnabled).toBe(true)
    const other = await (await handleVideoTtsConfig(request(), 'b')).json()
    expect(other.connected).toBe(false)
    expect(other.audioSpec.ttsProvider).toBe('edge_tts')
    expect(JSON.stringify(await response.json())).not.toContain('company-a-fixture')
    await handleVideoTtsConfig(request({ clearKey: true }), 'b')
    expect(await readTtsKey(root, 101)).toBe('company-a-fixture')
  })
  it('preserves existing keys on blank input and rejects invalid configuration before writing', async () => {
    await handleVideoTtsConfig(request({ apiKey: 'fixture-key' }), 'a')
    await handleVideoTtsConfig(request({ apiKey: '' }), 'a')
    expect(await readTtsKey(root, 101)).toBe('fixture-key')
    expect((await handleVideoTtsConfig(request({ apiKey: 'bad', audioSpec: { ttsProvider: 'invalid' } }), 'a')).status).toBe(400)
    expect(await readTtsKey(root, 101)).toBe('fixture-key')
  })
  it('denies unauthorized access without writing any key', async () => {
    fixtures.denied = true
    expect((await handleVideoTtsConfig(request({ apiKey: 'fixture' }), 'a')).status).toBe(403)
    expect(await readTtsKey(root, 101)).toBe('')
  })
})
