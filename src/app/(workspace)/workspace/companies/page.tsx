import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { commercialEnabled } from '@/platform/commercial/rules'
import config from '@payload-config'
import { CompanySelection } from '@/platform/components/CompanySelection/CompanySelection'
import { userHasRole } from '@/access/roles'
import type { Metadata } from 'next'
import { getAccessibleWorkspaceCompanies } from '@/platform/workspace'
import { getMeUser } from '@/utilities/getMeUser'

export const metadata: Metadata = { title: '选择公司 · NovaSite 独立站管理后台' }

export default async function CompaniesPage() {
  const { user } = await getMeUser({ nullUserRedirect: '/admin/login?redirect=/workspace/companies' })
  const payload = await getPayload({ config })
  const [companies, templatesResult] = await Promise.all([
    getAccessibleWorkspaceCompanies(user),
    payload.find({
      collection: 'templates',
      depth: 0,
      limit: 20,
      overrideAccess: false,
      sort: 'name',
      user,
      where: { status: { equals: 'published' } },
    }),
  ])
  const cookieStore = await cookies()
  const selectedCompanyID = Number(cookieStore.get('payload-tenant')?.value)
  if (!userHasRole(user, ['super-admin']) && companies.length === 1 && companies[0] && selectedCompanyID === companies[0].id) {
    redirect(`/workspace/${companies[0].slug}/website/analytics`)
  }
  const initialCompanyID = companies.some((company) => company.id === selectedCompanyID) ? selectedCompanyID : undefined

  return <CompanySelection
    canManagePlatform={userHasRole(user, ['super-admin']) && commercialEnabled()}
    companies={companies}
    initialCompanyID={initialCompanyID}
    canCreateCompanies={userHasRole(user, ['super-admin'])}
    templates={templatesResult.docs.map((template) => ({
      id: template.id,
      key: template.key,
      name: template.name,
      version: template.version,
    }))}
  />
}
