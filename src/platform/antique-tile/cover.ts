import type { PostgresAdapter } from '@payloadcms/db-postgres'
type Pool = PostgresAdapter['pool']
export const coverFilter =
  "m.tenant_id=t.id AND m.mime_type IN ('image/jpeg','image/png','image/webp') AND m.filesize BETWEEN 1 AND 512000 AND m.filename IS NOT NULL"
export async function publishedCover(pool: Pool, tenant: number, media: number) {
  if (!(await pool.query("SELECT to_regclass('sinotile.page_edits') AS found")).rows[0].found)
    return false
  const result = await pool.query(
    `SELECT 1 FROM sinotile.page_edits e JOIN public.tenants t ON t.id=e.tenant_id
    JOIN public.media m ON m.id=$2 AND ${coverFilter}
    WHERE t.id=$1 AND t.slug='sinotile-sourcing' AND e.patch->>'media.id'=m.id::text LIMIT 1`,
    [tenant, media],
  )
  return result.rows.length > 0
}
