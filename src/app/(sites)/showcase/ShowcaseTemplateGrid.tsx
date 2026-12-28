'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { ArrowUpRight, ChevronDown, ChevronUp, Sparkles } from 'lucide-react'
import { CopyButton } from '@/platform/components/Commercial/CopyButton'

export type ShowcaseTemplateCard = {
  id: string
  code: string
  display_name: string
  category: string
  summary: string
  previewHref: string
  isExternal: boolean
  cover: string
  hasCover: boolean
}

export function ShowcaseTemplateGrid({
  templates,
  featuredCodes,
}: {
  templates: ShowcaseTemplateCard[]
  featuredCodes: string[]
}) {
  const [expanded, setExpanded] = useState(false)
  const [activeCategory, setActiveCategory] = useState('')

  const featuredList = useMemo(() => {
    const byCode = new Map(templates.map((item) => [item.code, item]))
    const picked: ShowcaseTemplateCard[] = []
    for (const code of featuredCodes) {
      const hit = byCode.get(code)
      if (hit) picked.push(hit)
    }
    for (const item of templates) {
      if (picked.length >= 8) break
      if (!picked.some((p) => p.id === item.id)) picked.push(item)
    }
    return picked
  }, [templates, featuredCodes])

  const categories = useMemo(
    () => [...new Set(templates.map((item) => item.category))],
    [templates],
  )

  const visibleTemplates = useMemo(() => {
    if (!expanded) return featuredList
    if (!activeCategory) return templates
    return templates.filter((item) => item.category === activeCategory)
  }, [expanded, featuredList, templates, activeCategory])

  return (
    <div className="showcase-tpl-client">
      <div className="showcase-results">
        <span>
          {expanded
            ? activeCategory || `全部行业模板（共 ${templates.length} 套）`
            : `精选 ${featuredList.length} 套高转化样站 · 支持在线体验与行业定制`}
        </span>
        <span>
          {expanded ? `当前显示 ${visibleTemplates.length} 套` : `完整样站库共 ${templates.length} 套`}
        </span>
      </div>

      {expanded && (
        <nav aria-label="按行业筛选" className="showcase-client-filter">
          <button
            aria-current={activeCategory === '' ? 'page' : undefined}
            className={activeCategory === '' ? 'is-active' : ''}
            onClick={() => setActiveCategory('')}
            type="button"
          >
            全部行业 <small>{templates.length}</small>
          </button>
          {categories.map((cat) => (
            <button
              aria-current={activeCategory === cat ? 'page' : undefined}
              className={activeCategory === cat ? 'is-active' : ''}
              key={cat}
              onClick={() => setActiveCategory(cat)}
              type="button"
            >
              {cat} <small>{templates.filter((t) => t.category === cat).length}</small>
            </button>
          ))}
        </nav>
      )}

      <div className="showcase-grid">
        {visibleTemplates.map((item) => (
          <article key={item.id}>
            {item.isExternal ? (
              <a
                aria-label={`预览 ${item.display_name}`}
                className="showcase-thumbnail"
                href={item.previewHref}
                rel="noopener noreferrer"
                target="_blank"
              >
                <div className="showcase-browser-bar">
                  <span />
                  <span />
                  <span />
                  <i>实景演示站</i>
                </div>
                <img
                  alt={item.display_name}
                  height="800"
                  loading="lazy"
                  src={item.cover}
                  width="1280"
                />
                <span className="showcase-thumbnail-action">
                  打开实景演示 <ArrowUpRight size={17} />
                </span>
              </a>
            ) : (
              <Link
                aria-label={`预览 ${item.display_name}`}
                className="showcase-thumbnail"
                href={item.previewHref}
              >
                <div className="showcase-browser-bar">
                  <span />
                  <span />
                  <span />
                  <i>网站效果预览</i>
                </div>
                <img
                  alt={item.display_name}
                  height="1000"
                  loading="lazy"
                  src={item.cover}
                  width="1440"
                />
                <span className="showcase-thumbnail-action">
                  查看完整样站 <ArrowUpRight size={17} />
                </span>
              </Link>
            )}
            <div className="showcase-card-content">
              <div className="showcase-card-meta">
                <span>#{item.code}</span>
                <small>{item.category}</small>
                <em>
                  <Sparkles size={11} />
                  {item.isExternal ? '实景演示' : '精选推荐'}
                </em>
              </div>
              <h3>{item.display_name}</h3>
              <p>{item.summary || '完整企业网站布局，支持替换品牌、产品与公司信息。'}</p>
              <div className="actions">
                {item.isExternal ? (
                  <a href={item.previewHref} rel="noopener noreferrer" target="_blank">
                    在线预览 <ArrowUpRight size={15} />
                  </a>
                ) : (
                  <Link href={item.previewHref}>
                    在线预览 <ArrowUpRight size={15} />
                  </Link>
                )}
                <CopyButton value={item.code} />
                <CopyButton absolute value={item.previewHref} />
              </div>
            </div>
          </article>
        ))}
      </div>

      {templates.length > featuredList.length && (
        <div className="showcase-expand-wrap">
          {!expanded ? (
            <button
              className="showcase-expand-btn"
              onClick={() => setExpanded(true)}
              type="button"
            >
              展开查看全部 {templates.length} 套行业样站
              <ChevronDown size={16} />
            </button>
          ) : (
            <button
              className="showcase-expand-btn is-secondary"
              onClick={() => {
                setExpanded(false)
                setActiveCategory('')
              }}
              type="button"
            >
              收起，仅看精选 {featuredList.length} 套样站
              <ChevronUp size={16} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}
