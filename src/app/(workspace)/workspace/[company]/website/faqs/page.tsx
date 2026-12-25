import { getPayload } from 'payload'
import config from '@payload-config'
import { FAQManager } from '@/platform/components/FAQManager/FAQManager'
import { getAccessibleWorkspaceCompanyBySlug } from '@/platform/workspace'
import { getMeUser } from '@/utilities/getMeUser'
import { richTextToPlainText } from '@/platform/rich-text'

function pickLocalizedText(
  value: unknown,
  preferred: string,
  fallbacks: string[],
): string {
  if (typeof value === 'string') return value
  if (!value || typeof value !== 'object') return ''
  const map = value as Record<string, unknown>
  for (const code of [preferred, ...fallbacks]) {
    const v = map[code]
    if (typeof v === 'string' && v.trim()) return v
  }
  for (const v of Object.values(map)) {
    if (typeof v === 'string' && v.trim()) return v
  }
  return ''
}

function pickLocalizedAnswer(
  value: unknown,
  preferred: string,
  fallbacks: string[],
): string {
  if (!value || typeof value !== 'object') return ''
  const rec = value as Record<string, unknown>
  if ('root' in rec) return richTextToPlainText(value)
  for (const code of [preferred, ...fallbacks]) {
    const v = rec[code]
    if (v && typeof v === 'object') {
      const txt = richTextToPlainText(v)
      if (txt.trim()) return txt
    }
  }
  for (const v of Object.values(rec)) {
    if (v && typeof v === 'object') {
      const txt = richTextToPlainText(v)
      if (txt.trim()) return txt
    }
  }
  return ''
}

export default async function FAQsWorkspacePage({
  params,
}: {
  params: Promise<{ company: string }>
}) {
  const { company: slug } = await params
  const { user } = await getMeUser({
    nullUserRedirect: '/admin/login?redirect=/workspace/companies',
  })
  const company = await getAccessibleWorkspaceCompanyBySlug(user, slug)
  if (!company) return null
  const payload = await getPayload({ config })
  const result = await payload.find({
    collection: 'faqs',
    depth: 0,
    locale: 'all',
    fallbackLocale: false,
    limit: 100,
    sort: 'sortOrder',
    overrideAccess: false,
    user,
    where: { tenant: { equals: company.id } },
  })
  const fallbacks = ['zh', 'en', 'es', 'fr', 'de', 'pt', 'ru', 'ar', 'ja', 'ko', 'id']
  return (
    <FAQManager
      companySlug={slug}
      initial={result.docs.map((item) => ({
        id: item.id,
        question: pickLocalizedText(item.question, company.defaultLocale, fallbacks),
        answer: pickLocalizedAnswer(item.answer, company.defaultLocale, fallbacks),
        enabled: item.enabled !== false,
        sortOrder: item.sortOrder || 0,
      }))}
      totalCount={result.totalDocs}
    />
  )
}
