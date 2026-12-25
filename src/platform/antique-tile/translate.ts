import translations from './zh-dictionary.json'
import type { MatrixPage } from './content'
import { editedMatrix, type Edits } from './edits'
import { items } from './zh-data'
import { dualUnits } from './engineering'

// Translate only public copy. Slugs, image paths and internal links remain language-neutral.
const dictionary: Record<string, string> = translations
export const translator = (zh: boolean) => (value: string) =>
  zh ? (dictionary[value] ?? value) : value
export function localize<T>(data: T, zh: boolean): T {
  if (!zh || !data) return data
  if (typeof data === 'string') return translator(true)(data) as T
  if (Array.isArray(data)) return data.map((v) => localize(v, true)) as T
  if (typeof data === 'object')
    return Object.fromEntries(
      Object.entries(data).map(([key, v]) => [key, key === 'slug' ? v : localize(v, true)]),
    ) as T
  return data
}
export function zhMatrix(source: MatrixPage, edits?: Edits): MatrixPage {
  const page = edits ? editedMatrix(source, edits) : source
  const entry = items.find((i) => i.slug === page.slug)!
  const tr = translator(true)
  const code = page.title.split(' · ')[0]
  return {
    ...page,
    title:
      (page.dimension === 'specs' && code.startsWith('STS-') ? code + ' · ' : '') + entry.title,
    imageAlt: entry.title,
    summary: tr(page.summary),
    detail: tr(dualUnits(page.detail)),
    dimensions: tr(dualUnits(page.dimensions)),
    absorption: tr(page.absorption),
    freezeThaw: tr(page.freezeThaw),
    standard: tr(page.standard),
  }
}
