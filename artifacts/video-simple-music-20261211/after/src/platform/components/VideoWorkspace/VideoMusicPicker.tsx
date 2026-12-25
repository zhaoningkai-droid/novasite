'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Play, Square } from 'lucide-react'
import type { VideoAudioSpec, VideoBgmTrack } from '@/platform/video/types'

export function VideoMusicPicker({ companySlug, value, tracks, onChange }: {
  companySlug: string
  value: VideoAudioSpec
  tracks: VideoBgmTrack[]
  onChange: (value: VideoAudioSpec) => void
}) {
  const [category, setCategory] = useState('all')
  const [preview, setPreview] = useState('')
  const playerRef = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    const player = playerRef.current
    return () => { player?.pause() }
  }, [preview])
  const categories = ['all', ...new Set(tracks.map((track) => track.category))]
  const visible = tracks.filter((track) => category === 'all' || track.category === category)

  return (
    <section aria-label="选择背景音乐" className="vw-card" style={{ padding: 14 }}>
      <div className="vw-tabs" style={{ marginBottom: 12 }}>
        {categories.map((item) => (
          <button type="button" key={item}
            className={`vw-tab ${category === item ? 'is-active' : ''}`}
            onClick={() => setCategory(item)}>
            {item === 'all' ? '全部曲风' : item}
          </button>
        ))}
      </div>
      {preview && (
        <audio ref={playerRef} key={preview} hidden autoPlay
          src={`/api/workspace/${encodeURIComponent(companySlug)}/video/audio?kind=bgm&rel=${encodeURIComponent(preview)}`}
          onEnded={() => setPreview('')} onError={() => setPreview('')} />
      )}
      <div style={{ display: 'grid', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
        {visible.map((track) => {
          const selected = value.bgmEnabled === true && value.bgmRelPath === track.relPath
          const playing = preview === track.relPath
          return (
            <div key={track.id} className={`vw-bgm-row ${selected ? 'is-selected' : ''}`}>
              <strong style={{ fontSize: 13, minWidth: 0, flex: 1 }}>{track.title}</strong>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                <button type="button" className="vw-btn vw-btn--sm"
                  aria-label={`${playing ? '停止试听' : '试听'} ${track.title}`}
                  onClick={() => setPreview(playing ? '' : track.relPath)}>
                  {playing ? <Square size={12} /> : <Play size={12} />}
                  {playing ? '停止' : '试听'}
                </button>
                <button type="button" aria-label={`${selected ? '取消选用' : '选用'} ${track.title}`}
                  aria-pressed={selected}
                  className={`vw-btn vw-btn--sm ${selected ? 'vw-btn--primary' : ''}`}
                  onClick={() => onChange({ ...value,
                    bgmEnabled: !selected,
                    bgmTrackId: selected ? '' : track.id,
                    bgmRelPath: selected ? '' : track.relPath,
                  })}>
                  {selected ? <><Check size={12} />已选用</> : '选用'}
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
