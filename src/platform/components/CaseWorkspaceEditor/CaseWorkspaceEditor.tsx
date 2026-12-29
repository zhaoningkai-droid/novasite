'use client'

import type { SiteLocale } from '@/platform/site-locales'

import { ContentEntryEditor, ContentEntryInitial } from '../WorkspaceEditor/ContentEntryEditor'

export function CaseWorkspaceEditor({
  categories,
  companySlug,
  sourceLocale,
  initial = {},
}: {
  categories: { id: number; name: string }[]
  companySlug: string
  sourceLocale?: SiteLocale
  initial?: ContentEntryInitial
}) {
  return (
    <ContentEntryEditor
      categories={categories}
      companySlug={companySlug}
      sourceLocale={sourceLocale}
      initial={initial}
      kind="cases"
      key={`${companySlug}:${sourceLocale}:${initial.id || 'new'}`}
    />
  )
}
