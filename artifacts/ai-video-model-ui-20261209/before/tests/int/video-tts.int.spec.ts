// Scenarios come from the user's requirements: free default, company isolation,
// central model settings, and music in step 3 without voice selection in creation.
import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { readTtsKey, saveTtsKey } from '../../src/platform/video/tts-secrets'
import { voiceConfigPatch } from '../../src/platform/video/tts-config'
import { createVideoTenantStore } from '../../src/platform/video/store'
import { getDefaultAudioSpec, getDefaultStyleSpec } from '../../src/platform/video/presets'
import { VideoTtsConfigPanel } from '../../src/platform/components/VideoWorkspace/VideoTtsConfigPanel'
import { VideoProjectListClient } from '../../src/platform/components/VideoWorkspace/VideoProjectListClient'
import type { WorkspaceCompany } from '../../src/platform/workspace'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
const company = { id: 101, slug: 'company-a', name: '测试公司 A' } as WorkspaceCompany
const settings = { defaultAudioSpec: getDefaultAudioSpec(), defaultStyleSpec: getDefaultStyleSpec(),
  defaultMaxBudgetCny: 2, allowPaidImageFallback: false, savedPresets: [], catalogSummary: {},
  imageAIConfig: {}, }
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('company-scoped voice configuration', () => {
  it('keeps Edge-TTS as the free default and rejects unexpected model fields', () => {
    expect(getDefaultAudioSpec().ttsProvider).toBe('edge_tts')
    expect(voiceConfigPatch({ ttsProvider: 'gemini_flash_lite_tts', tenantId: 202,
      bgmEnabled: false, apiKey: 'not-a-real-key' })).toEqual({ ttsProvider: 'gemini_flash_lite_tts' })
    expect(() => voiceConfigPatch({ ttsProvider: 'arbitrary-model' })).toThrow()
  })
  it('isolates saving, reading and deleting keys for two companies', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'novasite-tts-'))
    try {
      await Promise.all([saveTtsKey(root, 101, 'fixture-a'), saveTtsKey(root, 202, 'fixture-b')])
      expect(await readTtsKey(root, 101)).toBe('fixture-a')
      expect(await readTtsKey(root, 202)).toBe('fixture-b')
      expect(await readTtsKey(root, 303)).toBe('')
      expect((await stat(path.join(root, '.private/tts/tenant_101.json'))).mode & 0o777).toBe(0o600)
      await saveTtsKey(root, 101, null)
      expect(await readTtsKey(root, 101)).toBe('')
      expect(await readTtsKey(root, 202)).toBe('fixture-b')
      await expect(saveTtsKey(root, -1, 'invalid')).rejects.toThrow()
    } finally { await rm(root, { recursive: true, force: true }) }
  })
  it('new tasks inherit company voice settings even when a saved creation preset supplies old voices', async () => {
    const companyAudio = { ...getDefaultAudioSpec(), ttsProvider: 'gemini_flash_lite_tts',
      geminiTtsVoice: 'Charon', ttsVoice: 'zh-CN-XiaoxiaoNeural' }
    const query = vi.fn(async (sql: string, values?: unknown[]) => {
      if (sql.includes('SELECT * FROM platform_video.tenant_settings')) return { rows: [{
        default_audio_spec: companyAudio, updated_at: new Date().toISOString(),
      }] }
      const audio = JSON.parse(String(values?.[15]))
      expect(audio.ttsProvider).toBe('gemini_flash_lite_tts')
      expect(audio.geminiTtsVoice).toBe('Charon')
      expect(audio.ttsVoice).toBe('zh-CN-XiaoxiaoNeural')
      expect(audio.bgmEnabled).toBe(false)
      return { rows: [{ id: values?.[0], tenant_id: 101, audio_spec: audio,
        created_at: new Date().toISOString(), updated_at: new Date().toISOString() }] }
    })
    const store = createVideoTenantStore({ query, connect: vi.fn() } as never, 101, 1)
    await store.createProject({ topicPrompt: '测试选题',
      audioSpec: { ...getDefaultAudioSpec(), bgmEnabled: false } })
  })
  it('shows Edge by default, saves Gemini only to the current company, never echoes keys', async () => {
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => ({
      ok: true, json: async () => ({ audioSpec: init?.method === 'PUT'
        ? { ...getDefaultAudioSpec(), ttsProvider: 'gemini_flash_lite_tts' } : getDefaultAudioSpec(),
        connected: init?.method === 'PUT', maskedKey: init?.method === 'PUT' ? '••••••test' : '' }),
    }))
    vi.stubGlobal('fetch', fetcher)
    render(createElement(VideoTtsConfigPanel, { company }))
    await waitFor(() => expect(screen.getByLabelText('默认配音模型').closest('fieldset')?.disabled).toBe(false))
    expect((screen.getByLabelText('默认配音模型') as HTMLSelectElement).value).toBe('edge_tts')
    fireEvent.change(screen.getByLabelText('默认配音模型'), { target: { value: 'gemini_flash_lite_tts' } })
    fireEvent.change(screen.getByLabelText('本公司 Gemini 配音 API Key'), { target: { value: 'fixture-key' } })
    fireEvent.click(screen.getByRole('button', { name: '保存配音配置' }))
    await screen.findByText('已保存本公司的配音模型，新建任务时生效')
    expect(fetcher.mock.calls.every(([url]) => url === '/api/workspace/company-a/video/tts')).toBe(true)
    expect((screen.getByLabelText('本公司 Gemini 配音 API Key') as HTMLInputElement).value).toBe('')
    expect(screen.queryByText('fixture-key')).toBeNull()
  })
  it('places music in step 3 and removes voice controls from task creation', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({
      projects: [], settings, bgmTracks: [], products: [], knowledgeChunkCount: 0, uploadedFootage: [],
    }) })))
    render(createElement(VideoProjectListClient, { company }))
    await waitFor(() => expect(screen.queryByText('正在加载视频工作台…')).toBeNull())
    const buttons = await screen.findAllByRole('button')
    const creator = buttons.find((button) => /新建/.test(button.textContent || ''))
    expect(creator).toBeDefined()
    await act(async () => { fireEvent.click(creator!) })
    const step3 = screen.getByRole('button', { name: /③ 剪辑风格与背景音乐/ })
    fireEvent.click(step3)
    expect(screen.getByText('背景音乐库与混音控制')).toBeDefined()
    expect(screen.queryByText('配音音色与人声调校')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '④ 确认并生成' }))
    expect(screen.getByText('当前配音：Edge-TTS（免费）。')).toBeDefined()
    expect(screen.queryByText('背景音乐库与混音控制')).toBeNull()
  })
})
