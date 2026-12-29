'use client'

import { useRef, useState, type ReactNode } from 'react'
import { Maximize2, X } from 'lucide-react'
import type { SiteLocale } from '@/platform/site-locales'
import styles from './image-zoom.module.css'

const labels: Record<SiteLocale, [string, string]> = {
  zh: ['放大图片', '关闭'], en: ['Enlarge image', 'Close'],
  es: ['Ampliar imagen', 'Cerrar'], fr: ['Agrandir l’image', 'Fermer'],
  de: ['Bild vergrößern', 'Schließen'], pt: ['Ampliar imagem', 'Fechar'],
  ru: ['Увеличить изображение', 'Закрыть'], ar: ['تكبير الصورة', 'إغلاق'],
  ja: ['画像を拡大', '閉じる'], ko: ['이미지 확대', '닫기'], id: ['Perbesar gambar', 'Tutup'],
}

export function ImageZoom({ src, alt, locale = 'en', children }: {
  src: string
  alt: string
  locale?: SiteLocale
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [enlarge, close] = labels[locale]
  return <>
    <button ref={trigger} type="button" className={styles.trigger} aria-label={enlarge}
      onClick={() => { setOpen(true); dialog.current?.showModal() }}>
      {children}<span className={styles.icon} aria-hidden="true"><Maximize2 size={18} /></span>
    </button>
    <dialog ref={dialog} className={styles.dialog} aria-label={enlarge}
      onClose={() => { setOpen(false); trigger.current?.focus() }}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close() }}>
      <button className={styles.close} type="button" aria-label={close} onClick={() => dialog.current?.close()}>
        <X size={24} />
      </button>
      {/* Keep the original image proportions at every viewport size. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {open ? <img src={src} alt={alt} /> : null}
    </dialog>
  </>
}
