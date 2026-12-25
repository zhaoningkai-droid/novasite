import { getPayload } from 'payload'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import config from '@payload-config'
import { userHasRole } from '@/access/roles'
import type { User } from '@/payload-types'
import {
  isCustomer,
  normalizeClientModules,
  type CommercialClientModule,
} from './rules'

export async function getTenantEnabledModules(tenantId: number): Promise<CommercialClientModule[]> {
  try {
    const payload = await getPayload({ config })
    const pool = (payload.db as unknown as PostgresAdapter).pool
    const col = await pool.query(
      `SELECT 1 FROM information_schema.columns WHERE table_schema='platform_commercial' AND table_name='clients' AND column_name='modules'`,
    )
    if (!col.rowCount) return ['website']
    const res = await pool.query(
      'SELECT modules FROM platform_commercial.clients WHERE tenant_id = $1',
      [tenantId],
    )
    if (!res.rows[0]?.modules) return ['website']
    return normalizeClientModules(res.rows[0].modules)
  } catch {
    return ['website']
  }
}

export async function canUserAccessWorkspaceModule(
  user: User | null | undefined,
  tenantId: number,
  moduleName: CommercialClientModule,
): Promise<boolean> {
  if (!user) return false
  if (userHasRole(user, ['super-admin', 'site-admin', 'editor'])) return true
  if (!isCustomer(user)) return false
  if (moduleName === 'website') return true
  const modules = await getTenantEnabledModules(tenantId)
  return modules.includes(moduleName)
}
