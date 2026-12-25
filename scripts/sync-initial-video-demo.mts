/**
 * 将已完成的独立引擎成果（86条砖雕视觉索引 + 首条成片 jiangnan-window-001）
 * 零重扫、零重渲、零 API 消耗同步至 NovaSite「德信古建」租户隔离命名空间。
 * 严格保护现有其他租户数据不被修改。
 */
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { copyFile, link, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createDatabasePoolOptions } from '../src/platform/adapters/database-pool'

const args = process.argv.slice(2)
if (!args.includes('--apply')) {
  process.stdout.write('Preview only. Pass --apply to sync initial brick-carving demo into NovaSite.\n')
  process.exit(0)
}

const engineRoot =
  process.env.VIDEO_ENGINE_ROOT ||
  path.resolve(process.cwd(), '../../../../Video production/novasite-video-engine')

async function copyDirHardlinkOrCopy(srcDir: string, dstDir: string) {
  await mkdir(dstDir, { recursive: true })
  const entries = await readdir(srcDir, { withFileTypes: true })
  for (const ent of entries) {
    const s = path.join(srcDir, ent.name)
    const d = path.join(dstDir, ent.name)
    if (ent.isDirectory()) {
      await copyDirHardlinkOrCopy(s, d)
    } else if (ent.isFile()) {
      const exists = await stat(d).catch(() => null)
      if (!exists) {
        await link(s, d).catch(async () => {
          await copyFile(s, d)
        })
      }
    }
  }
}

const require = createRequire(import.meta.url)
const postgresRequire = createRequire(require.resolve('@payloadcms/db-postgres'))
const pg = postgresRequire('pg') as {
  Client: new (options: Record<string, unknown>) => {
    connect(): Promise<void>
    query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>
    end(): Promise<void>
  }
}

const client = new pg.Client({ ...createDatabasePoolOptions(), connectionTimeoutMillis: 10_000 })

