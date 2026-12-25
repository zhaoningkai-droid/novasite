'use client'

import { ArrowRight, Check, Search, X } from 'lucide-react'
import Link from 'next/link'
import { useRef, useState } from 'react'
import { siteHref } from '@/platform/site-url'
import { referenceCaption, type Dimension, type MatrixPage } from './content'
import { dualUnits } from './engineering'
import { ZhInquiry } from './ZhInquiry'
import { QuoteButton } from './RFQForm'
import './catalog.css'

const categories = [
  'All products',
  'Roof Tiles',
  'Bricks & Veneer',
  'Carvings & Walls',
  'Metal & Resin',
] as const
const labels = {
  products: 'Product',
  materials: 'Material',
  solutions: 'Application',
  specs: 'Specification',
}
const zhCategories: Record<string, string> = {
  'All products': '全部产品',
  'Roof Tiles': '屋面瓦',
  'Bricks & Veneer': '青砖与贴片',
  'Carvings & Walls': '雕刻与墙体',
  'Metal & Resin': '金属与树脂',
}
const zhLabels = { products: '产品', materials: '材料', solutions: '应用方案', specs: '规格' }
const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/(\d)\s*[x×]\s*(?=\d)/g, '$1 ')
    .replace(/[^a-z0-9.一-鿿]+/g, ' ')
    .trim()

type RouteProps = { site: string; clean?: boolean; zh?: boolean }
export function MatrixCard({
  page,
  site,
  eyebrow,
  clean = false,
  zh = false,
  catalog = false,
}: RouteProps & {
  page: MatrixPage
  eyebrow?: string
  catalog?: boolean
}) {
  const caption = referenceCaption(page.image)
  const [code, title] = page.title.split(' · ')
  return (
    <Link
      className="sts-card sts-card--image"
      href={siteHref(site, zh ? 'zh' : 'en', `/${page.dimension}/${page.slug}`, clean)}
    >
      <span className="sts-card__media">
        <img alt={page.imageAlt} height="1000" loading="lazy" src={page.image} width="1600" />
      </span>
      {caption && (
        <small className="sts-note">{zh ? '参考图片，实际外观以确认样为准。' : caption}</small>
      )}
      <span className="sts-card__body">
        <span className="sts-card__eyebrow">
          {eyebrow ||
            (zh && page.productCategory
              ? zhCategories[page.productCategory]
              : page.productCategory) ||
            (catalog && title ? code : (zh ? zhLabels : labels)[page.dimension])}
        </span>
        <strong>{catalog && title ? title : page.title}</strong>
        <small>{page.summary}</small>
        {catalog && <small className="sts-catalog-spec">{page.dimensions}</small>}
        <em>
          {zh ? '查看详情' : catalog ? 'View details' : 'Review specification'}{' '}
          <ArrowRight size={15} aria-hidden />
        </em>
      </span>
    </Link>
  )
}

