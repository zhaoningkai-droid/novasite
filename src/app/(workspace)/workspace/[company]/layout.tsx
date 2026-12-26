import { cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { getPayload } from 'payload'
import config from '@payload-config'

import { userHasRole } from '@/access/roles'
import { businessDate, commercialEnabled, dayDifference } from '@/platform/commercial/rules'
import { getTenantEntitlement } from '@/platform/commercial/entitlements'
import { WorkspaceShell } from '@/platform/components/WorkspaceShell/WorkspaceShell'
import { getTenantEnabledModules } from '@/platform/commercial/modules'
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
  let enabledModules = customerMode ? await getTenantEnabledModules(company.id) : undefined
  let customerBrand: { name: string; logoURL?: string } | undefined
  let serviceNotice: { level: 'warning' | 'danger'; text: string } | undefined
  let customerCanUseSocial = false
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
    if (commercialEnabled()) {
      try {
        const pool = (payload.db as unknown as { pool?: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }> } }).pool
        if (pool) {
          const ent = await getTenantEntitlement(pool, company.id)
          if (ent.configured) {
            customerCanUseSocial = ent.enableSocial
            enabledModules = [
              'website',
              ...(ent.enableGeo ? (['geo', 'knowledge'] as const) : []),
              ...(ent.enableVideo ? (['video'] as const) : []),
            ]
          }
          const res = await pool.query(`SELECT end_on::text, lifecycle_enabled, pause_reason FROM platform_commercial.clients WHERE tenant_id=$1`, [company.id])
          const row = res.rows[0] as { end_on: string | null; lifecycle_enabled: boolean; pause_reason: string | null } | undefined
          if (row?.lifecycle_enabled && row.end_on) {
            const remaining = dayDifference(row.end_on, businessDate())
            const support = process.env.COMMERCIAL_SUPPORT_CONTACT?.trim()
            const contactHint = support ? `（联系客服续费：${support}）` : '（请联系客服续费）'
            if (remaining < -7 || row.pause_reason) {
              serviceNotice = { level: 'danger', text: `您的网站服务已于 ${row.end_on} 到期并暂停公开访问，当前后台数据完整保留${contactHint}。` }
            } else if (remaining < 0) {
              serviceNotice = { level: 'danger', text: `您的网站服务已于 ${row.end_on} 到期，目前处于 7 天宽限期内，请尽快续费以免停站${contactHint}。` }
            } else if (remaining <= 30) {
              serviceNotice = { level: 'warning', text: `您的网站服务将于 ${row.end_on} 到期（剩余 ${remaining} 天），请提前联系续费以保障正常访问${contactHint}。` }
            }
          }
        }
      } catch { /* Non-blocking if commercial table is absent */ }
    }
  }
  const canViewSocial = customerMode
    ? customerCanUseSocial
    : userHasRole(user, ['super-admin', 'site-admin', 'editor', 'viewer'])
  return <WorkspaceShell customerMode={customerMode} enabledModules={enabledModules} customerBrand={customerBrand} serviceNotice={serviceNotice} companies={companies} currentCompany={company}
    canEditContent={userHasRole(user, ['super-admin', 'site-admin', 'editor', 'customer'])}
    canViewSocial={canViewSocial}
    canManageSite={userHasRole(user, ['super-admin', 'site-admin'])}
    canManageInquiries={userHasRole(user, ['super-admin', 'site-admin', 'sales', 'customer'])}>
    {children}</WorkspaceShell>
}
