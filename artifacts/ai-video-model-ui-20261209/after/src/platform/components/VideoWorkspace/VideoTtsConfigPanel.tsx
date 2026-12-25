'use client'

import { useEffect, useState } from 'react'
import { CheckCircle2, Play, Save, ShieldAlert } from 'lucide-react'
import type { WorkspaceCompany } from '@/platform/workspace'
import type { VideoAudioSpec } from '@/platform/video/types'
import { getDefaultAudioSpec, TTS_VOICE_OPTIONS } from '@/platform/video/presets'
import { GEMINI_TTS_VOICES } from '@/platform/video/tts-config'
import { showWorkspaceError } from '../TransientNotice/WorkspaceFeedback'
import { fetchVideoJSON, useVideoNotice } from './status-helpers'

type TtsConfig = { audioSpec: VideoAudioSpec; connected: boolean; maskedKey: string }

export function VideoTtsConfigPanel({ company, showKeyConfig = false }: {
  company: WorkspaceCompany
  showKeyConfig?: boolean
}) {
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

  const save = async (clearKey = false, provider?: VideoAudioSpec['ttsProvider']) => {
    setBusy(true)
    try {
      apply(await fetchVideoJSON<TtsConfig>(`${api}/tts`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioSpec: {
            ttsProvider: provider || audio.ttsProvider || 'edge_tts',
            geminiTtsVoice: audio.geminiTtsVoice || 'Kore',
            ttsVoice: audio.ttsVoice, ttsRate: audio.ttsRate,
          },
          ...(clearKey ? { clearKey: true } : !provider && keyInput.trim() ? { apiKey: keyInput.trim() } : {}),
        }),
      }))
      showSuccess(clearKey ? '已移除本公司的 Gemini 配音密钥' : '已保存本公司的配音模型，新建任务时生效')
    } catch (error) { showWorkspaceError((error as Error).message) }
    finally { setBusy(false) }
  }
  const preview = async (provider = audio.ttsProvider || 'edge_tts') => {
    setBusy(true)
    try {
      const response = await fetch(`${api}/audio`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'preview_tts',
          ttsProvider: provider, geminiTtsVoice: audio.geminiTtsVoice,
          voice: audio.ttsVoice, rate: audio.ttsRate, eqPreset: audio.eqPreset,
          text: '每一处真实细节，都值得认真呈现。让好产品被更多人看见。' }),
      })
      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.message || '配音试听失败')
      }
      setPreviewUrl(URL.createObjectURL(await response.blob()))
      setPreviewProvider(response.headers.get('X-TTS-Provider') === 'gemini_flash_lite_tts'
        ? 'Gemini Flash-Lite TTS' : provider === 'gemini_flash_lite_tts' ? 'Edge-TTS（Gemini 不可用，已自动兜底）' : 'Edge-TTS')
    } catch (error) { showWorkspaceError((error as Error).message) }
    finally { setBusy(false) }
  }

  return (
    <section className="vw-card" aria-label="配音模型配置">
      <div className="vw-card__header"><h2>配音供应商与默认模型</h2></div>
      <p className="vw-model-description">仅设置「{company.name}」。默认使用免费 Edge-TTS，Gemini 不可用时自动使用 Edge-TTS。</p>
      {notice && <p role="status">{notice}</p>}
      <fieldset disabled={loading || busy} className="vw-model-fieldset">
        <div className="vw-preset-grid">
          {([
            { id: 'edge_tts', name: 'Edge-TTS', tier: '免费 · 默认与兜底',
              available: true, description: '免费在线配音，也作为 Gemini 不可用时的自动兜底。' },
            { id: 'gemini_flash_lite_tts', name: 'Gemini Flash-Lite TTS', tier: '本企业专属配置',
              available: connected, description: '使用本公司的 Gemini 配音密钥，按服务商规则计费。' },
          ] as const).map((provider) => {
            const isDefault = (audio.ttsProvider || 'edge_tts') === provider.id
            return (
              <article key={provider.id} aria-label={provider.name}
                className={`vw-model-provider-card ${provider.available ? 'has-key' : ''} ${isDefault ? 'is-default' : ''}`}>
                <div>
                  <div className="vw-model-provider-card__status">
                    <div className="vw-model-provider-card__badges">
                      {isDefault && <span className="vw-badge vw-badge--info">✓ 当前默认</span>}
                      <span className="vw-badge vw-badge--neutral">{provider.tier}</span>
                    </div>
                    <span className={`vw-badge ${provider.available ? 'vw-badge--success' : 'vw-badge--waiting'}`}>
                      {provider.available ? <CheckCircle2 size={12} /> : <ShieldAlert size={12} />}
                      {provider.id === 'edge_tts' ? '免密使用' : connected ? '已配置密钥' : '未配置密钥'}
                    </span>
                  </div>
                  <h3>{provider.name}</h3>
                  <div className="vw-model-provider-card__meta">
                    {provider.id === 'edge_tts' ? '无需 API Key · 免费'
                      : `${connected ? '已配置本企业密钥' : '尚未配置本企业密钥'} · 按量计费`}
                  </div>
                  <p>{provider.description}</p>
                  <div className="vw-field" style={{ marginTop: 12, marginBottom: 0 }}>
                    <label htmlFor={provider.id === 'edge_tts' ? 'edge-tts-voice' : 'gemini-tts-voice'}>
                      {provider.id === 'edge_tts' ? (gemini ? 'Edge-TTS 兜底音色' : '配音音色') : 'Gemini 配音音色'}
                    </label>
                    {provider.id === 'edge_tts' ? (
                      <select id="edge-tts-voice" value={audio.ttsVoice}
                        onChange={(e) => setAudio({ ...audio, ttsVoice: e.target.value })}>
                        {TTS_VOICE_OPTIONS.map((voice) => <option key={voice.id} value={voice.id}>{voice.name}</option>)}
                      </select>
                    ) : (
                      <select id="gemini-tts-voice" value={audio.geminiTtsVoice || 'Kore'}
                        onChange={(e) => setAudio({ ...audio, geminiTtsVoice: e.target.value })}>
                        {GEMINI_TTS_VOICES.map((voice) => <option key={voice}>{voice}</option>)}
                      </select>
                    )}
                  </div>
                </div>
                <div className="vw-model-provider-card__actions">
                  <button type="button" className="vw-btn vw-btn--sm vw-btn--primary"
                    disabled={isDefault || !provider.available}
                    title={!provider.available ? '请先点击右上角「配置 API Key」填入本公司密钥' : ''}
                    onClick={() => void save(false, provider.id)}>
                    {isDefault && <CheckCircle2 size={13} />}
                    {isDefault ? '当前默认模型' : '设为默认模型'}
                  </button>
                  <button type="button" className="vw-btn vw-btn--sm"
                    disabled={!provider.available} onClick={() => void preview(provider.id)}>
                    <Play size={13} />试听配音
                  </button>
                </div>
              </article>
            )
          })}
        </div>
        {showKeyConfig && (
          <div className="vw-model-key-config">
            <div className="vw-field">
              <label htmlFor="gemini-tts-key">本公司 Gemini 配音 API Key</label>
              <input id="gemini-tts-key" type="password" autoComplete="new-password"
                value={keyInput} onChange={(e) => setKeyInput(e.target.value)}
                placeholder={connected ? '已配置；留空保留现有密钥' : '填写本公司的 Gemini 配音密钥'} />
              <small>{connected ? `已配置 ${maskedKey}` : '尚未配置'}。独立保存，不复用生图密钥或其他公司的密钥。</small>
            </div>
            <p className="vw-model-description">填写新密钥后请先保存，再试听。</p>
            {connected && <button type="button" className="vw-btn vw-btn--sm"
              onClick={() => void save(true)}>移除本公司配音密钥</button>}
          </div>
        )}
        <div className="vw-model-config-actions">
          <button type="button" className="vw-btn vw-btn--sm" onClick={() => void save()}>
            <Save size={14} />{busy ? '处理中…' : showKeyConfig ? '保存配音配置' : '保存音色设置'}
          </button>
        </div>
      </fieldset>
      {previewUrl && <div style={{ marginTop: 12 }}>
        <p role="status">本次实际配音：{previewProvider}</p>
        <audio controls src={previewUrl} style={{ width: '100%' }} />
      </div>}
    </section>
  )
}
