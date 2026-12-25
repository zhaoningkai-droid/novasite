import { coverFilter } from './cover'
import { cache } from 'react'
import { getPayload } from 'payload'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import config from '@payload-config'
import { SINO_TILE_SLUG, type MatrixPage } from './content'
import { detailSEO } from './seo'
import type { Guide } from './guides'

export type Patch = Record<string, string>
export type Edits = Map<string, { patch: Patch; revision: number; modified: Date; image?: string }>
type Pool = PostgresAdapter['pool']
export async function loadEdits(pool: Pool, id: number): Promise<Edits> {
  const exists = await pool.query("SELECT to_regclass('sinotile.page_edits') AS found")
  if (!exists.rows[0].found) return new Map()
  const result = await pool.query(
    `SELECT e.slug,e.patch,e.revision,e.modified,m.filename FROM sinotile.page_edits e JOIN public.tenants t ON t.id=e.tenant_id LEFT JOIN public.media m ON m.id::text=e.patch->>'media.id' AND ${coverFilter} WHERE t.id=$1 AND t.slug=$2`,
    [id, SINO_TILE_SLUG],
  )
  return new Map(
    result.rows.map((r) => [
      r.slug,
      { ...r, image: r.filename ? '/api/media/file/' + encodeURIComponent(r.filename) : undefined },
    ]),
  )
}
export const readEdits = cache(async (id: number) =>
  loadEdits(((await getPayload({ config })).db as unknown as PostgresAdapter).pool, id),
)

export async function saveEdits(
  pool: Pool,
  id: number,
  actor: number,
  slug: string,
  revision: number,
  patch: Patch,
) {
  await pool.query(`CREATE SCHEMA IF NOT EXISTS sinotile;
 CREATE TABLE IF NOT EXISTS sinotile.page_edits(
 tenant_id integer REFERENCES public.tenants(id) ON DELETE CASCADE,slug text,patch jsonb NOT NULL,
 revision integer NOT NULL,modified timestamptz NOT NULL DEFAULT now(),actor integer NOT NULL,PRIMARY KEY(tenant_id,slug))`)
  const result = await pool.query(
    `INSERT INTO sinotile.page_edits AS e(tenant_id,slug,patch,revision,actor)
 SELECT id,$2,$3::jsonb,1,$4 FROM public.tenants t WHERE id=$1 AND slug=$5 AND (NOT ($3::jsonb ? 'media.id') OR EXISTS(SELECT 1 FROM public.media m WHERE m.id::text=($3::jsonb->>'media.id') AND ${coverFilter})) AND ($6::int=0 OR EXISTS(SELECT 1 FROM sinotile.page_edits WHERE tenant_id=$1 AND slug=$2))
 ON CONFLICT(tenant_id,slug) DO UPDATE SET patch=excluded.patch,revision=e.revision+1,modified=now(),actor=excluded.actor
 WHERE e.revision=$6 RETURNING revision`,
    [id, slug, JSON.stringify(patch), actor, SINO_TILE_SLUG, revision],
  )
  return result.rows[0]?.revision as number | undefined
}

// Only existing string leaves can change. Never merge arbitrary objects, links or routes.
export function mergeText<T>(source: T, patch: Patch | undefined, key: string): T {
  if (!patch) return source
  if (typeof source === 'string') return (patch[key] ?? source) as T
  if (Array.isArray(source)) return source.map((v, i) => mergeText(v, patch, key + '.' + i)) as T
  if (source && typeof source === 'object')
    return Object.fromEntries(
      Object.entries(source).map(([k, v]) => [k, mergeText(v, patch, key + '.' + k)]),
    ) as T
  return source
}
export function editedMatrix(page: MatrixPage, edits: Edits) {
  const patch = edits.get(page.slug)?.patch
  if (!patch) return page
  const { title, summary, detail, dimensions, absorption, freezeThaw, standard, imageAlt } = page
  return {
    ...page,
    image: edits.get(page.slug)?.image || page.image,
    ...mergeText(
      { title, summary, detail, dimensions, absorption, freezeThaw, standard, imageAlt },
      patch,
      'page',
    ),
  }
}
export const editedSEO = (page: MatrixPage, edits: Edits) =>
  mergeText(detailSEO[page.slug], edits.get(page.slug)?.patch, 'seo')
export function editedGuide(g: Guide, edits: Edits) {
  const { title, description, summary, sections } = g
  return {
    ...g,
    ...mergeText({ title, description, summary, sections }, edits.get(g.slug)?.patch, 'guide'),
  }
}
