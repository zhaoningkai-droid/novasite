import { videoCompanyBudgetCny } from './budget-policy'
import { randomUUID } from 'node:crypto'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import {
  getRecommendedDurationForStyle,
  getDefaultAudioSpec,
  getDefaultCreativeBrief,
  getDefaultImageAIConfig,
  getDefaultStyleSpec,
} from './presets'
import type {
  VideoAudioSpec,
  VideoBgmTrack,
  VideoCreativeBrief,
  VideoDeliverables,
  VideoImageAIConfig,
  VideoManifestV1,
  VideoProjectRecord,
  VideoProjectStatus,
  VideoQueuedAction,
  VideoSavedPreset,
  VideoShotSpec,
  VideoStyleSpec,
  VideoTenantSettings,
} from './types'

type Pool = Pick<PostgresAdapter['pool'], 'query' | 'connect'>

export class VideoDomainError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 422,
  ) {
    super(message)
  }
}

function mergeCreativeBrief(raw: unknown): VideoCreativeBrief {
  const base = getDefaultCreativeBrief()
  if (!raw || typeof raw !== 'object') return base
  return { ...base, ...(raw as Partial<VideoCreativeBrief>) }
}

function mergeStyleSpec(raw: unknown, fallback?: VideoStyleSpec): VideoStyleSpec {
  const base = fallback ? structuredClone(fallback) : getDefaultStyleSpec()
  if (!raw || typeof raw !== 'object') return base
  const merged = { ...base, ...(raw as Partial<VideoStyleSpec>) }
  if (merged.presetId === 'documentary') {
    merged.presetId = 'feed_stream'
  }
  return merged
}

function mergeAudioSpec(raw: unknown, fallback?: VideoAudioSpec): VideoAudioSpec {
  const base = fallback ? structuredClone(fallback) : getDefaultAudioSpec()
  if (!raw || typeof raw !== 'object') return base
  return { ...base, ...(raw as Partial<VideoAudioSpec>) }
}

function mergeImageAIConfig(raw: unknown, allowPaidFallbackCol = false): VideoImageAIConfig {
  const base = getDefaultImageAIConfig()
  base.allowPaidFallback = allowPaidFallbackCol
  if (!raw || typeof raw !== 'object') return base
  const merged = { ...base, ...(raw as Partial<VideoImageAIConfig>) }
  if (merged.defaultProvider !== 'hf_flux_free' && merged.defaultProvider !== 'gemini_nano_banana') {
    merged.defaultProvider = 'hf_flux_free'
  }
  return merged
}

function mapProjectRow(row: Record<string, unknown>): VideoProjectRecord {
  const manifest = ((row.manifest as Partial<VideoManifestV1>) || {})
  return {
    id: String(row.id),
    tenantId: Number(row.tenant_id),
    jobCode: String(row.job_code),
    title: String(row.title || ''),
    shortTitle: String(row.short_title || ''),
    topicPrompt: String(row.topic_prompt || ''),
    targetAudience: String(row.target_audience || ''),
    productIds: Array.isArray(row.product_ids) ? (row.product_ids as number[]) : [],
    uploadedMediaIds: Array.isArray(row.uploaded_media_ids) ? (row.uploaded_media_ids as number[]) : [],
    status: String(row.status) as VideoProjectStatus,
    queuedAction: row.queued_action ? (String(row.queued_action) as VideoQueuedAction) : null,
    forceShotId: row.force_shot_id ? String(row.force_shot_id) : null,
    revision: Number(row.revision || 1),
    approvedRevision: row.approved_revision != null ? Number(row.approved_revision) : null,
    approvedBy: row.approved_by != null ? Number(row.approved_by) : null,
    approvedAt: row.approved_at ? new Date(String(row.approved_at)).toISOString() : null,
    maxBudgetCny: Number(row.max_budget_cny || 0),
    spentCny: Number(row.spent_cny || 0),
    allowPaidImages: Boolean(row.allow_paid_images),
    requireStoryboardReview: Boolean(row.require_storyboard_review),
    requireFinalReview: Boolean(row.require_final_review),
    creativeBrief: mergeCreativeBrief(
      Object.keys((row.creative_brief as object) || {}).length
        ? row.creative_brief
        : manifest.creativeBrief,
    ),
    styleSpec: mergeStyleSpec(
      Object.keys((row.style_spec as object) || {}).length ? row.style_spec : manifest.styleSpec,
    ),
    audioSpec: mergeAudioSpec(
      Object.keys((row.audio_spec as object) || {}).length ? row.audio_spec : manifest.audioSpec,
    ),
    manifest,
    workflowState: (row.workflow_state as Record<string, unknown>) || {},
    deliverables: (row.deliverables as VideoDeliverables) || {},
    workerNode: row.worker_node ? String(row.worker_node) : null,
    lastError: row.last_error ? String(row.last_error) : null,
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  }
}

