'use client'
import { useRef, useState, type ReactNode } from 'react'
import type { SiteLocale } from '../site-locales'
import { templateCopy } from './copy'

export function SupplyQuote({ label, children }: { label: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button
        type="button"
        className="nt-button ns-quote"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        {label} ↗
      </button>
      <dialog
        ref={dialog}
        aria-label={label}
        onClick={(e) => {
          if (e.currentTarget === e.target) dialog.current?.close()
        }}
      >
        <div>
          <header>
            <h2>{label}</h2>
            <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}>
              ×
            </button>
          </header>
          {children}
        </div>
      </dialog>
    </>
  )
}

type Item = {
  id: number
  title: string
  summary: string
  image: string
  href: string
  specs: [string, string][]
}
const labels = {
  en: ['Search this page', 'Compare', 'Clear'],
  zh: ['搜索本页产品', '对比', '清空'],
  es: ['Buscar en esta página', 'Comparar', 'Borrar'],
  de: ['Auf dieser Seite suchen', 'Vergleichen', 'Leeren'],
  ru: ['Поиск на странице', 'Сравнить', 'Очистить'],
  ar: ['بحث في الصفحة', 'مقارنة', 'مسح'],
  id: ['Cari di halaman ini', 'Bandingkan', 'Hapus'],
  fr: ['Rechercher sur cette page', 'Comparer', 'Effacer'],
  pt: ['Pesquisar nesta página', 'Comparar', 'Limpar'],
  ja: ['このページを検索', '比較', 'クリア'],
  ko: ['이 페이지 검색', '비교', '지우기'],
}
export function SupplyDirectory({ items, locale }: { items: Item[]; locale: SiteLocale }) {
  const [query, setQuery] = useState('')
  const [ids, setIds] = useState<number[]>([])
  const t = templateCopy(locale)
  const [search, compare, clear] = labels[locale]
  const chosen = items.filter((i) => ids.includes(i.id))
  const rows = Array.from(new Set(chosen.flatMap((i) => i.specs.map(([label]) => label))))
  const shown = items.filter((i) =>
    [i.title, i.summary, ...i.specs.flat()]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  )
  return (
    <div className="ns-directory">
      <div className="ns-tools">
        <input
          type="search"
          aria-label={search}
          placeholder={search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <span>
          {compare} {ids.length}/3
        </span>
        <button
          type="button"
          onClick={() => {
            setQuery('')
            setIds([])
          }}
        >
          {clear}
        </button>
      </div>
      {chosen.length >= 2 && (
        <div className="ns-table">
          <table className="nt-specs">
            <thead>
              <tr>
                <th>{t.product}</th>
                {chosen.map((i) => (
                  <th key={i.id}>
                    <a href={i.href}>{i.title} ↗</a>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>{t.description}</th>
                {chosen.map((i) => (
                  <td key={i.id}>{i.summary || '—'}</td>
                ))}
              </tr>
              {rows.map((label) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  {chosen.map((i) => (
                    <td key={i.id}>
                      {i.specs
                        .filter((s) => s[0] === label)
                        .map((s) => s[1])
                        .join(' / ') || '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="nt-cards">
        {shown.map((i) => (
          <article key={i.id} className="nt-card">
            <a href={i.href}>
              {i.image && (
                <div className="nt-card-image">
                  <img src={i.image} alt={i.title} loading="lazy" width="800" height="500" />
                </div>
              )}
              <div className="nt-card-copy">
                <h3>{i.title}</h3>
                <p>{i.summary}</p>
                <span>{t.detail} ↗</span>
              </div>
            </a>
            <button
              type="button"
              aria-pressed={ids.includes(i.id)}
              disabled={ids.length === 3 && !ids.includes(i.id)}
              onClick={() =>
                setIds((old) =>
                  old.includes(i.id) ? old.filter((id) => id !== i.id) : [...old, i.id],
                )
              }
            >
              {ids.includes(i.id) ? '✓ ' : '+ '}
              {compare}
            </button>
          </article>
        ))}
      </div>
      {!shown.length && <p role="status">{search} · 0</p>}
    </div>
  )
}