export function MatrixCardGrid({
  dimension,
  pages,
  site,
  clean = false,
  zh = false,
}: RouteProps & {
  dimension: Dimension
  pages: MatrixPage[]
}) {
  const [category, setCategory] = useState<string>('All products')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('default')
  const [selected, select] = useState<string[]>([])
  const dialog = useRef<HTMLDialogElement>(null)
  const terms = normalize(query).split(' ')
  const visible = pages.filter((page) => {
    if (dimension === 'products' && category !== categories[0] && page.productCategory !== category)
      return false
    const text = normalize(
      [
        page.slug,
        page.title,
        page.summary,
        page.detail,
        page.dimensions,
        page.productCategory,
        zh && page.productCategory ? zhCategories[page.productCategory] : '',
      ].join(' '),
    )
    return terms.every((term) => text.includes(term))
  })
  if (sort !== 'default')
    visible.sort(
      (a, b) =>
        (sort === 'asc' ? 1 : -1) *
        a.title.localeCompare(b.title, zh ? 'zh-CN' : 'en', { numeric: true }),
    )
  const comparison = pages.filter((page) => selected.includes(page.slug))
  const toggle = (slug: string) =>
    select((prev) =>
      prev.includes(slug) ? prev.filter((id) => id !== slug) : [...prev, slug].slice(0, 3),
    )
  const reset = () => {
    setQuery('')
    setCategory(categories[0])
    setSort('default')
  }
  const noun = zh ? zhLabels[dimension] : labels[dimension].toLowerCase()
  return (
    <div className="sts-catalog">
      {dimension === 'products' && (
        <div
          role="group"
          aria-label={zh ? '按类别筛选产品' : 'Filter products by category'}
          className="sts-filters"
        >
          {categories.map((item) => (
            <button
              aria-pressed={category === item}
              className={category === item ? 'is-active' : ''}
              key={zh ? zhCategories[item] : item}
              onClick={() => setCategory(item)}
              type="button"
            >
              {zh ? zhCategories[item] : item}
            </button>
          ))}
        </div>
      )}
      <div className="sts-catalog-tools" role="search">
        <label>
          <Search size={18} aria-hidden />
          <input
            type="search"
            aria-label={zh ? '搜索' + noun : `Search ${noun}s`}
            placeholder={
              zh ? '搜索名称、材料、尺寸或编号' : 'Search by name, material, size or code'
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          aria-label={zh ? '排序' : 'Sort results'}
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="default">{zh ? '默认排序' : 'Catalog order'}</option>
          <option value="asc">{zh ? '名称升序' : 'Name A–Z'}</option>
          <option value="desc">{zh ? '名称降序' : 'Name Z–A'}</option>
        </select>
      </div>
      <div className="sts-catalog-status" role="status">
        <span>
          {zh
            ? `显示 ${visible.length} 项，共 ${pages.length} 项`
            : `Showing ${visible.length} of ${pages.length} ${noun}s`}
        </span>
        <span>{zh ? `已选 ${selected.length} / 3` : `Selected ${selected.length} of 3`}</span>
      </div>
      {selected.length > 0 && (
        <div className="sts-compare-bar">
          <button type="button" onClick={() => dialog.current?.showModal()}>
            {zh ? '对比' : 'Compare'} ({selected.length}) <ArrowRight size={15} aria-hidden />
          </button>
          <button type="button" onClick={() => select([])}>
            {zh ? '清空选择' : 'Clear selection'}
          </button>
        </div>
      )}
      {visible.length === 0 && (
        <div className="sts-no-results">
          <strong>{zh ? '没有匹配的' + noun : `No matching ${noun}s`}</strong>
          <button onClick={reset} type="button">
            {zh ? '重置筛选' : 'Reset filters'}
          </button>
        </div>
      )}
      <div className="sts-card-grid sts-card-grid--catalog">
        {visible.map((page) => {
          const checked = selected.includes(page.slug)
          return (
            <article key={page.slug} className="sts-catalog-item">
              <MatrixCard page={page} site={site} clean={clean} zh={zh} catalog />
              <div className="sts-catalog-actions">
                <button
                  type="button"
                  aria-pressed={checked}
                  disabled={!checked && selected.length === 3}
                  onClick={() => toggle(page.slug)}
                >
                  <Check size={15} aria-hidden />
                  {zh
                    ? checked
                      ? '取消对比'
                      : '加入对比'
                    : checked
                      ? 'Remove from comparison'
                      : 'Add to comparison'}
                </button>
                {zh ? <ZhInquiry subject={page.title} /> : <QuoteButton subject={page.title} />}
              </div>
            </article>
          )
        })}
      </div>
      <dialog
        ref={dialog}
        className="sts-dialog sts-compare"
        aria-label={zh ? '对比所选项目' : 'Compare selections'}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close()
        }}
      >
        <div>
          <header>
            <h2>{zh ? '对比所选项目' : 'Compare selections'}</h2>
            <button
              type="button"
              aria-label={zh ? '关闭对比' : 'Close comparison'}
              onClick={() => dialog.current?.close()}
            >
              <X size={19} aria-hidden />
            </button>
          </header>
          {comparison.length === 1 && (
            <p>
              {zh
                ? '请再选择一项进行对比。'
                : `Select another ${noun} from the catalog to compare side by side.`}
            </p>
          )}
          <div
            className="sts-compare-scroll"
            tabIndex={0}
            role="region"
            aria-label={zh ? '对比表' : 'Comparison table'}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">{(zh ? zhLabels : labels)[dimension]}</th>
                  {comparison.map((p) => (
                    <th key={p.slug} scope="col">
                      {p.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">{zh ? '用途' : 'Use'}</th>
                  {comparison.map((p) => (
                    <td key={p.slug}>{p.summary}</td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">{zh ? '规格' : 'Specification'}</th>
                  {comparison.map((p) => (
                    <td key={p.slug}>{zh ? p.detail : dualUnits(p.detail)}</td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">{zh ? '操作' : 'Selection'}</th>
                  {comparison.map((p) => (
                    <td key={p.slug}>
                      <button
                        type="button"
                        onClick={() => {
                          if (comparison.length === 1) dialog.current?.close()
                          toggle(p.slug)
                        }}
                      >
                        {zh ? '移除' : 'Remove'}
                      </button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </dialog>
    </div>
  )
}
