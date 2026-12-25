'use client'

import { useEffect, useState } from 'react'
import { Play, Save, Volume2 } from 'lucide-react'
import type { WorkspaceCompany } from '@/platform/workspace'
import type { VideoAudioSpec } from '@/platform/video/types'
import { getDefaultAudioSpec, TTS_VOICE_OPTIONS } from '@/platform/video/presets'
import { GEMINI_TTS_VOICES } from '@/platform/video/tts-config'
import { showWorkspaceError } from '../TransientNotice/WorkspaceFeedback'
import { fetchVideoJSON, useVideoNotice } from './status-helpers'

type TtsConfig = { audioSpec: VideoAudioSpec; connected: boolean; maskedKey: string }

export function VideoTtsConfigPanel({ company }: { company: WorkspaceCompany }) {
  const api = `/api/workspace/${encodeURIComponent(company.slug)}/video`
  const [audio, setAudio] = useState(getDefaultAudioSpec)
  const [connected, setConnected] = useState(false)
  const [maskedKey, setMaskedKey] = useState('')
  const [keyInput, setKeyInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [previewUrl, setPreviewUrl] = useState('')
  const [previewProvider, setPreviewProvider] = useState('')
  const { notice, showSuccess } = useVideoNotice()
  const gemini = audio.ttsProvider === 'gemini_flash_lite_tts'

  const apply = (result: TtsConfig) => {
    setAudio(result.audioSpec)
    setConnected(result.connected)
    setMaskedKey(result.maskedKey)
    setKeyInput('')
  }
  useEffect(() => {
    let active = true
    void fetchVideoJSON<TtsConfig>(`${api}/tts`).then((result) => {
      if (active) { apply(result); setLoading(false) }
    }).catch((error: Error) => {
      if (active) { showWorkspaceError(error.message); setLoading(false) }
    })
    return () => { active = false }
  }, [api])
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl) }, [previewUrl])

  const save = async (clearKey = false) => {
    setBusy(true)
    try {
      apply(await fetchVideoJSON<TtsConfig>(`${api}/tts`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioSpec: {
            ttsProvider: audio.ttsProvider || 'edge_tts',
            geminiTtsVoice: audio.geminiTtsVoice || 'Kore',
            ttsVoice: audio.ttsVoice, ttsRate: audio.ttsRate,
          },
          ...(clearKey ? { clearKey: true } : keyInput.trim() ? { apiKey: keyInput.trim() } : {}),
        }),
      }))
      showSuccess(clearKey ? '已移除本公司的 Gemini 配音密钥' : '已保存本公司的配音模型，新建任务时生效')
    } catch (error) { showWorkspaceError((error as Error).message) }
    finally { setBusy(false) }
  }
  const preview = async () => {
    setBusy(true)
    try {
      const response = await fetch(`${api}/audio`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'preview_tts',
          ttsProvider: audio.ttsProvider || 'edge_tts', geminiTtsVoice: audio.geminiTtsVoice,
          voice: audio.ttsVoice, rate: audio.ttsRate, eqPreset: audio.eqPreset,
          text: '每一处真实细节，都值得认真呈现。让好产品被更多人看见。' }),
      })
      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.message || '配音试听失败')
      }
      setPreviewUrl(URL.createObjectURL(await response.blob()))
      setPreviewProvider(response.headers.get('X-TTS-Provider') === 'gemini_flash_lite_tts'
        ? 'Gemini Flash-Lite TTS' : gemini ? 'Edge-TTS（Gemini 不可用，已自动兜底）' : 'Edge-TTS')
    } catch (error) { showWorkspaceError((error as Error).message) }
    finally { setBusy(false) }
  }

  return (
    <section className="vw-card" aria-label="配音模型配置">
      <div className="vw-card__header"><h2><Volume2 size={17} /> 配音模型</h2></div>
      <p>仅设置「{company.name}」。默认使用免费 Edge-TTS，选择 Gemini 后按服务商规则计费，不可用时自动使用 Edge-TTS。</p>
      {notice && <p role="status">{notice}</p>}
      <fieldset disabled={loading || busy} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="vw-field-grid-3">
          <div className="vw-field">
            <label htmlFor="tts-provider">默认配音模型</label>
            <select id="tts-provider" value={audio.ttsProvider || 'edge_tts'} onChange={(e) => {
              setAudio({ ...audio, ttsProvider: e.target.value as VideoAudioSpec['ttsProvider'] })
              setPreviewUrl('')
            }}>
              <option value="edge_tts">Edge-TTS（免费 · 默认）</option>
              <option value="gemini_flash_lite_tts">Gemini Flash-Lite TTS</option>
            </select>
          </div>
          {gemini && <div className="vw-field">
            <label htmlFor="gemini-tts-voice">Gemini 配音音色</label>
            <select id="gemini-tts-voice" value={audio.geminiTtsVoice || 'Kore'}
              onChange={(e) => setAudio({ ...audio, geminiTtsVoice: e.target.value })}>
              {GEMINI_TTS_VOICES.map((voice) => <option key={voice}>{voice}</option>)}
            </select>
          </div>}
          <div className="vw-field">
            <label htmlFor="edge-tts-voice">{gemini ? 'Edge-TTS 兜底音色' : '配音音色'}</label>
            <select id="edge-tts-voice" value={audio.ttsVoice}
              onChange={(e) => setAudio({ ...audio, ttsVoice: e.target.value })}>
              {TTS_VOICE_OPTIONS.map((voice) => <option key={voice.id} value={voice.id}>{voice.name}</option>)}
            </select>
          </div>
        </div>
        <div className="vw-field">
          <label htmlFor="gemini-tts-key">本公司 Gemini 配音 API Key</label>
          <input id="gemini-tts-key" type="password" autoComplete="new-password"
            value={keyInput} onChange={(e) => setKeyInput(e.target.value)}
            placeholder={connected ? '已配置；留空保留现有密钥' : '填写本公司的 Gemini 配音密钥'} />
          <small>{connected ? `已配置 ${maskedKey}` : '尚未配置'}。独立保存，不复用生图密钥或其他公司的密钥。</small>
        </div>
        <p style={{ fontSize: 12, color: '#687385' }}>填写新密钥后请先保存，再试听。</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="vw-btn vw-btn--primary" onClick={() => void save()}>
            <Save size={14} />{busy ? '处理中…' : '保存配音配置'}
          </button>
          <button type="button" className="vw-btn" onClick={() => void preview()}>
            <Play size={14} />试听当前配音
          </button>
          {connected && <button type="button" className="vw-btn" onClick={() => void save(true)}>移除本公司配音密钥</button>}
        </div>
      </fieldset>
      {previewUrl && <div style={{ marginTop: 12 }}>
        <p role="status">本次实际配音：{previewProvider}</p>
        <audio controls src={previewUrl} style={{ width: '100%' }} />
      </div>}
    </section>
  )
}
