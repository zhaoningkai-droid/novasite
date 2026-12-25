'use client'
import { useEffect, useState, useRef } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'

type Slide = {
  src: string
  mobile?: string
  title?: string
  description?: string
  href?: string | null
}
export function RoofGallery({ slides, chinese = false }: { slides: Slide[]; chinese?: boolean }) {
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [hover, setHover] = useState(false)
  const start = useRef<number | null>(null)
  const size = slides.length
  const current = index % size
  const slide = slides[current]
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setPlaying(!media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])
  useEffect(() => {
    if (size < 2 || !playing || hover) return
    const id = setInterval(() => {
      if (!document.hidden && !document.querySelector('dialog[open]'))
        setIndex((i) => (i + 1) % size)
    }, 6000)
    return () => clearInterval(id)
  }, [size, playing, hover])
  function move(delta: number) {
    setPlaying(false)
    setIndex((i) => (i + delta + size) % size)
  }
  return (
    <>
      <div className="sh-scenes" aria-hidden="true">
        {slides.map((s, i) => (
          <picture key={s.src + i} data-active={current === i}>
            {s.mobile && <source media="(max-width:720px)" srcSet={s.mobile} />}
            <img
              alt=""
              width="1600"
              height="1000"
              src={s.src}
              fetchPriority={i === 0 ? 'high' : 'low'}
              loading={i < 2 ? 'eager' : 'lazy'}
            />
          </picture>
        ))}
      </div>
      {(size > 1 || slide.href) && (
        <div
          className="sh-gallery"
          role="group"
          aria-label={chinese ? '首页轮播' : 'Banner gallery'}
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          onTouchStart={(e) => {
            start.current = e.touches[0].clientX
          }}
          onTouchEnd={(e) => {
            if (start.current !== null) {
              const dx = e.changedTouches[0].clientX - start.current
              if (Math.abs(dx) > 45) move(dx < 0 ? 1 : -1)
            }
            start.current = null
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault()
              move(e.key === 'ArrowLeft' ? -1 : 1)
            }
          }}
        >
          {(slide.href || slide.title || slide.description) && (
            <div className="sh-caption">
              {slide.href ? (
                <a href={slide.href}>{slide.title || 'View details'} ↗</a>
              ) : (
                slide.title
              )}
              {slide.description && <small>{slide.description}</small>}
            </div>
          )}
          {size > 1 && (
            <div className="sh-controls">
              <button aria-label={chinese ? '上一张' : 'Previous image'} onClick={() => move(-1)}>
                <ChevronLeft size={19} />
              </button>
              <span aria-live={playing ? 'off' : 'polite'}>
                {String(current + 1).padStart(2, '0')} / {String(size).padStart(2, '0')}
              </span>
              <button aria-label={chinese ? '下一张' : 'Next image'} onClick={() => move(1)}>
                <ChevronRight size={19} />
              </button>
              <button
                aria-label={
                  chinese
                    ? playing
                      ? '暂停轮播'
                      : '播放轮播'
                    : playing
                      ? 'Pause slideshow'
                      : 'Play slideshow'
                }
                onClick={() => setPlaying(!playing)}
              >
                {playing ? <Pause size={15} /> : <Play size={15} />}
              </button>
            </div>
          )}
        </div>
      )}
    </>
  )
}