/**
 * 租户隔离的视频项目与配置存储（所有 SQL 强制绑定 tenant_id）
 */
export function createVideoTenantStore(pool: Pool, tenantId: number, actorId: number) {
  let budgetPromise: Promise<number> | undefined
  const budgetLimit = () => {
    budgetPromise ??= pool.query('SELECT slug FROM public.tenants WHERE id = $1', [tenantId])
      .then((result) => videoCompanyBudgetCny(String(result.rows[0]?.slug || '')))
    return budgetPromise
  }
  const mapProject = async (row: Record<string, unknown>): Promise<VideoProjectRecord> => ({
    ...mapProjectRow(row), maxBudgetCny: await budgetLimit(),
  })
  return {
    async getSettings(): Promise<VideoTenantSettings> {
      const companyBudget = await budgetLimit()
      const res = await pool.query(
        `SELECT * FROM platform_video.tenant_settings WHERE tenant_id = $1`,
        [tenantId],
      )
      const row = res.rows[0]
      if (!row) {
        return {
          tenantId,
          sourceDir: '',
          verifiedFacts: [],
          defaultMaxBudgetCny: companyBudget,
          allowPaidImageFallback: false,
          defaultStyleSpec: getDefaultStyleSpec(),
          defaultAudioSpec: getDefaultAudioSpec(),
          imageAIConfig: getDefaultImageAIConfig(),
          savedPresets: [],
          customBgmTracks: [],
          catalogSummary: {},
          updatedAt: new Date().toISOString(),
        }
      }
      const allowPaid = Boolean(row.allow_paid_image_fallback)
      return {
        tenantId,
        sourceDir: String(row.source_dir || ''),
        verifiedFacts: Array.isArray(row.verified_facts) ? (row.verified_facts as string[]) : [],
        defaultMaxBudgetCny: companyBudget,
        allowPaidImageFallback: allowPaid,
        defaultStyleSpec: mergeStyleSpec(row.default_style_spec),
        defaultAudioSpec: mergeAudioSpec(row.default_audio_spec),
        imageAIConfig: mergeImageAIConfig(row.image_ai_config, allowPaid),
        savedPresets: Array.isArray(row.saved_presets) ? (row.saved_presets as VideoSavedPreset[]) : [],
        customBgmTracks: Array.isArray(row.custom_bgm_tracks)
          ? (row.custom_bgm_tracks as VideoBgmTrack[])
          : [],
        catalogSummary: (row.catalog_snapshot as VideoTenantSettings['catalogSummary']) || {},
        updatedAt: new Date(String(row.updated_at)).toISOString(),
      }
    },

    async saveSettings(input: {
      sourceDir?: string
      verifiedFacts?: string[]
      defaultMaxBudgetCny?: number
      allowPaidImageFallback?: boolean
      defaultStyleSpec?: Partial<VideoStyleSpec>
      defaultAudioSpec?: Partial<VideoAudioSpec>
      imageAIConfig?: Partial<VideoImageAIConfig>
      savedPresets?: VideoSavedPreset[]
      customBgmTracks?: VideoBgmTrack[]
    }): Promise<VideoTenantSettings> {
      const current = await this.getSettings()
      const sourceDir = input.sourceDir !== undefined ? input.sourceDir.trim() : current.sourceDir
      const verifiedFacts =
        input.verifiedFacts !== undefined
          ? input.verifiedFacts.map((s) => String(s).trim()).filter(Boolean)
          : current.verifiedFacts
      const defaultMaxBudgetCny = await budgetLimit()

      const imageAIConfig = input.imageAIConfig
        ? { ...current.imageAIConfig, ...input.imageAIConfig }
        : current.imageAIConfig

      const allowPaidImageFallback =
        input.allowPaidImageFallback !== undefined
          ? Boolean(input.allowPaidImageFallback)
          : input.imageAIConfig?.allowPaidFallback !== undefined
            ? Boolean(input.imageAIConfig.allowPaidFallback)
            : current.allowPaidImageFallback
      imageAIConfig.allowPaidFallback = allowPaidImageFallback

      const defaultStyleSpec = input.defaultStyleSpec
        ? { ...current.defaultStyleSpec, ...input.defaultStyleSpec }
        : current.defaultStyleSpec
      const defaultAudioSpec = input.defaultAudioSpec
        ? { ...current.defaultAudioSpec, ...input.defaultAudioSpec }
        : current.defaultAudioSpec
      const savedPresets = input.savedPresets !== undefined ? input.savedPresets : current.savedPresets
      const customBgmTracks =
        input.customBgmTracks !== undefined ? input.customBgmTracks : current.customBgmTracks

      await pool.query(
        `INSERT INTO platform_video.tenant_settings (
           tenant_id, source_dir, verified_facts, default_max_budget_cny, allow_paid_image_fallback,
           default_style_spec, default_audio_spec, image_ai_config, saved_presets, custom_bgm_tracks,
           updated_by, updated_at
         ) VALUES ($1, $2, $3::jsonb, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb, $11, now())
         ON CONFLICT (tenant_id) DO UPDATE SET
           source_dir = EXCLUDED.source_dir,
           verified_facts = EXCLUDED.verified_facts,
           default_max_budget_cny = EXCLUDED.default_max_budget_cny,
           allow_paid_image_fallback = EXCLUDED.allow_paid_image_fallback,
           default_style_spec = EXCLUDED.default_style_spec,
           default_audio_spec = EXCLUDED.default_audio_spec,
           image_ai_config = EXCLUDED.image_ai_config,
           saved_presets = EXCLUDED.saved_presets,
           custom_bgm_tracks = EXCLUDED.custom_bgm_tracks,
           updated_by = EXCLUDED.updated_by,
           updated_at = now()`,
        [
          tenantId,
          sourceDir,
          JSON.stringify(verifiedFacts),
          defaultMaxBudgetCny,
          allowPaidImageFallback,
          JSON.stringify(defaultStyleSpec),
          JSON.stringify(defaultAudioSpec),
          JSON.stringify(imageAIConfig),
          JSON.stringify(savedPresets),
          JSON.stringify(customBgmTracks),
          actorId,
        ],
      )
      return this.getSettings()
    },

    async listProjects(query = '', status = '', opts?: { lite?: boolean }): Promise<VideoProjectRecord[]> {
      const params: unknown[] = [tenantId]
      const conds = ['tenant_id = $1']
      if (query.trim()) {
        params.push(`%${query.trim()}%`)
        conds.push(
          `(title ILIKE $${params.length} OR short_title ILIKE $${params.length} OR topic_prompt ILIKE $${params.length} OR job_code ILIKE $${params.length})`,
        )
      }
      if (status.trim()) {
        params.push(status.trim())
        conds.push(`status = $${params.length}`)
      }
      const res = await pool.query(
        `SELECT * FROM platform_video.projects WHERE ${conds.join(' AND ')} ORDER BY updated_at DESC, id DESC LIMIT 100`,
        params,
      )
      const mapped = await Promise.all(res.rows.map(mapProject))
      if (!opts?.lite) return mapped
      return mapped.map((p) => {
        const rawWf = (p.workflowState || {}) as Record<string, unknown>
        const rawSteps = (rawWf.steps as Record<string, Record<string, unknown>> | undefined) || {}
        const slimSteps: Record<string, unknown> = {}
        for (const [k, st] of Object.entries(rawSteps)) {
          slimSteps[k] = {
            title: st?.title,
            status: st?.status,
            summary: st?.summary,
            duration_sec: st?.duration_sec,
          }
        }
        return {
          ...p,
          workflowState: {
            status: rawWf.status,
            cost_summary: rawWf.cost_summary,
            steps: slimSteps,
          },
        }
      })
    },

    async getProject(id: string): Promise<VideoProjectRecord | null> {
      const res = await pool.query(
        `SELECT * FROM platform_video.projects WHERE tenant_id = $1 AND id = $2::uuid`,
        [tenantId, id],
      )
      return res.rows[0] ? mapProject(res.rows[0]) : null
    },

    async createProject(input: {
      title?: string
      topicPrompt: string
      targetAudience?: string
      productIds?: number[]
      uploadedMediaIds?: number[]
      maxBudgetCny?: number
      allowPaidImages?: boolean
      requireStoryboardReview?: boolean
      requireFinalReview?: boolean
      initialAction?: 'run' | 'plan_only'
      creativeBrief?: Partial<VideoCreativeBrief>
      styleSpec?: Partial<VideoStyleSpec>
      audioSpec?: Partial<VideoAudioSpec>
    }): Promise<VideoProjectRecord> {
      const topicPrompt = String(input.topicPrompt || '').trim()
      if (!topicPrompt) throw new VideoDomainError('TOPIC_REQUIRED', '请输入视频主题或核心表达方向。')

      const settings = await this.getSettings()
      const id = randomUUID()
      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '')
      const jobCode = `vid-${dateStr}-${id.slice(0, 6)}`
      const title = String(input.title || topicPrompt).trim().slice(0, 180)
      const targetAudience = String(input.targetAudience || '目标行业采购商与终端业主').trim().slice(0, 180)
      const maxBudgetCny = await budgetLimit()
      const allowPaidImages =
        input.allowPaidImages !== undefined ? Boolean(input.allowPaidImages) : settings.allowPaidImageFallback

      const initialAction: VideoQueuedAction = input.initialAction === 'plan_only' ? 'plan_only' : 'run'
      const requireStoryboardReview =
        initialAction === 'plan_only' ? true : Boolean(input.requireStoryboardReview)
      const requireFinalReview = input.requireFinalReview !== undefined ? Boolean(input.requireFinalReview) : true

      const creativeBrief = mergeCreativeBrief(input.creativeBrief)
      const styleSpec = mergeStyleSpec(input.styleSpec, settings.defaultStyleSpec)
      creativeBrief.durationMode = 'auto'
      creativeBrief.targetDurationSec = getRecommendedDurationForStyle(styleSpec)
      const audioSpec = mergeAudioSpec(input.audioSpec, settings.defaultAudioSpec)
      // Creation presets only override music; voice selection belongs to this company.
      audioSpec.ttsProvider = settings.defaultAudioSpec.ttsProvider || 'edge_tts'
      audioSpec.geminiTtsVoice = settings.defaultAudioSpec.geminiTtsVoice || 'Kore'
      audioSpec.ttsVoice = settings.defaultAudioSpec.ttsVoice
      audioSpec.ttsRate = settings.defaultAudioSpec.ttsRate

      const res = await pool.query(
        `INSERT INTO platform_video.projects (
          id, tenant_id, job_code, title, topic_prompt, target_audience,
          product_ids, uploaded_media_ids, status, queued_action,
          max_budget_cny, allow_paid_images, require_storyboard_review, require_final_review,
          creative_brief, style_spec, audio_spec,
          created_by, updated_by
        ) VALUES (
          $1::uuid, $2, $3, $4, $5, $6,
          $7::jsonb, $8::jsonb, 'queued', $9,
          $10, $11, $12, $13,
          $14::jsonb, $15::jsonb, $16::jsonb,
          $17, $17
        ) RETURNING *`,
        [
          id,
          tenantId,
          jobCode,
          title,
          topicPrompt,
          targetAudience,
          JSON.stringify(input.productIds || []),
          JSON.stringify(input.uploadedMediaIds || []),
          initialAction,
          maxBudgetCny,
          allowPaidImages,
          requireStoryboardReview,
          requireFinalReview,
          JSON.stringify(creativeBrief),
          JSON.stringify(styleSpec),
          JSON.stringify(audioSpec),
          actorId,
        ],
      )
      return mapProject(res.rows[0])
    },

    async updateShotAndQueue(
      id: string,
      patch: {
        shortTitle?: string
        publishSummary?: string
        coverHeadlineTop?: string
        coverHeadlineMain?: string
        coverSubTag?: string
        creativeBrief?: Partial<VideoCreativeBrief>
        styleSpec?: Partial<VideoStyleSpec>
        audioSpec?: Partial<VideoAudioSpec>
        shotId?: string
        narrationText?: string
        highlightKeywords?: string[]
        sectionTag?: string
        sourceKind?: 'real_video' | 'ai_image'
        assetId?: string
        resolvedRealAsset?: VideoShotSpec['realAsset']
        trimStartSec?: number
        aiPrompt?: string
        aiAfterPrompt?: string
        referenceImagePath?: string
        customVoicePath?: string
        uploadedMediaIds?: number[]
        autoRun?: boolean
        actionOverride?: VideoQueuedAction
      },
    ): Promise<VideoProjectRecord> {
      const existing = await this.getProject(id)
      if (!existing) throw new VideoDomainError('NOT_FOUND', '未找到当前企业的视频任务。', 404)
      if (existing.status === 'running') {
        throw new VideoDomainError(
          'JOB_RUNNING',
          '任务正在后台处理中，请等待当前步骤完成或先点击取消后再编辑。',
          409,
        )
      }

      const manifest = structuredClone(existing.manifest || {}) as VideoManifestV1
      const nextRev = existing.revision + 1
      manifest.revision = nextRev
      manifest.updatedAt = new Date().toISOString()

      const nextCreativeBrief = patch.creativeBrief
        ? { ...existing.creativeBrief, ...patch.creativeBrief }
        : existing.creativeBrief
      const nextStyleSpec = patch.styleSpec
        ? mergeStyleSpec(patch.styleSpec, existing.styleSpec)
        : existing.styleSpec
      if (existing.styleSpec?.studioVersion !== undefined && patch.styleSpec?.studioVersion === undefined) {
        nextStyleSpec.studioVersion = existing.styleSpec.studioVersion
      }
      const nextAudioSpec = patch.audioSpec
        ? { ...existing.audioSpec, ...patch.audioSpec }
        : existing.audioSpec

      manifest.creativeBrief = nextCreativeBrief
      manifest.styleSpec = nextStyleSpec
      manifest.audioSpec = nextAudioSpec

      if (patch.styleSpec && manifest.outputSpec) {
        manifest.outputSpec.transitionFrames =
          nextStyleSpec.transitionType === 'cut' ? 0 : Number(nextStyleSpec.transitionFrames ?? 12)
        if (manifest.company) {
          manifest.company.brandIntroOnly = Boolean(nextStyleSpec.showBrandBadge)
        }
      }

      let shortTitle = existing.shortTitle
      if (patch.shortTitle !== undefined) {
        shortTitle = patch.shortTitle.replace(/[？?！!]+/g, '').trim()
        if (manifest.topic) manifest.topic.shortTitle = shortTitle
      }
      if (patch.publishSummary !== undefined && manifest.topic) {
        manifest.topic.publishSummary = patch.publishSummary.trim()
      }
      if (manifest.outputSpec?.cover) {
        if (patch.coverHeadlineTop !== undefined) {
          manifest.outputSpec.cover.headlineTop = patch.coverHeadlineTop.trim()
        }
        if (patch.coverHeadlineMain !== undefined) {
          manifest.outputSpec.cover.headlineMain = patch.coverHeadlineMain.trim()
        }
        if (patch.coverSubTag !== undefined) {
          manifest.outputSpec.cover.subTag = patch.coverSubTag.trim()
        }
      }

      let forceShotId: string | null = null
      if (patch.shotId && Array.isArray(manifest.shots)) {
        const shot = manifest.shots.find((s: VideoShotSpec) => s.shotId === patch.shotId)
        if (!shot) throw new VideoDomainError('SHOT_NOT_FOUND', `未找到分镜 ${patch.shotId}。`, 404)
        if (patch.narrationText !== undefined) shot.narrationText = patch.narrationText.trim()
        if (patch.sectionTag !== undefined) shot.sectionTag = patch.sectionTag.trim()
        if (patch.highlightKeywords !== undefined) {
          shot.highlightKeywords = patch.highlightKeywords.map((k) => k.trim()).filter(Boolean)
        }
        if (patch.customVoicePath !== undefined) {
          shot.customVoicePath = patch.customVoicePath
        }

        if (patch.resolvedRealAsset) {
          shot.sourceKind = 'real_video'
          shot.realAsset = {
            ...patch.resolvedRealAsset,
            ...(patch.trimStartSec !== undefined
              ? { trimStartSec: Math.max(0, Number(patch.trimStartSec)) }
              : {}),
          }
        } else if (patch.assetId && patch.assetId !== shot.realAsset?.assetId) {
          const settings = await this.getSettings()
          const catItem = (settings.catalogSummary.items || []).find((it) => it.asset_id === patch.assetId)
          if (catItem) {
            shot.sourceKind = 'real_video'
            const [cStart, cEnd] = catItem.clean_window_sec
            const baseDir = settings.sourceDir.replace(/\/+$/, '')
            shot.realAsset = {
              assetId: catItem.asset_id,
              readOnlyPath: baseDir ? `${baseDir}/${catItem.rel_path}` : catItem.rel_path,
              trimStartSec: patch.trimStartSec !== undefined ? Number(patch.trimStartSec) : cStart,
              trimDurationSec: Math.max(1.5, Number((cEnd - cStart).toFixed(2))),
              playbackRate: 1.0,
              isHdr: true,
              orientation: catItem.orientation,
            }
          }
        } else if (patch.trimStartSec !== undefined && shot.realAsset) {
          shot.realAsset.trimStartSec = Math.max(0, Number(patch.trimStartSec))
        }

        if (patch.sourceKind === 'ai_image' && shot.sourceKind === 'real_video') {
          shot.sourceKind = 'ai_image'
          shot.aiImage = shot.aiImage || {
            provider: 'auto_router',
            role: 'architectural_context',
            prompt: patch.aiPrompt || `9:16竖屏写实摄影，自然光影，${shot.narrationText}，严禁文字与水印`,
            fileName: `${shot.shotId}_scene.png`,
            colorMatch: 'jiangnan_cyan_brick',
          }
          shot.localMotion = shot.localMotion || {
            engine: nextStyleSpec.imageMotionEffect,
            cameraMove: 'push_in',
            intensity: nextStyleSpec.parallaxIntensity,
            sunlightSweep: true,
          }
        }

        if (shot.aiImage) {
          if (patch.aiPrompt !== undefined) shot.aiImage.prompt = patch.aiPrompt.trim()
          if (patch.aiAfterPrompt !== undefined) shot.aiImage.afterPrompt = patch.aiAfterPrompt.trim()
          if (patch.referenceImagePath !== undefined) {
            shot.aiImage.referenceImagePath = patch.referenceImagePath.trim()
          }
        }
        forceShotId = shot.shotId
      }

      const uploadedMediaIds =
        patch.uploadedMediaIds !== undefined ? patch.uploadedMediaIds : existing.uploadedMediaIds
      const nextStatus: VideoProjectStatus = patch.autoRun
        ? 'queued'
        : existing.status === 'approved'
          ? 'waiting_final_review'
          : existing.status
      const nextAction: VideoQueuedAction | null = patch.autoRun
        ? patch.actionOverride || 'run'
        : existing.queuedAction

      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const res = await client.query(
          `UPDATE platform_video.projects SET
             short_title = $3,
             uploaded_media_ids = $4::jsonb,
             revision = $5,
             creative_brief = $6::jsonb,
             style_spec = $7::jsonb,
             audio_spec = $8::jsonb,
             manifest = $9::jsonb,
             status = $10,
             queued_action = $11,
             force_shot_id = $12,
             last_error = NULL,
             updated_by = $13,
             updated_at = now()
           WHERE tenant_id = $1 AND id = $2::uuid
           RETURNING *`,
          [
            tenantId,
            id,
            shortTitle,
            JSON.stringify(uploadedMediaIds),
            nextRev,
            JSON.stringify(nextCreativeBrief),
            JSON.stringify(nextStyleSpec),
            JSON.stringify(nextAudioSpec),
            JSON.stringify(manifest),
            nextStatus,
            nextAction,
            forceShotId,
            actorId,
          ],
        )
        await client.query(
          `INSERT INTO platform_video.project_revisions (tenant_id, project_id, revision, manifest, note, actor_id)
           VALUES ($1, $2::uuid, $3, $4::jsonb, $5, $6)
           ON CONFLICT (tenant_id, project_id, revision) DO NOTHING`,
          [
            tenantId,
            id,
            nextRev,
            JSON.stringify(manifest),
            `更新配置/分镜 ${forceShotId || nextAction || '全局'}`,
            actorId,
          ],
        )
        await client.query('COMMIT')
        return mapProject(res.rows[0])
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {})
        throw err
      } finally {
        client.release()
      }
    },

    async deleteProject(id: string): Promise<{ id: string; jobCode: string } | null> {
      const existing = await this.getProject(id)
      if (!existing) return null
      if (existing.status === 'running') {
        throw new VideoDomainError('JOB_RUNNING', '任务正在后台处理中，请先取消后再删除。', 409)
      }
      const res = await pool.query(
        `DELETE FROM platform_video.projects WHERE tenant_id = $1 AND id = $2::uuid RETURNING id, job_code`,
        [tenantId, id],
      )
      if (!res.rows[0]) return null
      return { id: String(res.rows[0].id), jobCode: String(res.rows[0].job_code || '') }
    },

    async enqueueAction(
      id: string,
      action: VideoQueuedAction,
      options?: { allowPaidImages?: boolean; maxBudgetCny?: number; forceShotId?: string | null },
    ): Promise<VideoProjectRecord> {
      const existing = await this.getProject(id)
      if (!existing) throw new VideoDomainError('NOT_FOUND', '未找到当前企业的视频任务。', 404)

      const allowPaid =
        options?.allowPaidImages !== undefined ? Boolean(options.allowPaidImages) : existing.allowPaidImages
      const maxBudget = await budgetLimit()

      const res = await pool.query(
        `UPDATE platform_video.projects SET
           status = 'queued',
           queued_action = $3,
           force_shot_id = $4,
           allow_paid_images = $5,
           max_budget_cny = $6,
           lease_owner = NULL,
           lease_until = NULL,
           last_error = NULL,
           updated_by = $7,
           updated_at = now()
         WHERE tenant_id = $1 AND id = $2::uuid
         RETURNING *`,
        [tenantId, id, action, options?.forceShotId ?? null, allowPaid, maxBudget, actorId],
      )
      return mapProject(res.rows[0])
    },

    async cancelProject(id: string): Promise<VideoProjectRecord> {
      const res = await pool.query(
        `UPDATE platform_video.projects SET
           status = 'cancelled',
           queued_action = NULL,
           lease_owner = NULL,
           lease_until = NULL,
           updated_by = $3,
           updated_at = now()
         WHERE tenant_id = $1 AND id = $2::uuid
         RETURNING *`,
        [tenantId, id, actorId],
      )
      if (!res.rows[0]) throw new VideoDomainError('NOT_FOUND', '未找到当前企业的视频任务。', 404)
      return mapProject(res.rows[0])
    },

    async approveProject(id: string, stage: 'storyboard' | 'final'): Promise<VideoProjectRecord> {
      const existing = await this.getProject(id)
      if (!existing) throw new VideoDomainError('NOT_FOUND', '未找到当前企业的视频任务。', 404)

      if (stage === 'storyboard') {
        const wf = structuredClone(existing.workflowState || {}) as Record<string, unknown>
        const approvals = (wf.approvals as Record<string, unknown>) || {}
        approvals.storyboard_approved_revision = existing.revision
        wf.approvals = approvals
        const res = await pool.query(
          `UPDATE platform_video.projects SET
             workflow_state = $3::jsonb,
             status = 'queued',
             queued_action = 'resume',
             updated_by = $4,
             updated_at = now()
           WHERE tenant_id = $1 AND id = $2::uuid
           RETURNING *`,
          [tenantId, id, JSON.stringify(wf), actorId],
        )
        return mapProject(res.rows[0])
      }

      const res = await pool.query(
        `UPDATE platform_video.projects SET
           status = 'approved',
           approved_revision = revision,
           approved_by = $3,
           approved_at = now(),
           updated_by = $3,
           updated_at = now()
         WHERE tenant_id = $1 AND id = $2::uuid
         RETURNING *`,
        [tenantId, id, actorId],
      )
      return mapProject(res.rows[0])
    },
  }
}

