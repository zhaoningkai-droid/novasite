'use client'

import type { SiteLocale } from '@/platform/site-locales'

import { ContentEntryEditor, ContentEntryInitial } from '../WorkspaceEditor/ContentEntryEditor'

export function BlogWorkspaceEditor({
  categories,
  companySlug,
  sourceLocale,
  initial = {},
}: {
  categories: { id: number; title: string }[]
  companySlug: string
  sourceLocale?: SiteLocale
  initial?: ContentEntryInitial
}) {
  return (
    <ContentEntryEditor
      categories={categories.map((item) => ({ id: item.id, name: item.title }))}
      companySlug={companySlug}
      sourceLocale={sourceLocale}
      initial={initial}
      kind="blog"
      key={`${companySlug}:${sourceLocale}:${initial.id || 'new'}`}
    />
  )
}
