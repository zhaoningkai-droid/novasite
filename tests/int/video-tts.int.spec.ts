// Scenarios come from the user's requirements: free default, company isolation,
// central model settings, and music in step 3 without voice selection in creation.
import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { readTtsKey, saveTtsKey } from '../../src/platform/video/tts-secrets'
import { voiceConfigPatch } from '../../src/platform/video/tts-config'
import { createVideoTenantStore } from '../../src/platform/video/store'
import { getDefaultAudioSpec, getDefaultStyleSpec } from '../../src/platform/video/presets'
import { VideoTtsConfigPanel } from '../../src/platform/components/VideoWorkspace/VideoTtsConfigPanel'
import { VideoImageAIClient } from '../../src/platform/components/VideoWorkspace/VideoImageAIClient'
import { VideoProjectListClient } from '../../src/platform/components/VideoWorkspace/VideoProjectListClient'
import type { WorkspaceCompany } from '../../src/platform/workspace'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
const company = { id: 101, slug: 'company-a', name: '测试公司 A' } as WorkspaceCompany
const settings = { defaultAudioSpec: getDefaultAudioSpec(), defaultStyleSpec: getDefaultStyleSpec(),
  defaultMaxBudgetCny: 2, allowPaidImageFallback: false, savedPresets: [], catalogSummary: {},
  imageAIConfig: {}, }
