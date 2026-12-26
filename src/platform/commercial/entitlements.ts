export type TenantEntitlement = {
  tenantId: number
  enableGeo: boolean
  enableVideo: boolean
  enableSocial: boolean
  maxLocales: number
  configured?: boolean
}

type QueryablePool = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>
}

const DEFAULT_ENTITLEMENT = (tenantId: number): TenantEntitlement => ({
  tenantId,
  enableGeo: false,
  enableVideo: false,
  enableSocial: false,
  maxLocales: 2,
})

function mapRow(row: Record<string, unknown>): TenantEntitlement {
  return {
    tenantId: Number(row.tenant_id),
    enableGeo: row.enable_geo === true,
    enableVideo: row.enable_video === true,
    enableSocial: row.enable_social === true,
    maxLocales: Number.isFinite(Number(row.max_locales)) && Number(row.max_locales) > 0 ? Number(row.max_locales) : 2,
    configured: true,
  }
}

export async function ensureEntitlementsTable(pool: QueryablePool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS platform_commercial.tenant_entitlements (
      tenant_id integer PRIMARY KEY,
      enable_geo boolean NOT NULL DEFAULT false,
      enable_video boolean NOT NULL DEFAULT false,
      enable_social boolean NOT NULL DEFAULT false,
      max_locales integer NOT NULL DEFAULT 2,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `)
}

export async function getTenantEntitlement(pool: QueryablePool, tenantId: number): Promise<TenantEntitlement> {
  await ensureEntitlementsTable(pool)
  const res = await pool.query(
    'SELECT tenant_id, enable_geo, enable_video, enable_social, max_locales FROM platform_commercial.tenant_entitlements WHERE tenant_id = $1',
    [tenantId],
  )
  return res.rows[0] ? mapRow(res.rows[0]) : DEFAULT_ENTITLEMENT(tenantId)
}

export async function listTenantEntitlements(pool: QueryablePool): Promise<Record<number, TenantEntitlement>> {
  await ensureEntitlementsTable(pool)
  const res = await pool.query(
    'SELECT tenant_id, enable_geo, enable_video, enable_social, max_locales FROM platform_commercial.tenant_entitlements',
  )
  const map: Record<number, TenantEntitlement> = {}
  for (const row of res.rows) {
    const item = mapRow(row)
    if (Number.isFinite(item.tenantId)) map[item.tenantId] = item
  }
  return map
}

export async function upsertTenantEntitlement(
  pool: QueryablePool,
  tenantId: number,
  input: Partial<Omit<TenantEntitlement, 'tenantId'>>,
): Promise<TenantEntitlement> {
  await ensureEntitlementsTable(pool)
  const current = await getTenantEntitlement(pool, tenantId)
  const next: TenantEntitlement = {
    tenantId,
    enableGeo: typeof input.enableGeo === 'boolean' ? input.enableGeo : current.enableGeo,
    enableVideo: typeof input.enableVideo === 'boolean' ? input.enableVideo : current.enableVideo,
    enableSocial: typeof input.enableSocial === 'boolean' ? input.enableSocial : current.enableSocial,
    maxLocales:
      typeof input.maxLocales === 'number' && Number.isFinite(input.maxLocales) && input.maxLocales > 0
        ? Math.min(20, Math.round(input.maxLocales))
        : current.maxLocales,
  }
  const res = await pool.query(
    `INSERT INTO platform_commercial.tenant_entitlements (tenant_id, enable_geo, enable_video, enable_social, max_locales, updated_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (tenant_id) DO UPDATE SET
       enable_geo = excluded.enable_geo,
       enable_video = excluded.enable_video,
       enable_social = excluded.enable_social,
       max_locales = excluded.max_locales,
       updated_at = now()
     RETURNING tenant_id, enable_geo, enable_video, enable_social, max_locales`,
    [next.tenantId, next.enableGeo, next.enableVideo, next.enableSocial, next.maxLocales],
  )
  return res.rows[0] ? mapRow(res.rows[0]) : next
}
