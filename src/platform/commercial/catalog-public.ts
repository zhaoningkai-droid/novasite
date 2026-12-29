import { originalDemoPath } from './original-preview'
import { getPayload } from 'payload'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import config from '@payload-config'
import { demoLocales } from './demo-capabilities'
import { commercialEnabled } from './rules'
export async function commercialPool() {
  if (!commercialEnabled()) return null
  const payload = await getPayload({ config })
  return (payload.db as unknown as PostgresAdapter).pool
}
export async function publicCatalog() {
  const pool = await commercialPool()
  if (!pool) return null
  const exists = await pool.query("SELECT to_regclass('platform_commercial.catalog') AS name")
  if (!exists.rows[0]?.name) return null
  const [settings, items] = await Promise.all([
    pool.query(`SELECT brand_name,contact_text,logo_id,show_prices,
      CASE WHEN show_prices THEN basic_price_fen END AS basic_price_fen,
      CASE WHEN show_prices THEN pro_price_fen END AS pro_price_fen,
      pro_description,
      CASE WHEN show_prices THEN to_jsonb(s)->'plans_config' END AS plans_config,
      to_jsonb(s)->>'contact_qr_asset_id' AS contact_qr_asset_id,
      COALESCE(to_jsonb(s)->>'taobao_url', '') AS taobao_url
      FROM platform_commercial.settings s WHERE id=1`),
    pool.query(`SELECT c.id,c.template_id,c.code,c.display_name,c.category,c.summary,c.cover_id,c.locale,c.template_key,c.featured
      FROM platform_commercial.catalog c JOIN public.templates t ON t.id=c.template_id
      JOIN platform_commercial.assets a ON a.id=c.cover_id AND a.approved
      WHERE c.visible AND c.reviewed_at IS NOT NULL AND t.status='published'
      ORDER BY c.featured DESC,c.sort_order,c.code`)
  ])
  let activityAvailable = true
  const column = await pool.query("SELECT 1 FROM information_schema.columns WHERE table_schema='platform_commercial' AND table_name='clients' AND column_name='offer_snapshot'")
  if (column.rowCount) {
    const { ACTIVITY_COUNT } = await import('./offer-store')
    activityAvailable = (await pool.query(ACTIVITY_COUNT,[null])).rows[0].n < 100
  }
  return { activityAvailable, settings: settings.rows[0], items: items.rows.filter(i => demoLocales(i.template_key).includes(i.locale)) }
}
export async function allowedDemo(key: string, lang: string) {
  const catalog = await publicCatalog()
  return Boolean(catalog?.items.some(item => item.template_key === key &&
    originalDemoPath(key, item.locale) === '/template-demo/' + key + '/' + lang))
}
