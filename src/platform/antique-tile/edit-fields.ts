import { matrixPages } from './content'
import { guides } from './guides'
import { detailSEO } from './seo'
import { engineeringFor } from './engineering'
import { pageFAQs } from './faqs'
import { guideTables } from './guide-tables'
import { workedExamples } from './guide-worked-examples'
import { fieldNotes } from './guide-field-notes'
import { buyerDecisions } from './guide-buyer-decisions'
import type { Patch } from './edits'
export const entries = [...matrixPages, ...guides.map((g) => ({ ...g, dimension: 'guides' }))].map(
  ({ slug, title, dimension }) => ({ slug, title, dimension }),
)
export function defaults(slug: string) {
  const fields: Patch = {}
  function add(key: string, value: unknown) {
    if (typeof value === 'string') fields[key] = value
    else if (value && typeof value === 'object')
      for (const [k, v] of Object.entries(value)) if (k !== 'links') add(key + '.' + k, v)
  }
  const p = matrixPages.find((x) => x.slug === slug)
  const g = guides.find((x) => x.slug === slug)
  if (p) {
    const { title, summary, detail, dimensions, absorption, freezeThaw, standard, imageAlt } = p
    add('page', { title, summary, detail, dimensions, absorption, freezeThaw, standard, imageAlt })
    add('seo', detailSEO[slug])
    const { checks, rows } = engineeringFor(p)
    add('engineering', { checks, rows })
    add('faq', pageFAQs(p))
  } else if (g) {
    const { title, description, summary, sections } = g
    add('media.imageAlt', title)
    add('guide', { title, description, summary, sections })
    add('table', guideTables[slug])
    add('example', workedExamples[slug])
    add('notes', fieldNotes[slug])
    add('decisions', buyerDecisions[slug])
  }
  return fields
}
export function validPatch(slug: string, raw: unknown): Patch | null {
  const fields = defaults(slug)
  if (!Object.keys(fields).length || !raw || typeof raw !== 'object' || Array.isArray(raw))
    return null
  const patch: Patch = {}
  for (const [key, v] of Object.entries(raw)) {
    if (key === 'media.id') {
      if (typeof v !== 'string' || !/^[1-9]\d{0,9}$/.test(v) || Number(v) > 2147483647) return null
      patch[key] = v
      continue
    }
    if (
      !Object.hasOwn(fields, key) ||
      typeof v !== 'string' ||
      !v.trim() ||
      v.length > 5000 ||
      /[\p{Script=Han}<>]|dexin|gmail\.com|localhost|engineering-placeholder|\/s\/sinotile-sourcing|\b(?:ASTM C1167|EN 1304|EN 539-2)[ -]certified/iu.test(
        v,
      )
    )
      return null
    if (v.trim() !== fields[key]) patch[key] = v.trim()
  }
  return patch
}
