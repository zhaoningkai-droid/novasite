'use client'

import { useRef, useState } from 'react'
import { Check, Music, Play, Sliders, Upload, Volume2 } from 'lucide-react'
import {
  EDITING_STYLE_PRESETS,
  TTS_VOICE_OPTIONS,
} from '@/platform/video/presets'
import type { VideoAudioSpec, VideoBgmTrack, VideoStyleSpec } from '@/platform/video/types'
import { showWorkspaceError } from '../TransientNotice/WorkspaceFeedback'

/**
 * 极简智能剪辑风格选择器（剪辑节奏、混搭快切、分屏/画中画与字幕均由系统自动编排）
 */
export function VideoStyleConfigPanel({
  value,
  onChange,
  hidePresets = false,
}: {
  value: VideoStyleSpec
  onChange: (next: VideoStyleSpec) => void
  compact?: boolean
  hidePresets?: boolean
}) {
  const [showFineTune, setShowFineTune] = useState(false)

  const selectPreset = (presetId: string) => {
    const preset = EDITING_STYLE_PRESETS[presetId]
    if (!preset) return
    onChange(structuredClone(preset.spec))
  }

  const patch = (partial: Partial<VideoStyleSpec>) => {
    onChange({
      ...value,
      ...partial,
    })
  }

  const visiblePresets = Object.entries(EDITING_STYLE_PRESETS).filter(([key]) => key !== 'custom')

  return (
    <div>
      {!hidePresets && <div className="vw-preset-grid">
        {visiblePresets.map(([key, item]) => {
          const selected = value.presetId === key
          return (
            <button
              key={key}
              type="button"
              className={`vw-preset-card ${selected ? 'is-selected' : ''}`}
              onClick={() => selectPreset(key)}
            >
              <strong>
                <span>{item.name}</span>
                <span className="vw-badge vw-badge--neutral">{item.badge}</span>
              </strong>
              <p>{item.desc}</p>
            </button>
          )
        })}
      </div>}

      <div style={{ marginTop: 8, marginBottom: 6, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <span style={{ fontSize: 12, color: '#687385' }}>
          剪辑节奏、混搭快切、分屏/画中画构图与字幕特效均由系统按所选风格自动智能编排
        </span>
        <button
          type="button"
          className="vw-btn vw-btn--sm"
          onClick={() => setShowFineTune((v) => !v)}
        >
          <Sliders size={13} />
          {showFineTune ? '收起微调' : '少量偏好微调'}
        </button>
      </div>

      {showFineTune && (
        <div
          style={{
            border: '1px solid var(--vw-border)',
            borderRadius: 10,
            padding: 12,
            background: '#fbfcfe',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 18,
          }}
        >
          <div className="vw-field" style={{ marginBottom: 0, minWidth: 200 }}>
            <label>字幕位置</label>
            <select
              value={value.captionPosition}
              onChange={(e) =>
                patch({ captionPosition: e.target.value as VideoStyleSpec['captionPosition'] })
              }
            >
              <option value="lower">黄金下三分之一（推荐）</option>
              <option value="bottom_safe">底部安全贴边（少挡画面）</option>
            </select>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, paddingTop: 16 }}>
            <input
              type="checkbox"
              checked={value.showBrandBadge}
              onChange={(e) => patch({ showBrandBadge: e.target.checked })}
            />
            在正片开头左上角轻展示企业品牌标识
          </label>
        </div>
      )}
    </div>
  )
}

/**
 * 极简配音与背景音乐面板（语速、EQ、响度与人声闪避混音均自动调优）
 */
