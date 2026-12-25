import { getPayload } from 'payload'

import config from '@payload-config'
import { WorkspaceCategories, type CategoryKind, type WorkspaceCategory } from '@/platform/components/WorkspaceCategories/WorkspaceCategories'
import { getWorkspaceCategoryRows, workspaceCategoryConfig } from '@/platform/workspace-category-service'
import { getAccessibleWorkspaceCompanyBySlug } from '@/platform/workspace'
import { getMeUser } from '@/utilities/getMeUser'

type Props = { params: Promise<{ company: string }> }

export default async function WorkspaceCategoriesPage({ params }: Props) {
  const { company: slug } = await params
  const { user } = await getMeUser({ nullUserRedirect: '/admin/login?redirect=/workspace/companies' })
  const company = await getAccessibleWorkspaceCompanyBySlug(user, slug)
  if (!company) return null
  const payload = await getPayload({ config })
  const [tenantDoc, entries] = await Promise.all([
    payload.findByID({ collection: 'tenants', id: company.id, depth: 0, overrideAccess: false, user, select: { enabledLocales: true } }),
    Promise.all((Object.keys(workspaceCategoryConfig) as CategoryKind[]).map(async (kind) => [
      kind, await getWorkspaceCategoryRows(payload, kind, company.id, user, company.defaultLocale),
    ] as const)),
  ])
  const categories = Object.fromEntries(entries) as Record<CategoryKind, WorkspaceCategory[]>
  const enabledLocales = Array.isArray(tenantDoc.enabledLocales) ? tenantDoc.enabledLocales : undefined
  return <WorkspaceCategories companySlug={slug} categories={categories} companyName={company.name} enabledLocales={enabledLocales} endpoint={`/api/workspace/${slug}/categories`} />
}
