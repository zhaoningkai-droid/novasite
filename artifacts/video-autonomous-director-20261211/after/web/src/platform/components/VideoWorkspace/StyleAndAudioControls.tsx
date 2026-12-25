'use client'

import { useRef, useState } from 'react'
import { Check, Music, Play, Sliders, Upload, Volume2 } from 'lucide-react'
import {
  EDITING_STYLE_PRESETS,
  EQ_PRESET_OPTIONS,
  TTS_VOICE_OPTIONS,
} from '@/platform/video/presets'
import type { VideoAudioSpec, VideoBgmTrack, VideoStyleSpec } from '@/platform/video/types'
import { showWorkspaceError } from '../TransientNotice/WorkspaceFeedback'

/**
 * 可复用视频剪辑风格选择器 + 13 项真实渲染参数微调面板
 */
export function VideoStyleConfigPanel({
  value,
  onChange,
  compact = false,
  hidePresets = false,
}: {
  value: VideoStyleSpec
  onChange: (next: VideoStyleSpec) => void
  compact?: boolean
  hidePresets?: boolean
}) {
  const [showFineTune, setShowFineTune] = useState(!compact)

  const selectPreset = (presetId: string) => {
    const preset = EDITING_STYLE_PRESETS[presetId]
    if (!preset) return
    onChange(structuredClone(preset.spec))
  }

  const patch = (partial: Partial<VideoStyleSpec>) => {
    onChange({
      ...value,
      ...partial,
      presetId: partial.presetId || 'custom',
    })
  }

  return (
    <div>
      {!hidePresets && <div className="vw-preset-grid">
        {Object.entries(EDITING_STYLE_PRESETS).map(([key, item]) => {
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

      <div style={{ marginBottom: 10 }}>
        <button
          type="button"
          className="vw-btn vw-btn--sm"
          onClick={() => setShowFineTune((v) => !v)}
        >
          <Sliders size={13} />
          {showFineTune ? '收起剪辑与字幕细节参数' : '展开微调 13 项剪辑、转场、视差与字幕参数'}
        </button>
      </div>

      {showFineTune && (
        <div
          style={{
            border: '1px solid var(--vw-border)',
            borderRadius: 10,
            padding: 14,
            background: '#fbfcfe',
          }}
        >
          <div className="vw-field-grid-3">
            <div className="vw-field">
              <label>剪辑节奏（镜头留白呼吸感）</label>
              <select
                value={value.pacing}
                onChange={(e) => patch({ pacing: e.target.value as VideoStyleSpec['pacing'] })}
              >
                <option value="slow">慢速沉稳（留白约 0.7s）</option>
                <option value="standard">标准节奏（留白约 0.4s）</option>
                <option value="fast">快速紧凑（留白约 0.2s）</option>
              </select>
            </div>

            <div className="vw-field">
              <label>单镜推荐时长：{value.preferredShotDurationSec} 秒</label>
              <input
                type="range"
                min="4.0"
                max="8.5"
                step="0.5"
                value={value.preferredShotDurationSec}
                onChange={(e) => patch({ preferredShotDurationSec: Number(e.target.value) })}
              />
            </div>

            <div className="vw-field">
              <label>转场方式与频率</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <select
                  style={{ flex: 1 }}
                  value={value.transitionType}
                  onChange={(e) => {
                    const t = e.target.value as VideoStyleSpec['transitionType']
                    patch({
                      transitionType: t,
                      transitionFrames: t === 'cut' ? 0 : value.transitionFrames || 12,
                    })
                  }}
                >
                  <option value="mixed">智能混合转场</option>
                  <option value="fade">柔和叠化 (Fade)</option>
                  <option value="slide_left">动感滑屏 (Slide)</option>
                  <option value="wipe_left">顺滑擦除 (Wipe)</option>
                  <option value="cut">干净硬切无转场 (Cut)</option>
                </select>
                <select
                  style={{ width: 92 }}
                  disabled={value.transitionType === 'cut'}
                  value={value.transitionFrames}
                  onChange={(e) => patch({ transitionFrames: Number(e.target.value) })}
                  title="转场帧数"
                >
                  <option value={0}>0帧</option>
                  <option value={9}>0.3s快</option>
                  <option value={12}>0.4s中</option>
                  <option value={18}>0.6s柔</option>
                </select>
              </div>
            </div>

            <div className="vw-field">
              <label>静态补图动态效果</label>
              <select
                value={value.imageMotionEffect}
                onChange={(e) =>
                  patch({
                    imageMotionEffect: e.target.value as VideoStyleSpec['imageMotionEffect'],
                  })
                }
              >
                <option value="depth_3d_parallax">Depth-Anything 真实 3D 视差</option>
                <option value="remotion_ken_burns">平滑镜头推拉 (Ken Burns)</option>
                <option value="none">微呼吸定格（极低位移）</option>
              </select>
            </div>

            <div className="vw-field">
              <label>3D 视差景深强度：{Math.round(value.parallaxIntensity * 100)}%</label>
              <input
                type="range"
                min="0.15"
                max="0.58"
                step="0.03"
                value={value.parallaxIntensity}
                onChange={(e) => patch({ parallaxIntensity: Number(e.target.value) })}
              />
            </div>

            <div className="vw-field">
              <label>封面排版样式（3:4 与首帧同步）</label>
              <select
                value={value.coverStyle}
                onChange={(e) =>
                  patch({ coverStyle: e.target.value as VideoStyleSpec['coverStyle'] })
                }
              >
                <option value="oriental_frame">东方雅金线框版</option>
                <option value="magazine_bold">现代杂志醒目大字版</option>
                <option value="clean_minimal">极简大留白实景版</option>
              </select>
            </div>

            <div className="vw-field">
              <label>字幕字体与字号 ({value.captionFontSize}px)</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <select
                  style={{ flex: 1 }}
                  value={value.captionFontFamily}
                  onChange={(e) =>
                    patch({
                      captionFontFamily: e.target.value as VideoStyleSpec['captionFontFamily'],
                    })
                  }
                >
                  <option value="sans">现代清晰黑体</option>
                  <option value="serif">人文雅宋衬线</option>
                  <option value="rounded">亲和圆体</option>
                </select>
                <input
                  type="number"
                  min={34}
                  max={56}
                  style={{ width: 76 }}
                  value={value.captionFontSize}
                  onChange={(e) => patch({ captionFontSize: Number(e.target.value || 44) })}
                />
              </div>
            </div>

            <div className="vw-field">
              <label>字幕位置与文字颜色</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <select
                  style={{ flex: 1 }}
                  value={value.captionPosition}
                  onChange={(e) =>
                    patch({
                      captionPosition: e.target.value as VideoStyleSpec['captionPosition'],
                    })
                  }
                >
                  <option value="lower">黄金下三分之一 (默认)</option>
                  <option value="middle_low">中下醒目视觉区</option>
                  <option value="bottom_safe">底部安全贴边（少挡画面）</option>
                </select>
                <select
                  style={{ width: 98 }}
                  value={value.captionColor}
                  onChange={(e) => patch({ captionColor: e.target.value })}
                >
                  <option value="#FFFFFF">纯白</option>
                  <option value="#F8F5EE">暖象牙白</option>
                  <option value="#FFE8A3">浅香槟金</option>
                </select>
              </div>
            </div>

            <div className="vw-field">
              <label>关键词高亮与章节角标样式</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <select
                  style={{ flex: 1 }}
                  value={value.captionHighlightStyle}
                  onChange={(e) =>
                    patch({
                      captionHighlightStyle:
                        e.target.value as VideoStyleSpec['captionHighlightStyle'],
                    })
                  }
                >
                  <option value="gold_pill">琥珀金胶囊底块</option>
                  <option value="underline_glow">金色发光下划线</option>
                  <option value="accent_text">亮金放大重点字</option>
                  <option value="none">纯色无高亮</option>
                </select>
                <select
                  style={{ width: 112 }}
                  value={value.titleStyle}
                  onChange={(e) =>
                    patch({ titleStyle: e.target.value as VideoStyleSpec['titleStyle'] })
                  }
                >
                  <option value="editorial_gold">雅金角标</option>
                  <option value="modern_clean">现代蓝白标</option>
                  <option value="minimal_pill">极简磨砂标</option>
                  <option value="hidden">隐藏角标</option>
                </select>
              </div>
            </div>
          </div>

          <div className="vw-switch-grid" style={{ marginTop: 6 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={value.enableSvgCallouts}
                onChange={(e) => patch({ enableSvgCallouts: e.target.checked })}
              />
              启用 SVG 指示线要点拆解动效
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={value.enableCompareCard}
                onChange={(e) => patch({ enableCompareCard: e.target.checked })}
              />
              启用动态前后对比拉幕卡
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={value.enableEndChecklist}
                onChange={(e) => patch({ enableEndChecklist: e.target.checked })}
              />
              启用片尾口诀总结清单卡
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={value.showBrandBadge}
                onChange={(e) => patch({ showBrandBadge: e.target.checked })}
              />
              在正片第 1 镜左上角轻展示企业品牌标识
            </label>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * 可复用配音与背景音乐管理面板（支持男女音色试听、语速、EQ、音乐库试听、授权核验与自定义上传）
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

        <div className="vw-field-grid-3">
          <div className="vw-field" style={{ marginBottom: 0 }}>
            <label>配音语速调节</label>
            <select value={value.ttsRate} onChange={(e) => patch({ ttsRate: e.target.value })}>
              <option value="-10%">舒缓沉稳 (-10%)</option>
              <option value="+0%">标准自然语速 (0%)</option>
              <option value="+10%">干货黄金语速 (+10% 推荐)</option>
              <option value="+18%">紧凑高信息量 (+18%)</option>
              <option value="+25%">快节奏营销 (+25%)</option>
            </select>
          </div>

          <div className="vw-field" style={{ marginBottom: 0 }}>
            <label>广播级人声均衡器 (EQ)</label>
            <select value={value.eqPreset} onChange={(e) => patch({ eqPreset: e.target.value })}>
              {EQ_PRESET_OPTIONS.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.label}
                </option>
              ))}
            </select>
          </div>

          <div className="vw-field" style={{ marginBottom: 0 }}>
            <label>人声音量增益：{Math.round((value.voiceVolume ?? 1.0) * 100)}%</label>
            <input
              type="range"
              min="0.6"
              max="1.4"
              step="0.05"
              value={value.voiceVolume ?? 1.0}
              onChange={(e) => patch({ voiceVolume: Number(e.target.value) })}
            />
          </div>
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
                onChange={(e) => patch({ bgmEnabled: e.target.checked })}
              />
              开启背景音乐（取消勾选则纯人声无配乐）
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

            <div className="vw-field-grid-3">
              <div className="vw-field" style={{ marginBottom: 0 }}>
                <label>背景音乐基础音量：{Math.round(value.bgmBaseVolume * 100)}%</label>
                <input
                  type="range"
                  min="0.05"
                  max="0.50"
                  step="0.02"
                  value={value.bgmBaseVolume}
                  onChange={(e) => patch({ bgmBaseVolume: Number(e.target.value) })}
                />
              </div>

              <div className="vw-field" style={{ marginBottom: 0 }}>
                <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>
                    <input
                      type="checkbox"
                      checked={value.bgmAutoDucking !== false}
                      onChange={(e) => patch({ bgmAutoDucking: e.target.checked })}
                      style={{ marginRight: 5 }}
                    />
                    口播自动闪避音量：{Math.round(value.bgmDuckedVolume * 100)}%
                  </span>
                </label>
                <input
                  type="range"
                  min="0.03"
                  max="0.25"
                  step="0.01"
                  disabled={value.bgmAutoDucking === false}
                  value={value.bgmDuckedVolume}
                  onChange={(e) => patch({ bgmDuckedVolume: Number(e.target.value) })}
                />
              </div>

              <div className="vw-field" style={{ marginBottom: 0 }}>
                <label>
                  片头淡入 {value.bgmFadeInSec ?? 0.5}s / 片尾淡出 {value.bgmFadeOutSec ?? 1.0}s
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type="number"
                    min={0}
                    max={4}
                    step={0.2}
                    value={value.bgmFadeInSec ?? 0.5}
                    onChange={(e) => patch({ bgmFadeInSec: Number(e.target.value) })}
                    title="片头淡入秒数"
                    style={{ width: '50%' }}
                  />
                  <input
                    type="number"
                    min={0.2}
                    max={5}
                    step={0.2}
                    value={value.bgmFadeOutSec ?? 1.0}
                    onChange={(e) => patch({ bgmFadeOutSec: Number(e.target.value) })}
                    title="片尾淡出秒数"
                    style={{ width: '50%' }}
                  />
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