export function VideoAudioConfigPanel({
  companySlug,
  value,
  bgmTracks,
  onBgmTracksChange,
  onChange,
  sampleText,
  section = 'all',
}: {
  companySlug: string
  value: VideoAudioSpec
  bgmTracks: VideoBgmTrack[]
  onBgmTracksChange?: (tracks: VideoBgmTrack[]) => void
  onChange: (next: VideoAudioSpec) => void
  sampleText?: string
  section?: 'all' | 'music'
}) {
  const audioApi = `/api/workspace/${encodeURIComponent(companySlug)}/video/audio`
  const [genderFilter, setGenderFilter] = useState<'all' | 'male' | 'female'>('all')
  const [bgmCatFilter, setBgmCatFilter] = useState<string>('all')
  const [auditionUrl, setAuditionUrl] = useState<string>('')
  const [auditionBusy, setAuditionBusy] = useState(false)
  const [previewBgmRel, setPreviewBgmRel] = useState<string>('')

  const [uploadingBgm, setUploadingBgm] = useState(false)
  const [customBgmTitle, setCustomBgmTitle] = useState('')
  const [customBgmLicense, setCustomBgmLicense] = useState('企业自有版权/商用授权配乐')
  const bgmInputRef = useRef<HTMLInputElement>(null)

  const patch = (partial: Partial<VideoAudioSpec>) => onChange({ ...value, ...partial })

  const visibleVoices = TTS_VOICE_OPTIONS.filter(
    (v) => genderFilter === 'all' || v.gender === genderFilter,
  )

  const categories = ['all', ...Array.from(new Set(bgmTracks.map((t) => t.category)))]
  const visibleTracks = bgmTracks.filter(
    (t) => bgmCatFilter === 'all' || t.category === bgmCatFilter,
  )

  const handlePreviewVoice = async () => {
    setAuditionBusy(true)
    try {
      const selectedMeta = TTS_VOICE_OPTIONS.find((v) => v.id === value.ttsVoice)
      const textToRead = (sampleText || selectedMeta?.sampleText || '').trim()
      const res = await fetch(audioApi, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'preview_tts',
          voice: value.ttsVoice,
          ttsProvider: value.ttsProvider || 'edge_tts',
          geminiTtsVoice: value.geminiTtsVoice || 'Kore',
          rate: value.ttsRate,
          eqPreset: value.eqPreset,
          text: textToRead,
        }),
      })
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string }
        throw new Error(err.message || '配音试听生成失败')
      }
      const blob = await res.blob()
      if (auditionUrl) URL.revokeObjectURL(auditionUrl)
      const nextUrl = URL.createObjectURL(blob)
      setAuditionUrl(nextUrl)
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '配音试听失败')
    } finally {
      setAuditionBusy(false)
    }
  }

  const handleUploadCustomBgm = async (file?: File | null) => {
    if (!file) return
    setUploadingBgm(true)
    try {
      const form = new FormData()
      form.append('uploadKind', 'bgm')
      form.append('title', customBgmTitle.trim() || file.name.replace(/\.[^.]+$/, ''))
      form.append('licenseSource', customBgmLicense.trim())
      form.append('file', file)

      const res = await fetch(audioApi, { method: 'POST', body: form })
      const data = (await res.json()) as {
        track?: VideoBgmTrack
        bgmTracks?: VideoBgmTrack[]
        message?: string
      }
      if (!res.ok || !data.track) throw new Error(data.message || '上传音乐失败')
      if (data.bgmTracks && onBgmTracksChange) onBgmTracksChange(data.bgmTracks)
      patch({
        bgmEnabled: true,
        bgmTrackId: data.track.id,
        bgmRelPath: data.track.relPath,
      })
      setCustomBgmTitle('')
    } catch (err) {
      showWorkspaceError(err instanceof Error ? err.message : '上传自定义音乐失败')
    } finally {
      setUploadingBgm(false)
      if (bgmInputRef.current) bgmInputRef.current.value = ''
    }
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {/* 一、配音音色、语速、EQ 与人声音量 */}
      {section === 'all' && <div
        style={{
          border: '1px solid var(--vw-border)',
          borderRadius: 10,
          padding: 14,
          background: '#fff',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Volume2 size={17} color="#2860ed" />
            <strong style={{ fontSize: 14 }}>配音音色与人声调校</strong>
            <div className="vw-tabs" style={{ marginLeft: 8 }}>
              {(
                [
                  ['all', '全部'],
                  ['male', '男声'],
                  ['female', '女声'],
                ] as const
              ).map(([g, label]) => (
                <button
                  key={g}
                  type="button"
                  className={`vw-tab ${genderFilter === g ? 'is-active' : ''}`}
                  onClick={() => setGenderFilter(g)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="vw-btn vw-btn--sm vw-btn--primary"
              disabled={auditionBusy}
              onClick={() => void handlePreviewVoice()}
            >
              <Play size={13} />
              {auditionBusy ? '正在合成试听…' : '试听当前配音效果'}
            </button>
          </div>
        </div>

        {auditionUrl && (
          <div style={{ marginBottom: 12 }}>
            <audio controls autoPlay src={auditionUrl} style={{ width: '100%', height: 36 }} />
          </div>
        )}

        <div className="vw-preset-grid" style={{ marginBottom: 12 }}>
          {visibleVoices.map((v) => {
            const selected = value.ttsVoice === v.id
            return (
              <button
                key={v.id}
                type="button"
                className={`vw-preset-card ${selected ? 'is-selected' : ''}`}
                onClick={() => patch({ ttsVoice: v.id, voiceGender: v.gender })}
              >
                <strong>
                  <span>{v.name}</span>
                  <span className="vw-badge vw-badge--neutral">
                    {v.gender === 'male' ? '男声' : '女声'}
                  </span>
                </strong>
                <p>{v.styleTag}</p>
              </button>
            )
          })}
        </div>

        <div style={{ fontSize: 12, color: '#687385' }}>
          语速、广播级人声 EQ 与响度标准化（-14 LUFS）均由系统自动优化，无需手动调参。
        </div>
      </div>}

      {/* 二、背景音乐库、试听、版权核验与闪避淡入淡出 */}
      <div
        style={{
          border: '1px solid var(--vw-border)',
          borderRadius: 10,
          padding: 14,
          background: '#fff',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Music size={17} color="#2860ed" />
            <strong style={{ fontSize: 14 }}>背景音乐库与混音控制</strong>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={value.bgmEnabled !== false}
                onChange={(e) => {
                  const enabled = e.target.checked
                  const fallbackTrack = bgmTracks[0]
                  patch({
                    bgmEnabled: enabled,
                    ...(enabled && !value.bgmRelPath && fallbackTrack
                      ? { bgmTrackId: fallbackTrack.id, bgmRelPath: fallbackTrack.relPath }
                      : {}),
                  })
                }}
              />
              开启背景音乐（默认开启 · 自动人声闪避混音）
            </label>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={value.effectsEnabled !== false}
                onChange={(e) => patch({ effectsEnabled: e.target.checked })}
              />
              启用场景微音效（转场轻风/要点轻提示）
            </label>
          </div>

          <div className="vw-tabs">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`vw-tab ${bgmCatFilter === cat ? 'is-active' : ''}`}
                onClick={() => setBgmCatFilter(cat)}
              >
                {cat === 'all' ? '全部曲风' : cat}
              </button>
            ))}
          </div>
        </div>

        {previewBgmRel && (
          <div style={{ marginBottom: 12 }}>
            <audio
              controls
              autoPlay
              src={`${audioApi}?kind=bgm&rel=${encodeURIComponent(previewBgmRel)}`}
              style={{ width: '100%', height: 36 }}
            />
          </div>
        )}

        {value.bgmEnabled !== false && (
          <>
            <div style={{ display: 'grid', gap: 8, maxHeight: 240, overflowY: 'auto', marginBottom: 12 }}>
              {visibleTracks.map((track) => {
                const selected = value.bgmRelPath === track.relPath
                const isSafe = track.licenseStatus !== 'demo_only'
                return (
                  <div
                    key={track.id}
                    className={`vw-bgm-row ${selected ? 'is-selected' : ''}`}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 13 }}>{track.title}</strong>
                        <span className="vw-badge vw-badge--neutral">{track.category}</span>
                        <span
                          className={`vw-badge ${
                            isSafe ? 'vw-badge--success' : 'vw-badge--waiting'
                          }`}
                        >
                          {track.licenseStatus === 'verified_commercial'
                            ? '免版税可商用'
                            : track.licenseStatus === 'tenant_uploaded'
                              ? '企业自有授权'
                              : '仅限样片内测'}
                        </span>
                        <span style={{ fontSize: 11.5, color: '#687385' }}>
                          {track.durationSec}s
                        </span>
                      </div>
                      <div style={{ fontSize: 11.5, color: '#687385', marginTop: 3 }}>
                        授权来源：{track.licenseSource}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="vw-btn vw-btn--sm"
                        onClick={() => setPreviewBgmRel(track.relPath)}
                      >
                        <Play size={12} />
                        试听
                      </button>
                      <button
                        type="button"
                        className={`vw-btn vw-btn--sm ${selected ? 'vw-btn--primary' : ''}`}
                        onClick={() =>
                          patch({
                            bgmEnabled: true,
                            bgmTrackId: track.id,
                            bgmRelPath: track.relPath,
                          })
                        }
                      >
                        {selected ? (
                          <>
                            <Check size={12} /> 已选用
                          </>
                        ) : (
                          '选用'
                        )}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* 自定义音乐上传（附带授权来源记录） */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                alignItems: 'center',
                padding: '10px 12px',
                borderRadius: 8,
                background: '#f7f9fc',
                border: '1px dashed #cbd5e1',
                marginBottom: 12,
              }}
            >
              <input
                type="text"
                placeholder="自定义音乐名称（选填）"
                value={customBgmTitle}
                onChange={(e) => setCustomBgmTitle(e.target.value)}
                style={{
                  border: '1px solid #dce1eb',
                  borderRadius: 6,
                  padding: '6px 10px',
                  fontSize: 12,
                  width: 170,
                }}
              />
              <input
                type="text"
                placeholder="授权来源备注（如：购买自某音乐库授权书编号）"
                value={customBgmLicense}
                onChange={(e) => setCustomBgmLicense(e.target.value)}
                style={{
                  border: '1px solid #dce1eb',
                  borderRadius: 6,
                  padding: '6px 10px',
                  fontSize: 12,
                  flex: 1,
                  minWidth: 200,
                }}
              />
              <input
                ref={bgmInputRef}
                type="file"
                accept="audio/*"
                style={{ display: 'none' }}
                onChange={(e) => void handleUploadCustomBgm(e.target.files?.[0])}
              />
              <button
                type="button"
                className="vw-btn vw-btn--sm"
                disabled={uploadingBgm}
                onClick={() => bgmInputRef.current?.click()}
              >
                <Upload size={13} />
                {uploadingBgm ? '上传中…' : '上传企业自有音乐'}
              </button>
            </div>

            <div style={{ fontSize: 12, color: '#687385' }}>
              背景音乐音量、口播自动闪避与片头淡入/片尾淡出均由系统自动混音完成。
            </div>
          </>
        )}
      </div>
    </div>
  )
}
