import type { Access, AccessResult, FieldAccess } from 'payload'

import type { User } from '@/payload-types'

export type PlatformRole = 'super-admin' | 'site-admin' | 'editor' | 'sales' | 'viewer' | 'customer'

export const userHasRole = (user: unknown, roles: PlatformRole[]): boolean => {
  const typedUser = user as User | null | undefined
  if (typedUser?.roles?.includes('customer')) return roles.includes('customer') && typedUser.roles.length === 1
  return Boolean(typedUser?.roles?.some((role) => roles.includes(role)))
}

export const RESTRICTED_TENANT_SLUGS: Record<string, readonly string[]> = {
  'huadong-fasteners': ['zhaoningkai'],
}

export const canAccessRestrictedTenantSlug = (user: unknown, slug: string): boolean => {
  const allowedNames = RESTRICTED_TENANT_SLUGS[slug]
  if (!allowedNames) return true
  const typedUser = user as User | null | undefined
  const name = typedUser?.name?.trim().toLowerCase()
  return Boolean(name && allowedNames.includes(name))
}

export const hiddenRestrictedTenantSlugsForUser = (user: unknown): string[] =>
  Object.keys(RESTRICTED_TENANT_SLUGS).filter((slug) => !canAccessRestrictedTenantSlug(user, slug))

/** Limit a non-platform user to the companies explicitly assigned to them. */
export const assignedTenants: Access = ({ req }): AccessResult => {
  const hiddenSlugs = hiddenRestrictedTenantSlugsForUser(req.user)

  if (userHasRole(req.user, ['super-admin'])) {
    return hiddenSlugs.length ? { slug: { not_in: hiddenSlugs } } : true
  }

  const tenantIDs = (req.user as User | undefined)?.tenants
    ?.map((row) => typeof row.tenant === 'number' ? row.tenant : row.tenant?.id)
    .filter((id): id is number => typeof id === 'number') || []

  if (!tenantIDs.length) return false
  if (hiddenSlugs.length) {
    return {
      and: [
        { id: { in: tenantIDs } },
        { slug: { not_in: hiddenSlugs } },
      ],
    }
  }
  return { id: { in: tenantIDs } }
}

export const superAdmins: Access = ({ req }) => userHasRole(req.user, ['super-admin'])

export const siteAdmins: Access = ({ req }) =>
  userHasRole(req.user, ['super-admin', 'site-admin'])

export const contentEditors: Access = ({ req }) =>
  userHasRole(req.user, ['super-admin', 'site-admin', 'editor', 'customer'])

export const salesUsers: Access = ({ req }) =>
  userHasRole(req.user, ['super-admin', 'site-admin', 'sales', 'customer'])

export const superAdminField: FieldAccess = ({ req }) =>
  userHasRole(req.user, ['super-admin'])

export const selfOrSuperAdmin: Access = ({ req }) => {
  if (userHasRole(req.user, ['super-admin'])) return true
  if (!req.user) return false
  return { id: { equals: req.user.id } }
}

export const contentDeleters: Access = ({ req }) => userHasRole(req.user, ['super-admin', 'site-admin', 'customer'])