beforeEach(() => {
  const musicPreferences = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => musicPreferences.get(key) ?? null,
    setItem: (key: string, value: string) => { musicPreferences.set(key, value) },
    clear: () => musicPreferences.clear(),
  })
})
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
      if (sql.includes('SELECT slug FROM public.tenants')) return { rows: [{ slug: 'test-company' }] }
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
    let storedAudio = getDefaultAudioSpec()
    let connected = false
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        const body = JSON.parse(String(init.body))
        storedAudio = { ...storedAudio, ...body.audioSpec }
        if (body.apiKey) connected = true
      }
      return { ok: true, json: async () => ({ audioSpec: storedAudio,
        connected, maskedKey: connected ? '••••••test' : '' }) }
    })
    vi.stubGlobal('fetch', fetcher)
    render(createElement(VideoTtsConfigPanel, { company, showKeyConfig: true }))
    await waitFor(() => expect(screen.getByLabelText('本公司 Gemini 配音 API Key').closest('fieldset')?.disabled).toBe(false))
    expect(within(screen.getByRole('article', { name: 'Edge-TTS' })).getByRole('button', { name: '当前默认模型' })).toBeDefined()
    fireEvent.change(screen.getByLabelText('本公司 Gemini 配音 API Key'), { target: { value: 'fixture-key' } })
    fireEvent.click(screen.getByRole('button', { name: '保存配音配置' }))
    await screen.findByText('已保存本公司的配音模型，新建任务时生效')
    fireEvent.click(within(screen.getByRole('article', { name: 'Gemini Flash-Lite TTS' })).getByRole('button', { name: '设为默认模型' }))
    await waitFor(() => expect(storedAudio.ttsProvider).toBe('gemini_flash_lite_tts'))
    expect(fetcher.mock.calls.every(([url]) => url === '/api/workspace/company-a/video/tts')).toBe(true)
    expect((screen.getByLabelText('本公司 Gemini 配音 API Key') as HTMLInputElement).value).toBe('')
    expect(screen.queryByText('fixture-key')).toBeNull()
  })
  it('hides all API key configuration by default and toggles speech and image configuration together', async () => {
    const fetcher = vi.fn(async (url: string, _init?: RequestInit) => ({ ok: true, json: async () => url.endsWith('/tts')
      ? { audioSpec: getDefaultAudioSpec(), connected: false, maskedKey: '' }
      : { imageAIConfig: { defaultProvider: 'hf_flux_free', freeFirstStrategy: true,
        allowPaidFallback: false, maxImageBudgetCny: 1 }, providers: [], recentRecords: [] } }))
    vi.stubGlobal('fetch', fetcher)
    render(createElement(VideoImageAIClient, { company }))
    await screen.findByRole('article', { name: 'Edge-TTS' })
    expect(screen.queryByLabelText('本公司 Gemini 配音 API Key')).toBeNull()
    expect(screen.queryByText('API Key 与生图参数配置')).toBeNull()
    const toggle = screen.getByRole('button', { name: '配置 API Key' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    expect(screen.getByLabelText('本公司 Gemini 配音 API Key')).toBeDefined()
    expect(screen.getByText('API Key 与生图参数配置')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: '收起 API Key 配置' }))
    expect(screen.queryByLabelText('本公司 Gemini 配音 API Key')).toBeNull()
    expect(screen.queryByText('API Key 与生图参数配置')).toBeNull()
    expect(fetcher.mock.calls.every(([, init]) => !init?.method || init.method === 'GET')).toBe(true)
  })
  it('places music next to editable copy with no next step or storyboard preview', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({
      projects: [], settings, bgmTracks: [], products: [], knowledgeChunkCount: 0, uploadedFootage: [],
    }) })))
    render(createElement(VideoProjectListClient, { company }))
    fireEvent.click(await screen.findByRole('button', { name: '新建视频任务' }))
    fireEvent.click(screen.getByRole('button', { name: '② 文案与音乐' }))
    expect(screen.getByRole('region', { name: '选择背景音乐' })).toBeDefined()
    expect(screen.queryByText('背景音乐库与混音控制')).toBeNull()
    expect(screen.queryByRole('checkbox', { name: /开启背景音乐/ })).toBeNull()
    expect(screen.getByRole('button', { name: '生成视频' }).hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByLabelText('口播文案（可直接修改，编导会按画面需要拆镜）'), { target: { value: '这是修改后的文案。' } })
    expect(screen.getByRole('button', { name: '生成视频' }).hasAttribute('disabled')).toBe(false)
    expect(screen.queryByText('配音音色与人声调校')).toBeNull()
    expect(screen.queryByRole('button', { name: /下一步/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /分镜预览/ })).toBeNull()
    expect(screen.queryByText(/独立文案主笔/)).toBeNull()
    expect(screen.queryByText(/当前共/)).toBeNull()
  })
  it('remembers the last music choice per company, including choosing no music', async () => {
    const tracks = [{ id: 'a', title: '轻快节拍', category: '轻快', relPath: 'bgm/a.mp3',
      durationSec: 90, licenseStatus: 'verified_commercial', licenseSource: 'fixture' }]
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({
      projects: [], settings, bgmTracks: tracks, products: [], knowledgeChunkCount: 0, uploadedFootage: [],
    }) })))
    render(createElement(VideoProjectListClient, { company }))
    fireEvent.click((await screen.findAllByRole('button', { name: '新建视频任务' }))[0])
    fireEvent.click(screen.getByRole('button', { name: '② 文案与音乐' }))
    fireEvent.click(screen.getByRole('button', { name: '选用 轻快节拍' }))
    expect(JSON.parse(localStorage.getItem('novasite:video:last-music:101')!).bgmTrackId).toBe('a')
    fireEvent.click(screen.getByRole('button', { name: '收起创建工作台' }))
    fireEvent.click(screen.getAllByRole('button', { name: '新建视频任务' })[0])
    fireEvent.click(screen.getByRole('button', { name: '② 文案与音乐' }))
    expect(screen.getByRole('button', { name: '取消选用 轻快节拍' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: '取消选用 轻快节拍' }))
    fireEvent.click(screen.getByRole('button', { name: '收起创建工作台' }))
    fireEvent.click(screen.getAllByRole('button', { name: '新建视频任务' })[0])
    fireEvent.click(screen.getByRole('button', { name: '② 文案与音乐' }))
    expect(screen.queryByRole('button', { name: '取消选用 轻快节拍' })).toBeNull()
    expect(JSON.parse(localStorage.getItem('novasite:video:last-music:101')!).bgmEnabled).toBe(false)
    cleanup()
    localStorage.setItem('novasite:video:last-music:101', JSON.stringify({ bgmEnabled: true, bgmTrackId: 'a', bgmRelPath: 'bgm/a.mp3' }))
    render(createElement(VideoProjectListClient, { company: { ...company, id: 202, slug: 'company-b' } }))
    fireEvent.click((await screen.findAllByRole('button', { name: '新建视频任务' }))[0])
    fireEvent.click(screen.getByRole('button', { name: '② 文案与音乐' }))
    expect(screen.queryByRole('button', { name: '取消选用 轻快节拍' })).toBeNull()
  })
  it('keeps edited titles and narration when switching candidates and refreshing the batch', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, json: async () =>
      url.endsWith('/copy-draft') ? { variants: ['甲', '乙'].map((id) => ({
        id, shortTitle: id, paragraphs: [id], fullText: id, angleLabel: id,
      })) } : { projects: [], settings, bgmTracks: [], products: [], knowledgeChunkCount: 0, uploadedFootage: [] },
    })))
    render(createElement(VideoProjectListClient, { company }))
    fireEvent.click((await screen.findAllByRole('button', { name: '新建视频任务' }))[0])
    fireEvent.change(screen.getByLabelText(/视频选题/), { target: { value: '产品' } })
    fireEvent.click(screen.getByRole('button', { name: /按此方向生成/ }))
    await screen.findByText('《甲》')
    const title = screen.getByLabelText(/视频短标题/) as HTMLInputElement
    const editor = screen.getByLabelText(/口播文案/) as HTMLTextAreaElement
    fireEvent.change(title, { target: { value: '改好的标题' } })
    fireEvent.change(editor, { target: { value: '手改内容' } })
    fireEvent.click(screen.getByText('《乙》'))
    expect(editor.value).toBe('乙')
    fireEvent.click(screen.getByText('《改好的标题》'))
    expect(editor.value).toBe('手改内容')
    fireEvent.click(screen.getByRole('button', { name: '换一批文案' }))
    fireEvent.click(await screen.findByText('《改好的标题》'))
    expect(editor.value).toBe('手改内容')
    expect(title.value).toBe('改好的标题')
  })
  it('submits edited copy and selected music for direct production only when Generate is clicked', async () => {
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => ({ ok: true, json: async () => {
      if (url.endsWith('/copy-draft')) return { variants: [{ id: 'draft-a', shortTitle: '原始标题',
        paragraphs: ['原始第一句。', '原始第二句。', '原始第三句。'], fullText: '原始第一句。\n原始第二句。\n原始第三句。' }] }
      if (init?.method === 'POST') return { item: { id: 'fixture-project' } }
      return { projects: [], settings, bgmTracks: [], products: [], knowledgeChunkCount: 0, uploadedFootage: [] }
    } }))
    vi.stubGlobal('fetch', fetcher)
    render(createElement(VideoProjectListClient, { company }))
    fireEvent.click(await screen.findByRole('button', { name: '新建视频任务' }))
    fireEvent.change(screen.getByLabelText('视频选题 / 核心表达（必填）'), { target: { value: '影壁选材' } })
    expect(screen.queryByRole('button', { name: /直接全自动成片/ })).toBeNull()
    expect(screen.queryByText(/目标时长（/)).toBeNull()
    expect(screen.queryByText('文案口语调性')).toBeNull()
    expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(1)
    expect(screen.queryByText('存为常用模板')).toBeNull()
    expect(screen.queryByText('剪辑风格')).toBeNull()
    expect(screen.getByRole('button', { name: '信息流文案' })).toBeDefined()
    expect(screen.getByRole('button', { name: '行业科普' })).toBeDefined()
    expect(screen.queryByRole('button', { name: /采购避坑/ })).toBeNull()
    expect(screen.queryByText(/拆解材料结构/)).toBeNull()
    expect(screen.getByLabelText('视频选题 / 核心表达（必填）').getAttribute('placeholder')).toBeNull()
    expect(screen.queryByText('前 3 秒开头钩子策略')).toBeNull()
    expect(screen.queryByLabelText('目标受众人群')).toBeNull()
    expect(screen.queryByText(/实拍素材池（可用镜头/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '产品介绍' }))
    fireEvent.click(screen.getByRole('button', { name: /按此方向生成 Gemini 4 Hydrogen/ }))
    const editor = await screen.findByLabelText('口播文案（可直接修改，编导会按画面需要拆镜）')
    const copyCall = fetcher.mock.calls.find(([url]) => url.endsWith('/copy-draft'))!
    expect(JSON.parse(String(copyCall[1]?.body)).styleSpec.presetId).toBe('premium_product')
    await waitFor(() => expect((editor as HTMLTextAreaElement).value).toContain('原始第一句'))
    fireEvent.change(editor, { target: { value: '这是我修改后的第一句。\n这是我修改后的第二句。\n这是我修改后的第三句。' } })
    fireEvent.change(screen.getByLabelText('视频短标题（可修改）'), { target: { value: '我修改的标题' } })
    expect(fetcher.mock.calls.filter(([url, init]) => url.endsWith('/projects') && init?.method === 'POST')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: '生成视频' }))
    await waitFor(() => expect(fetcher.mock.calls.filter(([url, init]) => url.endsWith('/projects') && init?.method === 'POST')).toHaveLength(1))
    const create = fetcher.mock.calls.find(([url, init]) => url.endsWith('/projects') && init?.method === 'POST')!
    const payload = JSON.parse(String(create[1]?.body))
    expect(payload.initialAction).toBe('run')
    expect(payload.requireStoryboardReview).toBe(false)
    expect(payload.requireFinalReview).toBe(true)
    expect(payload.audioSpec.bgmEnabled).toBe(false)
    expect(payload.audioSpec.bgmRelPath).toBe('')
    expect(payload.creativeBrief.approvedCopy.shortTitle).toBe('我修改的标题')
    expect(payload.creativeBrief.approvedCopy.paragraphs[0]).toBe('这是我修改后的第一句。')
  })

})
