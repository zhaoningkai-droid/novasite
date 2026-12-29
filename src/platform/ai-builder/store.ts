import { randomUUID } from 'node:crypto'
import { commercialPool } from '@/platform/commercial/catalog-public'
import type {
  AiBuildSummary,
  AiBuilderSession,
  AiBuilderStatus,
  AiSiteDraft,
  RecommendedTemplate,
  UploadedImageAsset,
} from './schema'

let ensurePromise: Promise<void> | null = null

async function requirePool() {
  const pool = await commercialPool()
  if (!pool) throw new Error('数据库连接池不可用')
  return pool
}

async function ensureTable() {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      const pool = await requirePool()
      await pool.query(`
        CREATE SCHEMA IF NOT EXISTS platform_commercial;
        CREATE TABLE IF NOT EXISTS platform_commercial.ai_build_sessions (
          id uuid PRIMARY KEY,
          tenant_id integer,
          status varchar(24) NOT NULL DEFAULT 'draft',
          title varchar(200) NOT NULL DEFAULT '未命名建站任务',
          raw_text text NOT NULL DEFAULT '',
          uploaded_images jsonb NOT NULL DEFAULT '[]'::jsonb,
          ai_draft jsonb,
          recommended_templates jsonb NOT NULL DEFAULT '[]'::jsonb,
          selected_template_key varchar(80) NOT NULL DEFAULT '',
          target_locales jsonb NOT NULL DEFAULT '["zh","en"]'::jsonb,
          default_locale varchar(8) NOT NULL DEFAULT 'en',
          build_summary jsonb,
          created_by integer,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS platform_commercial.ai_build_assets (
          asset_id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          session_id uuid NOT NULL REFERENCES platform_commercial.ai_build_sessions(id) ON DELETE CASCADE,
          filename text NOT NULL,
          mime_type varchar(120) NOT NULL,
          bytes bytea NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS ai_build_assets_session ON platform_commercial.ai_build_assets(session_id, asset_id);
      `)
    })().catch((err) => {
      ensurePromise = null
      throw err
    })
  }
  await ensurePromise
}

export async function createAiBuildAsset(input: {
  sessionId: string
  filename: string
  mimeType: string
  bytes: Buffer
}): Promise<number> {
  await ensureTable()
  const pool = await requirePool()
  const result = await pool.query(
    `INSERT INTO platform_commercial.ai_build_assets(session_id,filename,mime_type,bytes)
     VALUES($1,$2,$3,$4) RETURNING asset_id`,
    [input.sessionId, input.filename, input.mimeType, input.bytes],
  )
  return -Number(result.rows[0].asset_id)
}

export async function getAiBuildAsset(sessionId: string, temporaryID: number): Promise<{
  filename: string
  mimeType: string
  bytes: Buffer
} | null> {
  if (!Number.isInteger(temporaryID) || temporaryID >= 0) return null
  await ensureTable()
  const pool = await requirePool()
  const result = await pool.query(
    `SELECT filename,mime_type,bytes FROM platform_commercial.ai_build_assets
     WHERE session_id=$1 AND asset_id=$2`,
    [sessionId, Math.abs(temporaryID)],
  )
  const row = result.rows[0]
  return row ? { filename: String(row.filename), mimeType: String(row.mime_type), bytes: row.bytes as Buffer } : null
}

function mapRow(row: Record<string, unknown>): AiBuilderSession {
  return {
    id: String(row.id),
    tenantId: typeof row.tenant_id === 'number' ? row.tenant_id : null,
    status: (String(row.status || 'draft') as AiBuilderStatus),
    title: String(row.title || '未命名建站任务'),
    rawText: String(row.raw_text || ''),
    uploadedImages: Array.isArray(row.uploaded_images) ? (row.uploaded_images as UploadedImageAsset[]) : [],
    aiDraft: (row.ai_draft as AiSiteDraft | null) || null,
    recommendedTemplates: Array.isArray(row.recommended_templates)
      ? (row.recommended_templates as RecommendedTemplate[])
      : [],
    selectedTemplateKey: String(row.selected_template_key || ''),
    targetLocales: Array.isArray(row.target_locales) ? (row.target_locales as string[]) : ['zh', 'en'],
    defaultLocale: String(row.default_locale || 'en'),
    buildSummary: (row.build_summary as AiBuildSummary | null) || null,
    createdBy: typeof row.created_by === 'number' ? row.created_by : null,
    createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : new Date().toISOString(),
  }
}

