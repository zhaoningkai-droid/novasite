import { commercialPool } from '@/platform/commercial/catalog-public'
import { uuid } from '@/platform/commercial/server'
export const dynamic = 'force-dynamic'
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!uuid(id)) return new Response(null,{status:404})
  const pool = await commercialPool()
  if (!pool) return new Response(null,{status:404})
  const r = await pool.query(`SELECT a.mime,a.bytes FROM platform_commercial.assets a WHERE a.id=$1 AND a.approved
    AND (EXISTS(SELECT 1 FROM platform_commercial.catalog c WHERE c.cover_id=a.id AND c.visible)
      OR EXISTS(SELECT 1 FROM platform_commercial.settings s WHERE s.logo_id=a.id OR s.contact_qr_asset_id=a.id))`,[id])
  if (!r.rows[0]) return new Response(null,{status:404})
  return new Response(new Uint8Array(r.rows[0].bytes), { headers: { 'Content-Type':r.rows[0].mime,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store' } })
}