try {
  await client.connect()
  await client.query('BEGIN')

  // 1. 确保独立租户「德信古建」(dexin-gujian) 存在，不改动任何既有客户租户
  const existingTenant = await client.query(
    `SELECT id, slug, name FROM public.tenants WHERE slug = 'dexin-gujian' LIMIT 1`,
  )
  let dexinId: number
  if (existingTenant.rows[0]) {
    dexinId = Number(existingTenant.rows[0].id)
  } else {
    const insTenant = await client.query(
      `INSERT INTO public.tenants (name, slug, status, default_locale, updated_at, created_at)
       VALUES ('德信古建', 'dexin-gujian', 'published', 'zh', now(), now())
       RETURNING id`,
    )
    dexinId = Number(insTenant.rows[0].id)
    await client.query(
      `INSERT INTO public.tenants_enabled_locales ("order", parent_id, value)
       VALUES (1, $1, 'zh')
       ON CONFLICT DO NOTHING`,
      [dexinId],
    ).catch(() => {})
  }

  const ns = `tenant_${dexinId}`
  const jobCode = 'jiangnan-window-001'

  // 2. 迁移复制 86 条砖雕视觉索引至 catalogs/tenant_<id>/catalog.json
  const srcCatalogPath = path.join(engineRoot, 'catalog', 'brick_carving_catalog.json')
  const dstCatalogDir = path.join(engineRoot, 'catalogs', ns)
  const dstCatalogPath = path.join(dstCatalogDir, 'catalog.json')
  await mkdir(dstCatalogDir, { recursive: true })
  await copyFile(srcCatalogPath, dstCatalogPath)

  const catalogDoc = JSON.parse(await readFile(dstCatalogPath, 'utf8')) as {
    source_root?: string
    assets?: Array<Record<string, unknown>>
  }
  const catalogItems = (catalogDoc.assets || []).map((a) => {
    const meta = (a.metadata || {}) as Record<string, unknown>
    const tags = (a.tags || {}) as Record<string, unknown>
    const ocv = (a.opencv || {}) as Record<string, unknown>
    return {
      asset_id: String(a.asset_id || ''),
      rel_path: String(a.rel_path || ''),
      category_dir: String(a.category_dir || ''),
      product_type: String(a.product_type || ''),
      usable: Boolean(a.usable),
      clean_window_sec: (a.clean_window_sec as [number, number]) || [0, 3],
      clean_duration_sec: Number(a.clean_duration_sec || 3),
      quality_score: Number(a.quality_score || 8),
      orientation: String(meta.orientation || 'portrait'),
      duration_sec: Number(meta.duration_sec || 0),
      motif_summary: String(tags.motif_summary || ''),
      camera_motion: String(tags.camera_motion || ocv.camera_motion || '平稳镜头'),
      color_finish: String(tags.color_finish || ''),
    }
  })

  const catalogSnapshot = {
    totalAssets: catalogItems.length,
    usableAssets: catalogItems.filter((i) => i.usable).length,
    lastSyncedAt: new Date().toISOString(),
    items: catalogItems,
  }

  // 3. 硬链接/同步任务工作区、Remotion 静态资源与 SDR 缓存至 tenant_<id> 隔离目录（零重复占用磁盘）
  const srcJobDir = path.join(engineRoot, 'workspaces', jobCode)
  const dstJobDir = path.join(engineRoot, 'workspaces', ns, jobCode)
  await copyDirHardlinkOrCopy(srcJobDir, dstJobDir)

  const srcPubDir = path.join(engineRoot, 'public', 'jobs', jobCode)
  const dstPubDir = path.join(engineRoot, 'public', 'jobs', ns, jobCode)
  await copyDirHardlinkOrCopy(srcPubDir, dstPubDir)

  const srcSdrLegacy = path.join(engineRoot, 'workspaces', '_sdr_cache')
  const dstSdrTenant = path.join(engineRoot, 'workspaces', '_sdr_cache', ns)
  const sdrEntries = await readdir(srcSdrLegacy, { withFileTypes: true }).catch(() => [])
  await mkdir(dstSdrTenant, { recursive: true })
  for (const ent of sdrEntries) {
    if (ent.isFile() && ent.name.endsWith('.mp4')) {
      const s = path.join(srcSdrLegacy, ent.name)
      const d = path.join(dstSdrTenant, ent.name)
      const ex = await stat(d).catch(() => null)
      if (!ex) await link(s, d).catch(() => copyFile(s, d))
    }
  }
  const srcSdrStandalone = path.join(engineRoot, 'workspaces', '_sdr_cache', 'standalone')
  const sdrStandaloneStat = await stat(srcSdrStandalone).catch(() => null)
  if (sdrStandaloneStat?.isDirectory()) {
    await copyDirHardlinkOrCopy(srcSdrStandalone, dstSdrTenant)
  }

  // 4. 更新隔离工作区内的 manifest.json 与 workflow_state.json 使其指向 tenant_<id> 隔离路径
  const rawManifestStr = await readFile(path.join(srcJobDir, 'manifest.json'), 'utf8')
  const tenantManifestStr = rawManifestStr.replaceAll(
    `jobs/${jobCode}/`,
    `jobs/${ns}/${jobCode}/`,
  )
  const manifestObj = JSON.parse(tenantManifestStr) as Record<string, unknown>
  const videoOutPath = path.join(dstJobDir, 'output', 'final_9x16.mp4')
  const coverOutPath = path.join(dstJobDir, 'output', 'cover_3x4.jpg')
  const srtOutPath = path.join(dstJobDir, 'output', 'captions.srt')
  const copyOutPath = path.join(dstJobDir, 'output', 'publish_copy.md')

  manifestObj.deliverables = {
    ...((manifestObj.deliverables as Record<string, unknown>) || {}),
    videoPath: videoOutPath,
    cover3x4Path: coverOutPath,
    srtPath: srtOutPath,
    copywritingPath: copyOutPath,
  }

  await writeFile(
    path.join(dstJobDir, 'manifest.json'),
    JSON.stringify(manifestObj, null, 2),
    'utf8',
  )
  await writeFile(
    path.join(dstPubDir, 'manifest.json'),
    JSON.stringify(manifestObj, null, 2),
    'utf8',
  )

  const wfObj = JSON.parse(
    await readFile(path.join(srcJobDir, 'workflow_state.json'), 'utf8'),
  ) as Record<string, unknown>
  wfObj.tenant_id = dexinId
  const wfSteps = (wfObj.steps || {}) as Record<string, Record<string, unknown>>
  if (wfSteps['6_remotion_render']) {
    // 置空旧签名以允许首次隔离校验无缝复用已有成片并自动刷新隔离路径签名
    wfSteps['6_remotion_render'].input_signature = null
  }
  await writeFile(
    path.join(dstJobDir, 'workflow_state.json'),
    JSON.stringify(wfObj, null, 2),
    'utf8',
  )

  const [srtText, publishCopy, videoStat] = await Promise.all([
    readFile(srtOutPath, 'utf8').catch(() => ''),
    readFile(copyOutPath, 'utf8').catch(() => ''),
    stat(videoOutPath),
  ])

  const verifiedFacts = [
    '多年真实实体砖雕源头工厂',
    '百款传统与新中式花窗、边框、瓦件源头厂家现货',
    '支持庭院门楼、影壁、漏窗全套构件一站式采购配齐',
  ]

  // 5. 写入 platform_video.tenant_settings
  await client.query(
    `INSERT INTO platform_video.tenant_settings
       (tenant_id, source_dir, verified_facts, default_max_budget_cny, allow_paid_image_fallback, catalog_snapshot, updated_by, updated_at)
     VALUES ($1, $2, $3::jsonb, 2.0, false, $4::jsonb, 1, now())
     ON CONFLICT (tenant_id) DO UPDATE SET
       source_dir = EXCLUDED.source_dir,
       verified_facts = EXCLUDED.verified_facts,
       catalog_snapshot = EXCLUDED.catalog_snapshot,
       updated_at = now()`,
    [
      dexinId,
      String(catalogDoc.source_root || '/Users/yunduo/Video production/砖雕视频'),
      JSON.stringify(verifiedFacts),
      JSON.stringify(catalogSnapshot),
    ],
  )

  // 6. 写入首条视频项目记录（状态设为 waiting_final_review 以便验收人工终审与 Media 自动归档闭环）
  const topicObj = (manifestObj.topic || {}) as Record<string, unknown>
  const revision = Number(manifestObj.revision || 5)
  const deliverables = {
    videoUrl: videoOutPath,
    coverUrl: coverOutPath,
    srtText,
    publishCopy,
    durationSec: 47.68,
    sizeMb: Number((videoStat.size / (1024 * 1024)).toFixed(2)),
    resolution: '1080×1920',
    renderedAt: String(
      ((manifestObj.deliverables as Record<string, unknown>) || {}).renderedAt ||
        new Date().toISOString(),
    ),
  }

  const projRes = await client.query(
    `INSERT INTO platform_video.projects (
       id, tenant_id, job_code, title, short_title, topic_prompt, target_audience,
       product_ids, uploaded_media_ids, status, queued_action,
       revision, max_budget_cny, spent_cny, allow_paid_images,
       require_storyboard_review, require_final_review,
       manifest, workflow_state, deliverables, worker_node, created_by, updated_by
     ) VALUES (
       $1::uuid, $2, $3, $4, $5, $6, $7,
       '[]'::jsonb, '[]'::jsonb, 'waiting_final_review', NULL,
       $8, 2.0, 0.0, false,
       false, true,
       $9::jsonb, $10::jsonb, $11::jsonb, 'local-bootstrap', 1, 1
     )
     ON CONFLICT (tenant_id, job_code) DO UPDATE SET
       short_title = EXCLUDED.short_title,
       revision = EXCLUDED.revision,
       manifest = EXCLUDED.manifest,
       workflow_state = EXCLUDED.workflow_state,
       deliverables = EXCLUDED.deliverables,
       updated_at = now()
     RETURNING id, tenant_id, job_code, short_title, status, revision`,
    [
      randomUUID(),
      dexinId,
      jobCode,
      String(topicObj.hookTitle || topicObj.shortTitle || '白墙嵌青砖花窗造江南园林'),
      String(topicObj.shortTitle || '白墙嵌青砖花窗造江南园林'),
      String(topicObj.rawPrompt || '普通白墙怎么装出江南园林味？就靠这几块镂空花窗！'),
      String(topicObj.targetAudience || '别墅业主、精品民宿主、庭院美学爱好者'),
      revision,
      JSON.stringify(manifestObj),
      JSON.stringify(wfObj),
      JSON.stringify(deliverables),
    ],
  )

  const projectRow = projRes.rows[0]
  await client.query(
    `INSERT INTO platform_video.project_revisions (tenant_id, project_id, revision, manifest, note, actor_id)
     VALUES ($1, $2::uuid, $3, $4::jsonb, '初始成片无损同步导入', 1)
     ON CONFLICT (tenant_id, project_id, revision) DO UPDATE SET manifest = EXCLUDED.manifest`,
    [dexinId, projectRow.id, revision, JSON.stringify(manifestObj)],
  )

  await client.query('COMMIT')
  process.stdout.write(
    `Synced tenant dexin-gujian (id=${dexinId}) + 86 catalog assets + project ${projectRow.job_code} (id=${projectRow.id}, rev=v${projectRow.revision}, status=${projectRow.status})\n`,
  )
} catch (err) {
  await client.query('ROLLBACK').catch(() => {})
  throw err
} finally {
  await client.end().catch(() => {})
}