export async function listAiBuildSessions(limit = 30): Promise<AiBuilderSession[]> {
  await ensureTable()
  const pool = await requirePool()
  const res = await pool.query(
    `SELECT * FROM platform_commercial.ai_build_sessions ORDER BY updated_at DESC LIMIT $1`,
    [limit],
  )
  return res.rows.map(mapRow)
}

export async function getAiBuildSession(id: string): Promise<AiBuilderSession | null> {
  await ensureTable()
  const pool = await requirePool()
  const res = await pool.query(`SELECT * FROM platform_commercial.ai_build_sessions WHERE id = $1`, [id])
  return res.rows[0] ? mapRow(res.rows[0]) : null
}

export async function createAiBuildSession(input: {
  title?: string
  rawText?: string
  targetLocales?: string[]
  defaultLocale?: string
  selectedTemplateKey?: string
  createdBy?: number | null
}): Promise<AiBuilderSession> {
  await ensureTable()
  const pool = await requirePool()
  const id = randomUUID()
  const res = await pool.query(
    `INSERT INTO platform_commercial.ai_build_sessions
      (id, title, raw_text, target_locales, default_locale, selected_template_key, created_by)
     VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)
     RETURNING *`,
    [
      id,
      (input.title || '新建 AI 建站任务').slice(0, 200),
      input.rawText || '',
      JSON.stringify(input.targetLocales?.length ? input.targetLocales : ['zh', 'en']),
      input.defaultLocale || 'en',
      input.selectedTemplateKey || '',
      input.createdBy ?? null,
    ],
  )
  return mapRow(res.rows[0])
}

export async function updateAiBuildSession(
  id: string,
  patch: Partial<{
    tenantId: number | null
    status: AiBuilderStatus
    title: string
    rawText: string
    uploadedImages: UploadedImageAsset[]
    aiDraft: AiSiteDraft | null
    recommendedTemplates: RecommendedTemplate[]
    selectedTemplateKey: string
    targetLocales: string[]
    defaultLocale: string
    buildSummary: AiBuildSummary | null
  }>,
): Promise<AiBuilderSession | null> {
  await ensureTable()
  const pool = await requirePool()
  const current = await getAiBuildSession(id)
  if (!current) return null

  const res = await pool.query(
    `UPDATE platform_commercial.ai_build_sessions
     SET tenant_id = $2,
         status = $3,
         title = $4,
         raw_text = $5,
         uploaded_images = $6::jsonb,
         ai_draft = $7::jsonb,
         recommended_templates = $8::jsonb,
         selected_template_key = $9,
         target_locales = $10::jsonb,
         default_locale = $11,
         build_summary = $12::jsonb,
         updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [
      id,
      patch.tenantId !== undefined ? patch.tenantId : current.tenantId,
      patch.status ?? current.status,
      (patch.title ?? current.title).slice(0, 200),
      patch.rawText ?? current.rawText,
      JSON.stringify(patch.uploadedImages ?? current.uploadedImages),
      patch.aiDraft !== undefined ? JSON.stringify(patch.aiDraft) : JSON.stringify(current.aiDraft),
      JSON.stringify(patch.recommendedTemplates ?? current.recommendedTemplates),
      patch.selectedTemplateKey ?? current.selectedTemplateKey,
      JSON.stringify(patch.targetLocales ?? current.targetLocales),
      patch.defaultLocale ?? current.defaultLocale,
      patch.buildSummary !== undefined
        ? JSON.stringify(patch.buildSummary)
        : JSON.stringify(current.buildSummary),
    ],
  )
  return res.rows[0] ? mapRow(res.rows[0]) : null
}


export async function claimAiBuildSession(id: string): Promise<AiBuilderSession | null> {
  await ensureTable()
  const pool = await requirePool()
  const res = await pool.query(
    `UPDATE platform_commercial.ai_build_sessions
     SET status = 'building', updated_at = now()
     WHERE id = $1 AND status NOT IN ('building', 'delivered')
     RETURNING *`,
    [id],
  )
  return res.rows[0] ? mapRow(res.rows[0]) : null
}

export async function deleteAiBuildSession(id: string): Promise<boolean> {
  await ensureTable()
  const pool = await requirePool()
  const res = await pool.query(`DELETE FROM platform_commercial.ai_build_sessions WHERE id = $1`, [id])
  return (res.rowCount || 0) > 0
}
