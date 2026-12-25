import { Pool } from 'pg'
import { createDatabasePoolOptions } from '../adapters/database-pool'
import { commercialEnabled } from './rules'
let pool: Pool | undefined
export async function resolveCommercialDomain(host: string) {
  if (!commercialEnabled()) return null
  try {
    pool ??= new Pool({ ...createDatabasePoolOptions(), max: 2, connectionTimeoutMillis: 1500, idleTimeoutMillis: 10000 })
    const result = await pool.query(`SELECT t.slug,d.kind,p.hostname AS primary_host FROM platform_commercial.domains d
      JOIN public.tenants t ON t.id=d.tenant_id
      JOIN platform_commercial.domains p ON p.tenant_id=d.tenant_id AND p.kind='primary' AND p.state='active'
      WHERE d.hostname=$1 AND d.state='active' AND t.status='published' LIMIT 1`,[host])
    return result.rows[0] as { slug:string; kind:'primary'|'alias'; primary_host:string } | undefined || null
  } catch { return null }
}
export async function resolveCommercialDomainForSlug(slug: string): Promise<string | null> {
  if (!commercialEnabled() || !pool) {
    if (!commercialEnabled()) return null
    try { pool ??= new Pool({ ...createDatabasePoolOptions(), max:2, connectionTimeoutMillis:1500 }) } catch { return null }
  }
  try {
    const r = await pool!.query(`SELECT d.hostname FROM platform_commercial.domains d JOIN public.tenants t ON t.id=d.tenant_id
      WHERE t.slug=$1 AND t.status='published' AND d.kind='primary' AND d.state='active' LIMIT 1`,[slug])
    return r.rows[0]?.hostname || null
  } catch { return null }
}
