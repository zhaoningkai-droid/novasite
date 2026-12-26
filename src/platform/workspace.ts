import { getPayload } from 'payload'

import config from '@payload-config'
import type { Tenant, User } from '@/payload-types'
import type { SiteLocale } from './site-locales'
import { resolveWorkspaceLocale } from './workspace-locale'

export type WorkspaceCompany = Pick<Tenant, 'id' | 'name' | 'slug' | 'status' | 'primaryDomain' | 'updatedAt' | 'defaultLocale'> & {
  selectedTemplateID: number | null
  enabledLocales: SiteLocale[]
  siteDefaultLocale: SiteLocale
  managingLocale: SiteLocale | null
}

const selectedTemplateID = (value: Tenant['selectedTemplate']): number | null =>
  typeof value === 'number' ? value : value?.id ?? null

type SelectedTenant = Pick<
  Tenant,
  'id' | 'name' | 'slug' | 'status' | 'primaryDomain' | 'updatedAt' | 'selectedTemplate' | 'defaultLocale' | 'enabledLocales'
>

async function mapCompany(company: SelectedTenant): Promise<WorkspaceCompany> {
  const siteDefaultLocale = (company.defaultLocale || 'zh') as SiteLocale
  const rawEnabled = Array.isArray(company.enabledLocales) && company.enabledLocales.length
    ? (company.enabledLocales as SiteLocale[])
    : [siteDefaultLocale]
  const enabledLocales = rawEnabled.includes(siteDefaultLocale)
    ? rawEnabled
    : [siteDefaultLocale, ...rawEnabled]
  const { activeLocale, managingLocale } = await resolveWorkspaceLocale(enabledLocales, siteDefaultLocale)
  return {
    id: company.id,
    name: company.name,
    slug: company.slug,
    status: company.status,
    primaryDomain: company.primaryDomain,
    defaultLocale: activeLocale,
    siteDefaultLocale,
    managingLocale,
    enabledLocales,
    selectedTemplateID: selectedTemplateID(company.selectedTemplate),
    updatedAt: company.updatedAt,
  }
}

export const getAccessibleWorkspaceCompanies = async (user: User): Promise<WorkspaceCompany[]> => {
  const payload = await getPayload({ config })
  const result = await payload.find({
    collection: 'tenants',
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: false,
    select: { name: true, slug: true, status: true, primaryDomain: true, updatedAt: true, selectedTemplate: true, defaultLocale: true, enabledLocales: true },
    sort: 'name',
    user,
  })

  return Promise.all(result.docs.map(mapCompany))
}

/**
 * Resolve one company through Payload access control. The URL is never trusted
 * by itself: a signed-in user can only open a company returned by this query.
 */
export const getAccessibleWorkspaceCompanyBySlug = async (user: User, slug: string): Promise<WorkspaceCompany | null> => {
  const payload = await getPayload({ config })
  const result = await payload.find({
    collection: 'tenants',
    depth: 0,
    limit: 1,
    overrideAccess: false,
    select: { name: true, slug: true, status: true, primaryDomain: true, updatedAt: true, selectedTemplate: true, defaultLocale: true, enabledLocales: true },
    sort: 'name',
    user,
    where: { slug: { equals: slug } },
  })
  const company = result.docs[0]

  return company ? mapCompany(company) : null
}
