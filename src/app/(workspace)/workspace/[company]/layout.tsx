import { cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { getPayload } from 'payload'
import config from '@payload-config'

import { userHasRole } from '@/access/roles'
import { WorkspaceShell } from '@/platform/components/WorkspaceShell/WorkspaceShell'
import { getAccessibleWorkspaceCompanies } from '@/platform/workspace'
import { getMeUser } from '@/utilities/getMeUser'

type Props = { children: ReactNode; params: Promise<unknown> }

export async function generateMetadata({ params }: { params: Promise<{ company: string }> }): Promise<Metadata> {
  const { company } = await params
  return { title: { default: `${company} · 独立站工作台`, template: `%s · ${company} | NovaSite` } }
}

export default async function CompanyWorkspaceLayout({ children, params }: Props) {
  const { company: slug } = await params as { company: string }
  const { user } = await getMeUser({ nullUserRedirect: '/admin/login?redirect=/workspace/companies' })
  const companies = await getAccessibleWorkspaceCompanies(user)
  const company = companies.find((item) => item.slug === slug)

  // The URL is scoped through user permissions, then matched to the chosen company cookie.
  if (!company) notFound()
  const selectedCompanyID = Number((await cookies()).get('payload-tenant')?.value)
  if (selectedCompanyID !== company.id) redirect('/workspace/companies')

  const customerMode = userHasRole(user, ['customer'])
  let customerBrand: { name: string; logoURL?: string } | undefined
  if (customerMode) {
    const payload = await getPayload({ config })
    const tenant = await payload.findByID({
      collection: 'tenants', id: company.id, depth: 1, locale: company.defaultLocale,
      overrideAccess: false, user, select: { branding: true },
    })
    const logo = tenant.branding?.logo
    customerBrand = {
      name: tenant.branding?.companyName || company.name,
      logoURL: logo && typeof logo === 'object' ? logo.url || undefined : undefined,
    }
  }
  return <WorkspaceShell customerMode={customerMode} customerBrand={customerBrand} companies={companies} currentCompany={company}
    canEditContent={userHasRole(user, ['super-admin', 'site-admin', 'editor', 'customer'])}
    canViewSocial={!userHasRole(user, ['customer']) && userHasRole(user, ['super-admin','site-admin','editor','viewer'])}
    canManageSite={userHasRole(user, ['super-admin', 'site-admin'])}
    canManageInquiries={userHasRole(user, ['super-admin', 'site-admin', 'sales', 'customer'])}>
    {children}</WorkspaceShell>
}