/**
 * Worker 专用租约队列操作
 */
export function createVideoWorkerQueue(pool: Pool) {
  return {
    async claimNext(workerNode: string) {
      const client = await pool.connect()
      const leaseOwner = randomUUID()
      try {
        await client.query('BEGIN')
        await client.query('SELECT pg_advisory_xact_lock(57401, 0)')

        await client.query(
          `UPDATE platform_video.projects SET
             status = 'failed',
             last_error = 'Worker 心跳租约超时中断，已保留现场缓存；请核查后点击继续(Resume)。',
             lease_owner = NULL,
             lease_until = NULL,
             updated_at = now()
           WHERE status = 'running' AND lease_until <= clock_timestamp()`,
        )

        const claimed = await client.query(
          `WITH candidate AS (
             SELECT p.id
             FROM platform_video.projects p
             WHERE p.status = 'queued'
               AND NOT EXISTS (
                 SELECT 1 FROM platform_video.projects r
                 WHERE r.tenant_id = p.tenant_id AND r.status = 'running'
               )
             ORDER BY p.updated_at ASC, p.id ASC
             FOR UPDATE SKIP LOCKED
             LIMIT 1
           )
           UPDATE platform_video.projects p SET
             status = 'running',
             lease_owner = $1,
             lease_until = clock_timestamp() + interval '180 seconds',
             worker_node = $2,
             updated_at = now()
           FROM candidate c
           WHERE p.id = c.id
           RETURNING p.*`,
          [leaseOwner, workerNode],
        )

        if (!claimed.rows[0]) {
          await client.query('COMMIT')
          return null
        }

        const project = mapProjectRow(claimed.rows[0])
        const tenantRes = await client.query(
          `SELECT id, slug, name FROM public.tenants WHERE id = $1`,
          [project.tenantId],
        )
        const settingsRes = await client.query(
          `SELECT * FROM platform_video.tenant_settings WHERE tenant_id = $1`,
          [project.tenantId],
        )
        await client.query('COMMIT')

        const tenant = tenantRes.rows[0] || {
          id: project.tenantId,
          slug: `tenant-${project.tenantId}`,
          name: '',
        }
        project.maxBudgetCny = videoCompanyBudgetCny(String(tenant.slug))
        const settings = settingsRes.rows[0] || {}
        const allowPaid = Boolean(settings.allow_paid_image_fallback)

        return {
          leaseOwner,
          project,
          tenant: {
            id: Number(tenant.id),
            slug: String(tenant.slug),
            name: String(tenant.name),
          },
          tenantSettings: {
            sourceDir: String(settings.source_dir || ''),
            verifiedFacts: Array.isArray(settings.verified_facts)
              ? (settings.verified_facts as string[])
              : [],
            imageAIConfig: mergeImageAIConfig(settings.image_ai_config, allowPaid),
          },
        }
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {})
        throw err
      } finally {
        client.release()
      }
    },

    async deleteProject(id: string): Promise<{ id: string; jobCode: string } | null> {
      const existing = await this.getProject(id)
      if (!existing) return null
      if (existing.status === 'running') {
        throw new VideoDomainError('JOB_RUNNING', '任务正在后台处理中，请先取消后再删除。', 409)
      }
      const res = await pool.query(
        `DELETE FROM platform_video.projects WHERE tenant_id = $1 AND id = $2::uuid RETURNING id, job_code`,
        [tenantId, id],
      )
      if (!res.rows[0]) return null
      return { id: String(res.rows[0].id), jobCode: String(res.rows[0].job_code || '') }
    },

    async heartbeat(
      projectId: string,
      leaseOwner: string,
      progressPatch?: {
        workflowState?: Record<string, unknown>
        manifest?: Record<string, unknown>
        spentCny?: number
      },
    ) {
      const sets = [`lease_until = clock_timestamp() + interval '180 seconds'`, `updated_at = now()`]
      const vals: unknown[] = [projectId, leaseOwner]
      if (progressPatch?.workflowState) {
        vals.push(JSON.stringify(progressPatch.workflowState))
        sets.push(`workflow_state = $${vals.length}::jsonb`)
      }
      if (progressPatch?.manifest) {
        vals.push(JSON.stringify(progressPatch.manifest))
        sets.push(`manifest = $${vals.length}::jsonb`)
      }
      if (progressPatch?.spentCny !== undefined) {
        vals.push(Number(progressPatch.spentCny))
        sets.push(`spent_cny = $${vals.length}`)
      }
      const res = await pool.query(
        `UPDATE platform_video.projects SET ${sets.join(', ')}
         WHERE id = $1::uuid AND lease_owner = $2 AND status = 'running' AND lease_until > clock_timestamp()
         RETURNING id, status`,
        vals,
      )
      return res.rowCount === 1
    },

    async finish(
      projectId: string,
      leaseOwner: string,
      outcome: {
        finalStatus: VideoProjectStatus
        shortTitle?: string
        revision?: number
        manifest?: Record<string, unknown>
        workflowState?: Record<string, unknown>
        deliverables?: VideoDeliverables
        spentCny?: number
        lastError?: string | null
        catalogSnapshot?: Record<string, unknown>
      },
    ) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const check = await client.query(
          `SELECT tenant_id, revision, created_by FROM platform_video.projects
           WHERE id = $1::uuid AND lease_owner = $2 AND status = 'running' FOR UPDATE`,
          [projectId, leaseOwner],
        )
        const row = check.rows[0]
        if (!row) {
          throw new VideoDomainError('LEASE_LOST', 'Worker 租约已失效或任务已被取消，拒绝覆盖结果。', 409)
        }
        const tenantId = Number(row.tenant_id)
        const nextRev = outcome.revision || Number(row.revision || 1)

        const updated = await client.query(
          `UPDATE platform_video.projects SET
             status = $3,
             queued_action = NULL,
             force_shot_id = NULL,
             short_title = COALESCE(NULLIF($4, ''), short_title),
             revision = $5,
             manifest = COALESCE($6::jsonb, manifest),
             workflow_state = COALESCE($7::jsonb, workflow_state),
             deliverables = COALESCE($8::jsonb, deliverables),
             spent_cny = COALESCE($9, spent_cny),
             last_error = $10,
             lease_owner = NULL,
             lease_until = NULL,
             updated_at = now()
           WHERE id = $1::uuid AND lease_owner = $2
           RETURNING *`,
          [
            projectId,
            leaseOwner,
            outcome.finalStatus,
            outcome.shortTitle || '',
            nextRev,
            outcome.manifest ? JSON.stringify(outcome.manifest) : null,
            outcome.workflowState ? JSON.stringify(outcome.workflowState) : null,
            outcome.deliverables ? JSON.stringify(outcome.deliverables) : null,
            outcome.spentCny !== undefined ? Number(outcome.spentCny) : null,
            outcome.lastError ?? null,
          ],
        )

        if (outcome.manifest) {
          await client.query(
            `INSERT INTO platform_video.project_revisions (tenant_id, project_id, revision, manifest, note, actor_id)
             VALUES ($1, $2::uuid, $3, $4::jsonb, $5, $6)
             ON CONFLICT (tenant_id, project_id, revision) DO UPDATE SET manifest = EXCLUDED.manifest`,
            [
              tenantId,
              projectId,
              nextRev,
              JSON.stringify(outcome.manifest),
              `Worker 执行更新 (${outcome.finalStatus})`,
              Number(row.created_by),
            ],
          )
        }

        if (outcome.catalogSnapshot) {
          await client.query(
            `INSERT INTO platform_video.tenant_settings (tenant_id, catalog_snapshot, updated_at)
             VALUES ($1, $2::jsonb, now())
             ON CONFLICT (tenant_id) DO UPDATE SET catalog_snapshot = EXCLUDED.catalog_snapshot, updated_at = now()`,
            [tenantId, JSON.stringify(outcome.catalogSnapshot)],
          )
        }

        await client.query('COMMIT')
        return mapProjectRow(updated.rows[0])
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {})
        throw err
      } finally {
        client.release()
      }
    },

    async deleteProject(id: string): Promise<{ id: string; jobCode: string } | null> {
      const existing = await this.getProject(id)
      if (!existing) return null
      if (existing.status === 'running') {
        throw new VideoDomainError('JOB_RUNNING', '任务正在后台处理中，请先取消后再删除。', 409)
      }
      const res = await pool.query(
        `DELETE FROM platform_video.projects WHERE tenant_id = $1 AND id = $2::uuid RETURNING id, job_code`,
        [tenantId, id],
      )
      if (!res.rows[0]) return null
      return { id: String(res.rows[0].id), jobCode: String(res.rows[0].job_code || '') }
    },
  }
}
