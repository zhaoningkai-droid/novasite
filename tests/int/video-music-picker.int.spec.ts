// User screenshot: plain optional selection, no enable toggle/player/metadata/upload fields.
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VideoMusicPicker } from '../../src/platform/components/VideoWorkspace/VideoMusicPicker'
import { getDefaultAudioSpec } from '../../src/platform/video/presets'
import type { VideoBgmTrack } from '../../src/platform/video/types'

const tracks: VideoBgmTrack[] = [
  { id: 'a', title: '轻快节拍', category: '轻快', relPath: 'bgm/a.mp3', durationSec: 90,
    licenseStatus: 'verified_commercial', licenseSource: 'stored license record' },
  { id: 'b', title: '舒缓旋律', category: '舒缓', relPath: 'bgm/b.mp3', durationSec: 120,
    licenseStatus: 'tenant_uploaded', licenseSource: 'stored tenant license' },
]
const empty = { ...getDefaultAudioSpec(), bgmEnabled: false, bgmTrackId: '', bgmRelPath: '' }
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('optional music picker', () => {
  it('lists music when nothing is selected without showing screenshot clutter', () => {
    const { container } = render(createElement(VideoMusicPicker,
      { companySlug: 'company-a', value: empty, tracks, onChange: vi.fn() }))
    expect(screen.getByText('轻快节拍')).toBeDefined()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByText(/授权来源|免版税|混音控制/)).toBeNull()
    expect(container.querySelector('input')).toBeNull()
    expect(container.querySelector('audio[controls]')).toBeNull()
    expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(2)
  })
  it('selects a track and clears both path and enabled flag when clicked again', () => {
    const onChange = vi.fn()
    const props = { companySlug: 'company-a', value: empty, tracks, onChange }
    const { rerender } = render(createElement(VideoMusicPicker, props))
    fireEvent.click(screen.getByRole('button', { name: '选用 轻快节拍' }))
    const selected = onChange.mock.calls[0][0]
    expect(selected).toMatchObject({ bgmEnabled: true, bgmTrackId: 'a', bgmRelPath: 'bgm/a.mp3' })
    rerender(createElement(VideoMusicPicker, { ...props, value: selected }))
    fireEvent.click(screen.getByRole('button', { name: '取消选用 轻快节拍' }))
    expect(onChange.mock.calls[1][0]).toMatchObject({ bgmEnabled: false, bgmTrackId: '', bgmRelPath: '' })
  })
  it('filters music and previews through a company-scoped hidden player without selecting it', () => {
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    const onChange = vi.fn()
    const { container } = render(createElement(VideoMusicPicker,
      { companySlug: 'company-a', value: empty, tracks, onChange }))
    fireEvent.click(screen.getByRole('button', { name: '舒缓', exact: true }))
    expect(screen.queryByText('轻快节拍')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '试听 舒缓旋律' }))
    const audio = container.querySelector('audio')!
    expect(audio.hidden).toBe(true)
    expect(audio.controls).toBe(false)
    expect(audio.getAttribute('src')).toContain('/company-a/video/audio?kind=bgm&rel=bgm%2Fb.mp3')
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '停止试听 舒缓旋律' }))
    expect(container.querySelector('audio')).toBeNull()
    expect(pause).toHaveBeenCalledOnce()
  })
})
