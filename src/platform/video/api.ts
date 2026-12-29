import { execFile, spawn } from 'node:child_process'
import { createHash, timingSafeEqual } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { chmod, mkdir, readdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { promisify } from 'node:util'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import type { PostgresAdapter } from '@payloadcms/db-postgres'

import config from '@payload-config'
import { settingsEditorRoles, workspaceSettingsScope } from '../workspace-settings-api'
import { BUILTIN_BGM_TRACKS } from './presets'
import { callVideoEngineRpc, getVideoEngineRpcSocket } from './engine-rpc'
import { voiceConfigPatch } from './tts-config'
import { readTtsKey } from './tts-secrets'
import { createVideoTenantStore, createVideoWorkerQueue, VideoDomainError } from './store'
import type {
  VideoAudioSpec,
  VideoBgmTrack,
  VideoCatalogItemSummary,
  VideoCreativeBrief,
  VideoDeliverables,
  VideoImageAIConfig,
  VideoImageProviderStatus,
  VideoShotSpec,
  VideoProjectStatus,
  VideoQueuedAction,
  VideoSavedPreset,
  VideoStyleSpec,
  VideoWorkerHealth,
} from './types'

const execFileAsync = promisify(execFile)
const MAX_UPLOAD_VIDEO_BYTES = 1024 * 1024 * 1024 // 1 GB 实拍原片上传上限

function getPrivateVideoStorageRoot(): string {
  return (
    process.env.NOVASITE_VIDEO_STORAGE_ROOT ||
    path.resolve(process.cwd(), '.private', 'video-storage')
  )
}

function getEngineWorkspaceRoot(): string {
  return (
    process.env.VIDEO_ENGINE_ROOT ||
    path.resolve(process.cwd(), '../../../../Video production/novasite-video-engine')
  )
}

function getRuntimeDir(): string {
  return path.resolve(process.cwd(), '.codex-runtime')
}

interface WorkerStatusFilePayload {
  workerNode: string
  pid?: number | null
  state: 'idle' | 'busy'
  activeProjectId?: string | null
  lastSeenAt: string
}

async function recordVideoWorkerHeartbeat(patch: {
  workerNode: string
  pid?: number | null
  state: 'idle' | 'busy'
  activeProjectId?: string | null
}): Promise<void> {
  try {
    const rtDir = getRuntimeDir()
    await mkdir(rtDir, { recursive: true })
    const payload: WorkerStatusFilePayload = {
      workerNode: patch.workerNode,
      pid: patch.pid ?? null,
      state: patch.state,
      activeProjectId: patch.activeProjectId ?? null,
      lastSeenAt: new Date().toISOString(),
    }
    await writeFile(
      path.join(rtDir, 'video-worker-status.json'),
      JSON.stringify(payload, null, 2),
      'utf8',
    )
  } catch {
    // 心跳落盘失败不影响任务主流程
  }
}

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 1) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code
    return code === 'EPERM'
  }
}

async function readRecentWorkerError(logPath: string): Promise<string | null> {
  const raw = await readFile(logPath, 'utf8').catch(() => '')
  if (!raw.trim()) return null
  const lines = raw
    .trim()
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const errLines = lines
    .slice(-25)
    .filter((l) => /error|exception|traceback|异常|失败|告警/i.test(l))
  const chosen = errLines.length ? errLines.slice(-2) : lines.slice(-2)
  return chosen.join(' | ').slice(0, 220) || null
}

export async function getVideoWorkerHealth(): Promise<VideoWorkerHealth> {
  const rtDir = getRuntimeDir()
  const statusPath = path.join(rtDir, 'video-worker-status.json')
  const pidPath = path.join(rtDir, 'video-worker.pid')
  const logPath = path.join(rtDir, 'video-worker.log')

  let statusDoc: WorkerStatusFilePayload | null = null
  const rawStatus = await readFile(statusPath, 'utf8').catch(() => '')
  if (rawStatus) {
    try {
      statusDoc = JSON.parse(rawStatus) as WorkerStatusFilePayload
    } catch {
      statusDoc = null
    }
  }

  const rawPid = (await readFile(pidPath, 'utf8').catch(() => '')).trim()
  const pidFromFile = /^\d+$/.test(rawPid) ? Number(rawPid) : null
  const pidFromStatus =
    typeof statusDoc?.pid === 'number' && Number.isInteger(statusDoc.pid) ? statusDoc.pid : null
  const pid = pidFromFile ?? pidFromStatus
  const pidAlive = pid ? isProcessAlive(pid) : false

  const lastSeenMs = statusDoc?.lastSeenAt ? Date.parse(statusDoc.lastSeenAt) : NaN
  const ageSec = Number.isFinite(lastSeenMs) ? Math.max(0, (Date.now() - lastSeenMs) / 1000) : Infinity

  // 25 秒内收到过 claim/heartbeat 视为健康在线
  if (ageSec <= 25 && statusDoc) {
    const isBusy = statusDoc.state === 'busy' && Boolean(statusDoc.activeProjectId)
    return {
      status: isBusy ? 'busy' : 'online',
      label: isBusy ? 'Worker 处理中' : 'Worker 在线',
      message: isBusy
        ? `节点 ${statusDoc.workerNode} 正在执行视频生产任务`
        : `节点 ${statusDoc.workerNode} 在线待命（${Math.round(ageSec)}秒前心跳）`,
      workerNode: statusDoc.workerNode,
      pid: pid ?? null,
      lastSeenAt: statusDoc.lastSeenAt,
      activeProjectId: statusDoc.activeProjectId ?? null,
      recentError: null,
    }
  }

  // PID 文件存在但进程已意外退出 -> 异常状态
  if (pidFromFile && !pidAlive) {
    const recentError = await readRecentWorkerError(logPath)
    return {
      status: 'error',
      label: 'Worker 异常退出',
      message: `进程 PID ${pidFromFile} 已意外退出，请执行 npm run local:start 一键恢复`,
      workerNode: statusDoc?.workerNode ?? null,
      pid: pidFromFile,
      lastSeenAt: statusDoc?.lastSeenAt ?? null,
      activeProjectId: null,
      recentError,
    }
  }

  // 进程仍在但超过 45 秒未上报心跳 -> 异常卡顿
  if (pidAlive && ageSec > 45) {
    const recentError = await readRecentWorkerError(logPath)
    return {
      status: 'error',
      label: 'Worker 心跳超时',
      message: `进程 PID ${pid} 超过 ${Math.round(ageSec)} 秒未上报心跳，请检查 worker 日志`,
      workerNode: statusDoc?.workerNode ?? null,
      pid,
      lastSeenAt: statusDoc?.lastSeenAt ?? null,
      activeProjectId: statusDoc?.activeProjectId ?? null,
      recentError,
    }
  }

  if (pidAlive) {
    return {
      status: 'online',
      label: 'Worker 启动中',
      message: `进程 PID ${pid} 正在连接 NovaSite 任务队列…`,
      workerNode: statusDoc?.workerNode ?? null,
      pid,
      lastSeenAt: statusDoc?.lastSeenAt ?? null,
      activeProjectId: statusDoc?.activeProjectId ?? null,
      recentError: null,
    }
  }

  return {
    status: 'offline',
    label: 'Worker 离线',
    message: '未检测到本地视频引擎 Worker，请执行 npm run local:start 一键启动',
    workerNode: statusDoc?.workerNode ?? null,
    pid: null,
    lastSeenAt: statusDoc?.lastSeenAt ?? null,
    activeProjectId: null,
    recentError: null,
  }
}

interface RawCatalogAssetEntry {
  asset_id?: string
  rel_path?: string
  category_dir?: string
  product_type?: string
  usable?: boolean
  clean_window_sec?: [number, number]
  clean_duration_sec?: number
  quality_score?: number
  asset_status?: string
  metadata?: {
    width?: number
    height?: number
    orientation?: 'portrait' | 'landscape'
    duration_sec?: number
    size_mb?: number
    fps_raw?: string
    is_hdr?: boolean
  }
  tags?: {
    motif_summary?: string
    camera_motion?: string
    color_finish?: string
  }
  keyframes?: string[]
}

const _catalogAssetsCache = new Map<
  number,
  {
    mtimeMs: number
    checkedAt: number
    assets: RawCatalogAssetEntry[]
    byId: Map<string, RawCatalogAssetEntry>
  }
>()

async function loadTenantCatalogCacheEntry(tenantId: number) {
  const now = Date.now()
  const hit = _catalogAssetsCache.get(tenantId)
  if (hit && now - hit.checkedAt < 3000) {
    return hit
  }
  const engineRoot = getEngineWorkspaceRoot()
  const catalogPath = path.join(engineRoot, 'catalogs', `tenant_${tenantId}`, 'catalog.json')
  const st = await stat(catalogPath).catch(() => null)
  if (!st?.isFile()) {
    return { mtimeMs: 0, checkedAt: now, assets: [] as RawCatalogAssetEntry[], byId: new Map<string, RawCatalogAssetEntry>() }
  }
  if (hit && hit.mtimeMs === st.mtimeMs) {
    hit.checkedAt = now
    return hit
  }
  const raw = await readFile(catalogPath, 'utf8').catch(() => '')
  if (!raw) {
    return { mtimeMs: 0, checkedAt: now, assets: [] as RawCatalogAssetEntry[], byId: new Map<string, RawCatalogAssetEntry>() }
  }
  try {
    const parsed = JSON.parse(raw) as { assets?: RawCatalogAssetEntry[] }
    const assets = Array.isArray(parsed.assets)
      ? parsed.assets.filter((a) => a && a.asset_status !== 'missing')
      : []
    const byId = new Map<string, RawCatalogAssetEntry>()
    for (const a of assets) {
      if (a.asset_id) byId.set(a.asset_id, a)
    }
    const nextEntry = { mtimeMs: st.mtimeMs, checkedAt: now, assets, byId }
    _catalogAssetsCache.set(tenantId, nextEntry)
    return nextEntry
  } catch {
    return { mtimeMs: 0, checkedAt: now, assets: [] as RawCatalogAssetEntry[], byId: new Map<string, RawCatalogAssetEntry>() }
  }
}

async function loadTenantCatalogAssets(tenantId: number): Promise<RawCatalogAssetEntry[]> {
  const entry = await loadTenantCatalogCacheEntry(tenantId)
  return entry.assets
}

async function enrichCatalogItemsWithThumbnails(
  companySlug: string,
  tenantId: number,
  snapshotItems: VideoCatalogItemSummary[],
): Promise<VideoCatalogItemSummary[]> {
  const rawAssets = await loadTenantCatalogAssets(tenantId)
  const rawMap = new Map<string, RawCatalogAssetEntry>()
  for (const a of rawAssets) {
    if (a.asset_id) rawMap.set(a.asset_id, a)
  }

  const thumbBase = `/api/workspace/${encodeURIComponent(companySlug)}/video/materials/thumbnail`

  // 始终优先从本企业最新磁盘 catalog.json 构建实时视图（确保后台增量识别完成后前端立即可见），无磁盘索引时再回退数据库快照
  const baseList: VideoCatalogItemSummary[] =
    rawAssets.length > 0
      ? rawAssets.map((a) => {
          const meta = a.metadata || {}
          const tags = a.tags || {}
          return {
            asset_id: String(a.asset_id || ''),
            rel_path: String(a.rel_path || ''),
            category_dir: String(a.category_dir || '默认分类'),
            product_type: String(a.product_type || '实拍素材'),
            usable: Boolean(a.usable ?? true),
            clean_window_sec: a.clean_window_sec || [0, Number(meta.duration_sec || 3)],
            clean_duration_sec: Number(a.clean_duration_sec || meta.duration_sec || 3),
            quality_score: Number(a.quality_score || 8),
            orientation: meta.orientation === 'landscape' ? 'landscape' : 'portrait',
            duration_sec: Number(meta.duration_sec || 0),
            motif_summary: String(tags.motif_summary || a.product_type || ''),
            camera_motion: String(tags.camera_motion || '平稳镜头'),
            color_finish: String(tags.color_finish || ''),
          }
        })
      : snapshotItems

  return baseList.map((item) => {
    const raw = rawMap.get(item.asset_id)
    const meta = raw?.metadata || {}
    const kfs = Array.isArray(raw?.keyframes) ? raw.keyframes.filter(Boolean) : []
    const w = item.width || Number(meta.width || 0)
    const h = item.height || Number(meta.height || 0)
    const resolution = item.resolution || (w && h ? `${w}×${h}` : '')
    const hasThumb = kfs.length > 0
    return {
      ...item,
      width: w || undefined,
      height: h || undefined,
      resolution: resolution || undefined,
      size_mb: item.size_mb ?? (meta.size_mb ? Number(meta.size_mb) : undefined),
      fps_raw: item.fps_raw || (meta.fps_raw ? String(meta.fps_raw) : undefined),
      is_hdr: item.is_hdr ?? (meta.is_hdr !== undefined ? Boolean(meta.is_hdr) : undefined),
      keyframe_count: kfs.length || item.keyframe_count || 0,
      has_thumbnail: hasThumb,
      thumbnail_url: hasThumb
        ? `${thumbBase}?assetId=${encodeURIComponent(item.asset_id)}&idx=0`
        : undefined,
    }
  })
}

function getWorkerSecret(): string {
  const configured = (process.env.VIDEO_WORKER_SECRET || '').trim()
  if (configured) return configured
  if (process.env.NODE_ENV === 'production') {
    throw new Error('生产环境必须配置高强度 VIDEO_WORKER_SECRET 环境变量，禁止使用默认开发密钥。')
  }
  return 'novasite-local-video-worker-secret-2026'
}

function verifyWorkerAuth(request: Request): boolean {
  const auth = request.headers.get('authorization') || ''
  if (!auth.startsWith('Bearer ')) return false
  const token = Buffer.from(auth.slice(7).trim(), 'utf8')
  const expected = Buffer.from(getWorkerSecret(), 'utf8')
  if (token.length !== expected.length) return false
  return timingSafeEqual(token, expected)
}

function jsonError(error: unknown, fallback = '处理视频请求时发生错误。') {
  if (error instanceof VideoDomainError) {
    return NextResponse.json({ code: error.code, message: error.message }, { status: error.status })
  }
  const msg = error instanceof Error ? error.message : fallback
  return NextResponse.json({ code: 'VIDEO_ERROR', message: msg }, { status: 500 })
}

function maskSecret(val: string): string {
  const v = val.trim()
  if (!v) return ''
  if (v.length <= 8) return '****'
  return `${v.slice(0, 4)}••••${v.slice(-4)}`
}

async function readEngineEnvAndRuntimeSecrets(): Promise<Record<string, string>> {
  const engineRoot = getEngineWorkspaceRoot()
  const out: Record<string, string> = {}

  const envFile = await readFile(path.join(engineRoot, '.env'), 'utf8').catch(() => '')
  for (const line of envFile.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue
    const idx = trimmed.indexOf('=')
    const k = trimmed.slice(0, idx).trim()
    const v = trimmed.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '')
    if (k && v) out[k] = v
  }

  const rtRaw = await readFile(path.join(engineRoot, '.runtime_ai_keys.json'), 'utf8').catch(
    () => '',
  )
  if (rtRaw) {
    try {
      const parsed = JSON.parse(rtRaw) as Record<string, unknown>
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string') out[k] = v.trim()
      }
    } catch {
      // 忽略损坏文件
    }
  }
  return out
}

async function saveEngineRuntimeSecrets(patch: Record<string, string | null>): Promise<void> {
  const engineRoot = getEngineWorkspaceRoot()
  const secretPath = path.join(engineRoot, '.runtime_ai_keys.json')
  let current: Record<string, string> = {}
  const existingRaw = await readFile(secretPath, 'utf8').catch(() => '')
  if (existingRaw) {
    try {
      current = JSON.parse(existingRaw) as Record<string, string>
    } catch {
      current = {}
    }
  }
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) {
      delete current[k]
    } else if (typeof v === 'string' && v.trim()) {
      current[k] = v.trim()
    }
  }
  await writeFile(secretPath, JSON.stringify(current, null, 2), { encoding: 'utf8', mode: 0o600 })
  await chmod(secretPath, 0o600).catch(() => {})
}

/**
 * 将 Payload Lexical RichText JSON 字符串递归提取为干净纯文本，避免 JSON 骨架污染口播或知识库上下文。
 */
function extractPlainTextFromRichText(raw: unknown): string {
  const str = String(raw || '').trim()
  if (!str) return ''
  if (str.startsWith('{') || str.startsWith('[')) {
    try {
      const parsed = JSON.parse(str) as unknown
      const parts: string[] = []
      const walk = (node: unknown) => {
        if (!node || typeof node !== 'object') return
        if (Array.isArray(node)) {
          for (const item of node) walk(item)
          return
        }
        const rec = node as Record<string, unknown>
        if (typeof rec.text === 'string' && rec.text.trim()) {
          parts.push(rec.text.trim())
        }
        if (Array.isArray(rec.children)) walk(rec.children)
        if (rec.root) walk(rec.root)
      }
      walk(parsed)
      const joined = parts.join(' ').replace(/\s+/g, ' ').trim()
      if (joined) return joined
    } catch {
      // 非合法 JSON 时走下方正则兜底清洗
    }
  }
  return str.replace(/[{}"[\]\\]/g, ' ').replace(/\s+/g, ' ').trim()
}

async function fetchTenantProductsAndKnowledge(
  pool: Pick<PostgresAdapter['pool'], 'query'>,
  tenantId: number,
  selectedProductIds?: number[],
  topicPrompt?: string,
  useKnowledgeBase = true,
  includeExcerpts = true,
) {
  const prodRes = await pool
    .query(
      `SELECT p.id,
              COALESCE(
                (SELECT pl.title FROM public.products_locales pl WHERE pl._parent_id = p.id AND pl._locale = 'zh' LIMIT 1),
                (SELECT pl.title FROM public.products_locales pl WHERE pl._parent_id = p.id LIMIT 1),
                p.slug,
                '未命名产品'
              ) AS title,
              COALESCE(
                (SELECT pl.summary FROM public.products_locales pl WHERE pl._parent_id = p.id AND pl._locale = 'zh' LIMIT 1),
                (SELECT pl.summary FROM public.products_locales pl WHERE pl._parent_id = p.id LIMIT 1),
                ''
              ) AS summary
       FROM public.products p
       WHERE p.tenant_id = $1
       ORDER BY p.updated_at DESC
       LIMIT 50`,
      [tenantId],
    )
    .catch(() => ({ rows: [] as Record<string, unknown>[] }))

  const products = prodRes.rows.map((r) => ({
    id: Number(r.id),
    title: String(r.title || ''),
    summary: String(r.summary || ''),
  }))

  const knowCountRes = await pool
    .query(`SELECT count(*)::int AS cnt FROM platform_knowledge.chunks WHERE tenant_id = $1`, [
      tenantId,
    ])
    .catch(() => ({ rows: [{ cnt: 0 }] }))

  const knowledgeChunkCount = Number(knowCountRes.rows[0]?.cnt || 0)

  let knowledgeExcerpts: string[] = []
  if (!includeExcerpts) {
    return { products, chosenProducts: [] as typeof products, knowledgeChunkCount, knowledgeExcerpts }
  }
  if (useKnowledgeBase && knowledgeChunkCount > 0) {
    const kRes = await pool
      .query(
        `SELECT content FROM platform_knowledge.chunks WHERE tenant_id = $1 ORDER BY id ASC LIMIT 40`,
        [tenantId],
      )
      .catch(() => ({ rows: [] as Record<string, unknown>[] }))

    const allChunks = kRes.rows
      .map((r) => String(r.content || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)

    // 按主题词重合度相关性排序，优先提取与当前视频选题高度相关的企业知识库段落
    const keywords = (topicPrompt || '').match(/[\u4e00-\u9fa5a-zA-Z0-9]{2,6}/g) || []
    const scored = allChunks.map((txt, idx) => {
      const score = keywords.reduce((acc, kw) => acc + (txt.includes(kw) ? 2 : 0), 0) - idx * 0.01
      return { txt: txt.slice(0, 180), score }
    })
    scored.sort((a, b) => b.score - a.score)
    knowledgeExcerpts = scored.slice(0, 6).map((s) => s.txt)
  }

  // 按当前视频选题关键词匹配相关主推产品（严禁在未手选产品时盲目塞入前4个无关产品误导文案！）
  let chosenProducts = selectedProductIds?.length
    ? products.filter((p) => selectedProductIds.includes(p.id))
    : []
  if (!chosenProducts.length && topicPrompt?.trim()) {
    const cleanTopic = topicPrompt.replace(/瓦工|泥瓦匠|瓦匠/g, '师傅')
    const pKeywords = cleanTopic.match(/[\u4e00-\u9fa5a-zA-Z0-9]{2,5}/g) || []
    const scoredProds = products
      .map((p) => {
        const hay = `${p.title} ${p.summary}`
        const hitScore = pKeywords.reduce((acc, kw) => acc + (hay.includes(kw) ? (p.title.includes(kw) ? 4 : 1) : 0), 0)
        return { p, hitScore }
      })
      .filter((x) => x.hitScore > 0)
      .sort((a, b) => b.hitScore - a.hitScore)
    chosenProducts = scoredProds.slice(0, 3).map((x) => x.p)
  }

  // 自动补充本企业独立站中的 FAQ 与工程案例作为真实业务弹药（兼容多行业新公司知识库为空的场景）
  const [faqRes, caseRes] = await Promise.all([
    pool
      .query(
        `SELECT fl.question, fl.answer::text AS ans
         FROM public.faqs f
         JOIN public.faqs_locales fl ON fl._parent_id = f.id
         WHERE f.tenant_id = $1 AND fl.question IS NOT NULL
         ORDER BY f.updated_at DESC
         LIMIT 6`,
        [tenantId],
      )
      .catch(() => ({ rows: [] as Record<string, unknown>[] })),
    pool
      .query(
        `SELECT cl.title, cl.summary
         FROM public.cases c
         JOIN public.cases_locales cl ON cl._parent_id = c.id
         WHERE c.tenant_id = $1 AND cl.title IS NOT NULL
         ORDER BY c.updated_at DESC
         LIMIT 4`,
        [tenantId],
      )
      .catch(() => ({ rows: [] as Record<string, unknown>[] })),
  ])

  for (const row of faqRes.rows.slice(0, 4)) {
    const q = String(row.question || '').trim()
    const a = extractPlainTextFromRichText(row.ans).slice(0, 110)
    if (q) knowledgeExcerpts.push(`常见客户问答：${q}${a ? ` — ${a}` : ''}`)
  }
  for (const row of caseRes.rows.slice(0, 3)) {
    const t = String(row.title || '').trim()
    const s = String(row.summary || '').trim().slice(0, 90)
    if (t) knowledgeExcerpts.push(`企业落地案例：${t}${s ? `（${s}）` : ''}`)
  }

  return { products, chosenProducts, knowledgeChunkCount, knowledgeExcerpts }
}

const UPLOADED_VIDEO_EXT_RE = /\.(mp4|mov|m4v|mkv|avi|webm)$/i
const UPLOADED_IMAGE_EXT_RE = /\.(jpe?g|png|webp)$/i
const UPLOADED_HEIC_EXT_RE = /\.(heic|heif)$/i

/**
 * 检测文件是否为 HEIC/HEIF（按扩展名或 ISO BMFF ftyp 魔数），
 * 若是则优先使用 macOS 原生 sips，其次降级 heif-convert / ffmpeg 自动转换为标准高质量 JPG。
 */
function isHeicBuffer(buf: Buffer): boolean {
  if (buf.length < 12) return false
  const box = buf.subarray(4, 12).toString('ascii')
  return /^ftyp(heic|heix|hevc|hevx|heim|heis|mif1|msf1)/i.test(box)
}

async function saveUploadedFileWithHeicConvert(
  targetDir: string,
  fileName: string,
  buf: Buffer,
  preserveTargetName = false,
): Promise<{ filePath: string; fileName: string; convertedFromHeic: boolean }> {
  await mkdir(targetDir, { recursive: true })
  const needsConvert = UPLOADED_HEIC_EXT_RE.test(fileName) || isHeicBuffer(buf)
  if (!needsConvert) {
    const filePath = path.join(targetDir, fileName)
    await writeFile(filePath, buf)
    return { filePath, fileName, convertedFromHeic: false }
  }

  const finalName = preserveTargetName
    ? fileName
    : UPLOADED_HEIC_EXT_RE.test(fileName)
      ? fileName.replace(UPLOADED_HEIC_EXT_RE, '.jpg')
      : `${fileName}.jpg`
  const tmpHeicPath = path.join(targetDir, `.tmp_heic_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.heic`)
  const finalPath = path.join(targetDir, finalName)
  await writeFile(tmpHeicPath, buf)

  const converters: Array<[string, string[]]> = [
    ['sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '92', tmpHeicPath, '--out', finalPath]],
    ['heif-convert', ['-q', '92', tmpHeicPath, finalPath]],
    ['ffmpeg', ['-y', '-loglevel', 'error', '-i', tmpHeicPath, '-frames:v', '1', '-q:v', '2', finalPath]],
  ]

  let converted = false
  for (const [bin, args] of converters) {
    try {
      await execFileAsync(bin, args, { timeout: 25_000 })
      const st = await stat(finalPath).catch(() => null)
      if (st?.isFile() && st.size > 512) {
        converted = true
        break
      }
    } catch {
      // 当前转换器不可用，尝试下一个兜底工具
    }
  }

  await unlink(tmpHeicPath).catch(() => {})
  if (!converted) {
    throw new VideoDomainError(
      'HEIC_CONVERT_FAILED',
      'HEIC 图片自动转 JPG 失败，请确认本机已安装 sips / ffmpeg / libheif。',
      500,
    )
  }
  return { filePath: finalPath, fileName: finalName, convertedFromHeic: true }
}

async function generateUploadedVideoThumbnail(
  videoPath: string,
  thumbPath: string,
): Promise<boolean> {
  await mkdir(path.dirname(thumbPath), { recursive: true })
  for (const seekSec of ['0.3', '0']) {
    try {
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-v',
          'error',
          '-ss',
          seekSec,
          '-i',
          videoPath,
          '-vframes',
          '1',
          '-vf',
          'scale=480:-2',
          '-q:v',
          '4',
          thumbPath,
        ],
        { timeout: 15_000 },
      )
      const st = await stat(thumbPath).catch(() => null)
      if (st?.isFile() && st.size > 512) return true
    } catch {
      // 尝试回退首帧或静默降级，不阻断上传主流程
    }
  }
  return false
}

async function generateUploadedImageThumbnail(
  imagePath: string,
  thumbPath: string,
): Promise<boolean> {
  await mkdir(path.dirname(thumbPath), { recursive: true })
  const attempts: Array<[string, string[]]> = [
    ['sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '80', '-Z', '480', imagePath, '--out', thumbPath]],
    ['ffmpeg', ['-y', '-v', 'error', '-i', imagePath, '-vframes', '1', '-vf', 'scale=480:-2', '-q:v', '4', thumbPath]],
  ]
  for (const [bin, args] of attempts) {
    try {
      await execFileAsync(bin, args, { timeout: 15_000 })
      const st = await stat(thumbPath).catch(() => null)
      if (st?.isFile() && st.size > 512) return true
    } catch {
      // 降级下一个缩略图工具
    }
  }
  return false
}

const _uploadedFootageCache = new Map<
  string,
  {
    dirMtimeMs: number
    checkedAt: number
    items: Array<{ name: string; path: string; sizeMb: number; updatedAt: string; thumbnailUrl?: string }>
  }
>()

function invalidateUploadedFootageCache(tenantId: number) {
  for (const key of _uploadedFootageCache.keys()) {
    if (key.startsWith(`${tenantId}:`)) {
      _uploadedFootageCache.delete(key)
    }
  }
}

async function listTenantUploadedFootage(
  tenantId: number,
  companySlug?: string,
): Promise<
  Array<{ name: string; path: string; sizeMb: number; updatedAt: string; thumbnailUrl?: string }>
> {
  const cacheKey = `${tenantId}:${companySlug || ''}`
  const now = Date.now()
  const hit = _uploadedFootageCache.get(cacheKey)
  if (hit && now - hit.checkedAt < 3000) {
    return hit.items
  }
  const dir = path.join(getPrivateVideoStorageRoot(), `tenant_${tenantId}`, 'footage')
  const thumbsDir = path.join(dir, '.thumbs')
  const thumbBase = companySlug
    ? `/api/workspace/${encodeURIComponent(companySlug)}/video/materials/thumbnail`
    : ''
  try {
    const [dirStat, thumbDirStat] = await Promise.all([
      stat(dir),
      stat(thumbsDir).catch(() => null),
    ])
    const combinedMtime = Math.max(dirStat.mtimeMs, thumbDirStat?.mtimeMs || 0)
    if (hit && hit.dirMtimeMs === combinedMtime) {
      hit.checkedAt = now
      return hit.items
    }

    const [entries, thumbNamesSet] = await Promise.all([
      readdir(dir, { withFileTypes: true }),
      readdir(thumbsDir)
        .then((names) => new Set(names))
        .catch(() => new Set<string>()),
    ])
    const fileEntries = entries.filter((ent) => ent.isFile() && !ent.name.startsWith('.'))
    const items = await Promise.all(
      fileEntries.map(async (ent) => {
        const fullPath = path.join(dir, ent.name)
        const st = await stat(fullPath)
        let thumbnailUrl: string | undefined
        if (thumbBase) {
          if (UPLOADED_IMAGE_EXT_RE.test(ent.name) || thumbNamesSet.has(`${ent.name}.jpg`)) {
            thumbnailUrl = `${thumbBase}?uploaded=${encodeURIComponent(ent.name)}`
          }
        }
        return {
          name: ent.name,
          path: fullPath,
          sizeMb: Number((st.size / (1024 * 1024)).toFixed(2)),
          updatedAt: st.mtime.toISOString(),
          thumbnailUrl,
        }
      }),
    )
    items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    _uploadedFootageCache.set(cacheKey, {
      dirMtimeMs: combinedMtime,
      checkedAt: now,
      items,
    })
    return items
  } catch {
    return []
  }
}

/**
 * 企业工作台：任务列表、上下文资产、内置+自定义音乐库与创建新视频任务
 */
export async function handleVideoProjects(request: Request, companySlug: string) {
  try {
    const scope = await workspaceSettingsScope(companySlug, settingsEditorRoles, 'video')
    if (scope.error) return scope.error

    const pool = (scope.payload.db as unknown as PostgresAdapter).pool
    const store = createVideoTenantStore(pool, scope.company.id, scope.user.id)

    if (request.method === 'GET') {
      const url = new URL(request.url)
      const q = url.searchParams.get('q') || ''
      const status = url.searchParams.get('status') || ''
      const isLite = url.searchParams.get('lite') === '1'

      if (isLite) {
        const [projects, workerStatus] = await Promise.all([
          store.listProjects(q, status, { lite: true }),
          getVideoWorkerHealth(),
        ])
        return NextResponse.json({
          company: { id: scope.company.id, slug: scope.company.slug, name: scope.company.name },
          projects: projects.map(({ id, jobCode, title, shortTitle, topicPrompt, creativeBrief, productIds,
            status: pStatus, createdAt, updatedAt, lastError, audioSpec, styleSpec, deliverables, workflowState, spentCny, maxBudgetCny, manifest }) => ({
            id, jobCode, title, shortTitle, topicPrompt, creativeBrief, productIds,
            status: pStatus, createdAt, updatedAt, lastError, audioSpec, styleSpec, deliverables,
            workflowState, spentCny, maxBudgetCny,
            manifest: {
              topic: { publishSummary: manifest?.topic?.publishSummary },
              shots: manifest?.shots?.map(({ narrationText }) => ({ narrationText })),
            },
          })),
          workerStatus,
        })
      }

      const [projects, settings, contextAssets, uploadedFootage, workerStatus, rawCatalog] = await Promise.all([
        store.listProjects(q, status),
        store.getSettings(),
        fetchTenantProductsAndKnowledge(pool, scope.company.id, undefined, undefined, true, false),
        listTenantUploadedFootage(scope.company.id),
        getVideoWorkerHealth(),
        loadTenantCatalogAssets(scope.company.id),
      ])

      const catCountMap = new Map<string, number>()
      for (const a of rawCatalog) {
        if (a.usable === false) continue
        const c = String(a.category_dir || '').trim()
        if (!c || c === 'footage' || c === 'uploaded' || c === '低质或无关废片') continue
        catCountMap.set(c, (catCountMap.get(c) || 0) + 1)
      }
      const catalogCategories = Array.from(catCountMap.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)

      const bgmTracks: VideoBgmTrack[] = [...BUILTIN_BGM_TRACKS, ...settings.customBgmTracks]

      return NextResponse.json({
        company: { id: scope.company.id, slug: scope.company.slug, name: scope.company.name },
        ...(url.searchParams.get('view') === 'list' ? {
          projects: projects.map(({id, jobCode, title, shortTitle, topicPrompt, creativeBrief, productIds,
            status, createdAt, updatedAt, lastError, audioSpec, styleSpec, deliverables, manifest}) => ({
            id, jobCode, title, shortTitle, topicPrompt, creativeBrief, productIds,
            status, createdAt, updatedAt, lastError, audioSpec, styleSpec, deliverables,
            manifest: {topic: {publishSummary: manifest?.topic?.publishSummary},
              shots: manifest?.shots?.map(({narrationText})=>({narrationText}))},
          })),
          settings: {defaultAudioSpec: settings.defaultAudioSpec, defaultStyleSpec: settings.defaultStyleSpec,
            allowPaidImageFallback: settings.allowPaidImageFallback,
            catalogSummary: {usableAssets: settings.catalogSummary.usableAssets}},
        } : { projects, settings }),
        bgmTracks,
        products: contextAssets.products,
        catalogCategories,
        knowledgeChunkCount: contextAssets.knowledgeChunkCount,
        uploadedFootage,
        workerStatus,
      })
    }

    if (request.method === 'POST') {
      const body = (await request.json()) as Record<string, unknown>
      const project = await store.createProject({
        title: typeof body.title === 'string' ? body.title : undefined,
        topicPrompt: String(body.topicPrompt || ''),
        targetAudience: typeof body.targetAudience === 'string' ? body.targetAudience : undefined,
        productIds: Array.isArray(body.productIds)
          ? body.productIds.map(Number).filter(Number.isFinite)
          : [],
        uploadedMediaIds: Array.isArray(body.uploadedMediaIds)
          ? body.uploadedMediaIds.map(Number).filter(Number.isFinite)
          : [],
        maxBudgetCny: body.maxBudgetCny !== undefined ? Number(body.maxBudgetCny) : undefined,
        allowPaidImages:
          body.allowPaidImages !== undefined ? Boolean(body.allowPaidImages) : undefined,
        requireStoryboardReview: Boolean(body.requireStoryboardReview),
        requireFinalReview:
          body.requireFinalReview !== undefined ? Boolean(body.requireFinalReview) : true,
        initialAction: body.initialAction === 'plan_only' ? 'plan_only' : 'run',
        creativeBrief: (body.creativeBrief as Partial<VideoCreativeBrief>) || undefined,
        styleSpec: (body.styleSpec as Partial<VideoStyleSpec>) || undefined,
        audioSpec: (body.audioSpec as Partial<VideoAudioSpec>) || undefined,
      })
      return NextResponse.json({ item: project }, { status: 201 })
    }

    return NextResponse.json({ message: '不支持的请求方法。' }, { status: 405 })
  } catch (error) {
    return jsonError(error)
  }
}

/**
 * 企业工作台：单条任务详情、文案/剪辑风格/配音音乐/分镜局部修改、审核归档与图片管理
 */
export async function handleVideoProjectItem(request: Request, companySlug: string, id: string) {
  try {
    const scope = await workspaceSettingsScope(companySlug, settingsEditorRoles, 'video')
    if (scope.error) return scope.error

    const pool = (scope.payload.db as unknown as PostgresAdapter).pool
    const store = createVideoTenantStore(pool, scope.company.id, scope.user.id)

    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      throw new VideoDomainError('INVALID_ID', '视频任务标识格式不正确。', 400)
    }

    if (request.method === 'GET') {
      const url = new URL(request.url)
      if (url.searchParams.get('lite') === '1') {
        const [item, workerStatus] = await Promise.all([
          store.getProject(id),
          getVideoWorkerHealth(),
        ])
        if (!item) throw new VideoDomainError('NOT_FOUND', '未找到当前企业的视频任务。', 404)
        return NextResponse.json({ item, workerStatus })
      }
      const [item, settings, uploadedFootage, workerStatus] = await Promise.all([
        store.getProject(id),
        store.getSettings(),
        listTenantUploadedFootage(scope.company.id),
        getVideoWorkerHealth(),
      ])
      if (!item) throw new VideoDomainError('NOT_FOUND', '未找到当前企业的视频任务。', 404)
      const enrichedCatalog = await enrichCatalogItemsWithThumbnails(
        scope.company.slug,
        scope.company.id,
        settings.catalogSummary.items || [],
      )
      return NextResponse.json({
        item,
        settings: {
          ...settings,
          catalogSummary: {
            ...settings.catalogSummary,
            items: enrichedCatalog,
          },
        },
        bgmTracks: [...BUILTIN_BGM_TRACKS, ...settings.customBgmTracks],
        catalogItems: enrichedCatalog,
        uploadedFootage,
        workerStatus,
      })
    }

    if (request.method === 'PATCH') {
      const body = (await request.json()) as Record<string, unknown>
      let resolvedRealAsset: VideoShotSpec['realAsset'] | undefined
      if (typeof body.assetId === 'string' && body.assetId.trim()) {
        const assetId = body.assetId.trim()
        const [catalogCache, curSettings] = await Promise.all([
          loadTenantCatalogCacheEntry(scope.company.id),
          store.getSettings(),
        ])
        const rawEntry = catalogCache.byId.get(assetId)
        if (rawEntry && rawEntry.rel_path) {
          const relPath = String(rawEntry.rel_path)
          const absPath = relPath.startsWith('uploaded/')
            ? path.join(
                getPrivateVideoStorageRoot(),
                `tenant_${scope.company.id}`,
                'footage',
                relPath.replace(/^uploaded\//, ''),
              )
            : curSettings.sourceDir
              ? path.join(curSettings.sourceDir, relPath)
              : relPath
          const [cStart, cEnd] = rawEntry.clean_window_sec || [0, 4]
          const orient = rawEntry.metadata?.orientation === 'landscape' ? 'landscape' : 'portrait'
          resolvedRealAsset = {
            assetId,
            readOnlyPath: absPath,
            trimStartSec: body.trimStartSec !== undefined ? Math.max(0, Number(body.trimStartSec)) : Number(cStart || 0),
            trimDurationSec: Math.max(
              1.5,
              Number(rawEntry.clean_duration_sec || (Number(cEnd || 4) - Number(cStart || 0)) || 4),
            ),
            playbackRate: 1.0,
            isHdr: Boolean(rawEntry.metadata?.is_hdr ?? true),
            orientation: orient,
            landscapeMode: orient === 'landscape' ? 'pan_scan' : null,
          }
        }
      }
      const updated = await store.updateShotAndQueue(id, {
        shortTitle: typeof body.shortTitle === 'string' ? body.shortTitle : undefined,
        publishSummary: typeof body.publishSummary === 'string' ? body.publishSummary : undefined,
        coverHeadlineTop:
          typeof body.coverHeadlineTop === 'string' ? body.coverHeadlineTop : undefined,
        coverHeadlineMain:
          typeof body.coverHeadlineMain === 'string' ? body.coverHeadlineMain : undefined,
        coverSubTag: typeof body.coverSubTag === 'string' ? body.coverSubTag : undefined,
        creativeBrief: (body.creativeBrief as Partial<VideoCreativeBrief>) || undefined,
        styleSpec: (body.styleSpec as Partial<VideoStyleSpec>) || undefined,
        audioSpec: (body.audioSpec as Partial<VideoAudioSpec>) || undefined,
        shotId: typeof body.shotId === 'string' ? body.shotId : undefined,
        narrationText: typeof body.narrationText === 'string' ? body.narrationText : undefined,
        highlightKeywords: Array.isArray(body.highlightKeywords)
          ? body.highlightKeywords.map(String)
          : undefined,
        sectionTag: typeof body.sectionTag === 'string' ? body.sectionTag : undefined,
        sourceKind:
          body.sourceKind === 'real_video' || body.sourceKind === 'ai_image'
            ? body.sourceKind
            : undefined,
        assetId: typeof body.assetId === 'string' ? body.assetId : undefined,
        resolvedRealAsset,
        trimStartSec: body.trimStartSec !== undefined ? Number(body.trimStartSec) : undefined,
        aiPrompt: typeof body.aiPrompt === 'string' ? body.aiPrompt : undefined,
        aiAfterPrompt: typeof body.aiAfterPrompt === 'string' ? body.aiAfterPrompt : undefined,
        referenceImagePath:
          typeof body.referenceImagePath === 'string' ? body.referenceImagePath : undefined,
        customVoicePath:
          typeof body.customVoicePath === 'string' ? body.customVoicePath : undefined,
        autoRun: Boolean(body.autoRun),
        actionOverride:
          typeof body.actionOverride === 'string'
            ? (body.actionOverride as VideoQueuedAction)
            : undefined,
      })
      return NextResponse.json({ item: updated })
    }

    if (request.method === 'POST') {
      const contentType = request.headers.get('content-type') || ''

      if (contentType.includes('multipart/form-data')) {
        const existing = await store.getProject(id)
        if (!existing) throw new VideoDomainError('NOT_FOUND', '未找到当前企业的视频任务。', 404)

        const form = await request.formData()
        const fileName = String(form.get('fileName') || '').replace(/[^a-zA-Z0-9._-]/g, '')
        const file = form.get('file')
        const autoResume = form.get('autoResume') === 'true'
        if (!fileName || !(file instanceof File) || file.size < 512) {
          throw new VideoDomainError('INVALID_SUPPLEMENT', '请选择有效的图片文件。')
        }

        const engineRoot = getEngineWorkspaceRoot()
        const tenantDir = path.join(
          engineRoot,
          'workspaces',
          `tenant_${scope.company.id}`,
          existing.jobCode,
          'supplements',
        )
        await mkdir(tenantDir, { recursive: true })
        const buf = Buffer.from(await file.arrayBuffer())
        await saveUploadedFileWithHeicConvert(tenantDir, fileName, buf, true)

        const item = autoResume ? await store.enqueueAction(id, 'resume') : existing
        return NextResponse.json({ item, uploadedFile: fileName })
      }

      const body = (await request.json()) as Record<string, unknown>
      const action = String(body.action || '')

      if (action === 'cancel') {
        return NextResponse.json({ item: await store.cancelProject(id) })
      }
      if (action === 'approve_storyboard') {
        return NextResponse.json({ item: await store.approveProject(id, 'storyboard') })
      }
      if (action === 'approve_final') {
        const existing = await store.getProject(id)
        if (!existing) throw new VideoDomainError('NOT_FOUND', '未找到当前企业的视频任务。', 404)

        const deliv: VideoDeliverables = { ...(existing.deliverables || {}) }
        const videoFile = deliv.videoUrl
        const coverFile = deliv.coverUrl

        if (videoFile && !deliv.videoMediaId) {
          const vStat = await stat(videoFile).catch(() => null)
          if (vStat?.isFile()) {
            const createdVideo = await scope.payload
              .create({
                collection: 'media',
                data: {
                  tenant: scope.company.id,
                  alt: `${existing.shortTitle || existing.title}（AI云剪成片）`,
                } as never,
                filePath: videoFile,
                overrideAccess: true,
              })
              .catch(() => null)
            if (createdVideo?.id) deliv.videoMediaId = Number(createdVideo.id)
          }
        }
        if (coverFile && !deliv.coverMediaId) {
          const cStat = await stat(coverFile).catch(() => null)
          if (cStat?.isFile()) {
            const createdCover = await scope.payload
              .create({
                collection: 'media',
                data: {
                  tenant: scope.company.id,
                  alt: `${existing.shortTitle || existing.title}（3:4封面）`,
                } as never,
                filePath: coverFile,
                overrideAccess: true,
              })
              .catch(() => null)
            if (createdCover?.id) deliv.coverMediaId = Number(createdCover.id)
          }
        }

        await pool.query(
          `UPDATE platform_video.projects SET deliverables = $3::jsonb WHERE tenant_id = $1 AND id = $2::uuid`,
          [scope.company.id, id, JSON.stringify(deliv)],
        )
        const approved = await store.approveProject(id, 'final')
        return NextResponse.json({ item: approved })
      }

      if (action === 'fallback_missing_images_to_real') {
        const existing = await store.getProject(id)
        if (!existing) {
          throw new VideoDomainError('NOT_FOUND', '未找到该视频任务。', 404)
        }
        const manifest = structuredClone(existing.manifest || {})
        const shots = Array.isArray(manifest.shots) ? manifest.shots : []
        if (shots.length === 0) {
          throw new VideoDomainError('NO_SHOTS', '当前任务尚无分镜脚本，无法转换实拍镜头。', 400)
        }
        const rawAssets = (await loadTenantCatalogAssets(scope.company.id)).filter(
          (a) => a.usable !== false && a.asset_id && !a.rel_path?.startsWith('uploaded/net_'),
        )
        if (rawAssets.length === 0) {
          throw new VideoDomainError(
            'NO_REAL_ASSETS',
            '当前企业实拍素材库为空，请先上传至少 1 条实拍视频。',
            400,
          )
        }

        const engineRoot = getEngineWorkspaceRoot()
        const suppDir = path.join(
          engineRoot,
          'workspaces',
          `tenant_${scope.company.id}`,
          existing.jobCode,
          'supplements',
        )

        let converted = 0
        for (let i = 0; i < shots.length; i++) {
          const s = shots[i]
          if (s.sourceKind !== 'ai_image' && s.sourceKind !== 'before_after_pair') continue
          const fn = s.aiImage?.fileName
          const hasImg = fn ? Boolean(await stat(path.join(suppDir, fn)).catch(() => null)) : false
          if (hasImg) continue

          const asset = rawAssets[converted % rawAssets.length]
          const cw = asset.clean_window_sec || [0, Number(asset.metadata?.duration_sec || 6)]
          const winStart = Number(cw[0] || 0)
          const winEnd = Math.max(winStart + 3, Number(cw[1] || winStart + 6))
          const span = Math.max(3, winEnd - winStart)
          const slotOffset =
            rawAssets.length < shots.length
              ? ((converted * 4.0) % Math.max(1, span - 3.0))
              : 0

          s.sourceKind = 'real_video'
          s.realAsset = {
            assetId: String(asset.asset_id),
            readOnlyPath: String((asset as Record<string, unknown>).read_only_path || ''),
            trimStartSec: Math.round((winStart + slotOffset) * 100) / 100,
            trimDurationSec: Math.min(4.8, Math.max(2.8, span - slotOffset)),
            playbackRate: 1.0,
            isHdr: Boolean(asset.metadata?.is_hdr),
            orientation: asset.metadata?.orientation === 'landscape' ? 'landscape' : 'portrait',
            landscapeMode: asset.metadata?.orientation === 'landscape' ? 'pan_scan' : null,
          }
          delete s.aiImage
          if (s.overlay?.type === 'before_after_wipe') {
            s.overlay = { type: 'feature_badge', badgeTitle: s.sectionTag || '实景直击' }
          }
          converted += 1
        }

        manifest.revision = Number(manifest.revision || existing.revision || 1) + 1
        manifest.updatedAt = new Date().toISOString()
        await pool.query(
          `UPDATE platform_video.projects
           SET manifest = $3::jsonb, revision = $4, updated_at = now()
           WHERE tenant_id = $1 AND id = $2::uuid`,
          [scope.company.id, id, JSON.stringify(manifest), manifest.revision],
        )
        const queued = await store.enqueueAction(id, 'resume')
        return NextResponse.json({ item: queued, converted })
      }

      const validQueueActions: VideoQueuedAction[] = [
        'run',
        'plan_only',
        'resume',
        'replan',
        'retry_images',
        'regenerate_image',
        'remux_audio',
        'force_render',
      ]
      if (validQueueActions.includes(action as VideoQueuedAction)) {
        const queued = await store.enqueueAction(id, action as VideoQueuedAction, {
          allowPaidImages:
            body.allowPaidImages !== undefined ? Boolean(body.allowPaidImages) : undefined,
          maxBudgetCny: body.maxBudgetCny !== undefined ? Number(body.maxBudgetCny) : undefined,
          forceShotId: typeof body.forceShotId === 'string' ? body.forceShotId : null,
        })
        return NextResponse.json({ item: queued })
      }

      throw new VideoDomainError('UNKNOWN_ACTION', `不支持的任务操作: ${action}`, 400)
    }

    if (request.method === 'DELETE') {
      const deleted = await store.deleteProject(id)
      if (!deleted) {
        throw new VideoDomainError('NOT_FOUND', '未找到当前企业的视频任务。', 404)
      }
      const engineRoot = path.resolve(getEngineWorkspaceRoot())
      const tenantRoot = path.resolve(engineRoot, 'workspaces', `tenant_${scope.company.id}`)
      const targetJobDir = path.resolve(tenantRoot, deleted.jobCode)
      if (deleted.jobCode && targetJobDir.startsWith(tenantRoot + path.sep)) {
        await rm(targetJobDir, { recursive: true, force: true }).catch(() => {})
      }
      return NextResponse.json({ ok: true, id: deleted.id })
    }

    return NextResponse.json({ message: '不支持的请求方法。' }, { status: 405 })
  } catch (error) {
    return jsonError(error)
  }
}

/**
 * 企业工作台：默认风格、音频、预设保存与实拍原片上传
 */
export async function handleVideoSettingsAndUpload(request: Request, companySlug: string) {
  try {
    const scope = await workspaceSettingsScope(companySlug, settingsEditorRoles, 'video')
    if (scope.error) return scope.error

    const pool = (scope.payload.db as unknown as PostgresAdapter).pool
    const store = createVideoTenantStore(pool, scope.company.id, scope.user.id)

    if (request.method === 'GET') {
      const [settings, uploadedFootage, workerStatus] = await Promise.all([
        store.getSettings(),
        listTenantUploadedFootage(scope.company.id, scope.company.slug),
        getVideoWorkerHealth(),
      ])
      const enrichedItems = await enrichCatalogItemsWithThumbnails(
        scope.company.slug,
        scope.company.id,
        settings.catalogSummary.items || [],
      )
      return NextResponse.json({
        settings: {
          ...settings,
          catalogSummary: {
            ...settings.catalogSummary,
            totalAssets: enrichedItems.length || settings.catalogSummary.totalAssets,
            usableAssets:
              enrichedItems.length > 0
                ? enrichedItems.filter((i) => i.usable !== false).length
                : settings.catalogSummary.usableAssets,
            items: enrichedItems,
          },
        },
        bgmTracks: [...BUILTIN_BGM_TRACKS, ...settings.customBgmTracks],
        uploadedFootage,
        workerStatus,
      })
    }

    if (request.method === 'PUT') {
      const body = (await request.json()) as Record<string, unknown>

      if (body.action === 'sync_catalog_now' || body.action === 'classify_uncategorized') {
        const curSettings = await store.getSettings()
        const engineRoot = path.resolve(getEngineWorkspaceRoot())
        const pyBin = path.join(engineRoot, '.venv', 'bin', 'python')
        const uploadDir = path.join(getPrivateVideoStorageRoot(), `tenant_${scope.company.id}`, 'footage')
        let stdout = ''
        if (getVideoEngineRpcSocket()) {
          const rpcRes = await callVideoEngineRpc(
            body.action === 'sync_catalog_now' ? 'catalog_sync' : 'catalog_classify',
            {
              tenantId: scope.company.id,
              sourceDir: curSettings.sourceDir || '',
              uploadDir,
            },
            120_000,
            getWorkerSecret(),
          )
          if (rpcRes.exitCode !== 0) {
            throw new VideoDomainError('ENGINE_RPC_ERROR', rpcRes.stderr || '素材库操作失败。', 502)
          }
          stdout = rpcRes.stdout
        } else {
          let pyScript = ''
          if (body.action === 'sync_catalog_now') {
            pyScript = [
              'import os, json, sys',
              'from pathlib import Path',
              'sys.path.insert(0, os.path.join(os.environ["ENGINE_ROOT"], "scripts"))',
              'from catalog_manager import sync_catalog_incremental',
              'tid = int(os.environ["TENANT_ID"])',
              'src = os.environ.get("SOURCE_DIR") or None',
              'up_dir = Path(os.environ["UPLOAD_DIR"])',
              'extras = [p for p in up_dir.iterdir() if p.is_file() and not p.name.startswith(".")] if up_dir.exists() else []',
              'summary = sync_catalog_incremental(Path(src) if src else None, dry_run=False, tenant_id=tid, extra_files=extras)',
              'print(json.dumps(summary, ensure_ascii=False))',
            ].join('\n')
          } else {
            pyScript = [
              'import os, json, sys',
              'from pathlib import Path',
              'sys.path.insert(0, os.path.join(os.environ["ENGINE_ROOT"], "scripts"))',
              'from engine_config import get_tenant_catalog_path',
              'from classify_catalog_products import classify_assets_in_place',
              'tid = int(os.environ["TENANT_ID"])',
              'cat_path = get_tenant_catalog_path(tid)',
              'if not cat_path.exists(): print(json.dumps({"classified": 0})); sys.exit(0)',
              'doc = json.loads(cat_path.read_text(encoding="utf-8"))',
              'assets = doc.get("assets") or []',
              'res = classify_assets_in_place(assets=assets, tenant_id=tid, only_uncategorized=True)',
              'tmp = cat_path.with_suffix(".tmp")',
              'tmp.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")',
              'tmp.replace(cat_path)',
              'print(json.dumps(res if isinstance(res, dict) else {"classified": int(res or 0)}, ensure_ascii=False))',
            ].join('\n')
          }
          const execRes = await execFileAsync(pyBin, ['-c', pyScript], {
            cwd: engineRoot,
            timeout: 120_000,
            env: {
              ...process.env,
              ENGINE_ROOT: engineRoot,
              TENANT_ID: String(scope.company.id),
              SOURCE_DIR: curSettings.sourceDir || '',
              UPLOAD_DIR: uploadDir,
            },
          })
          stdout = execRes.stdout
        }
        _catalogAssetsCache.delete(scope.company.id)
        const refreshed = await store.getSettings()
        const enrichedItems = await enrichCatalogItemsWithThumbnails(
          scope.company.slug,
          scope.company.id,
          refreshed.catalogSummary.items || [],
        )
        return NextResponse.json({
          ok: true,
          result: (() => {
            try { return JSON.parse(stdout.trim()) } catch { return { raw: stdout.trim() } }
          })(),
          settings: {
            ...refreshed,
            catalogSummary: {
              ...refreshed.catalogSummary,
              totalAssets: enrichedItems.length || refreshed.catalogSummary.totalAssets,
              usableAssets: enrichedItems.filter((i) => i.usable !== false).length,
              items: enrichedItems,
            },
          },
        })
      }

      if (body.action === 'update_catalog_asset') {
        const assetId = String(body.assetId || '').trim()
        if (!assetId) {
          throw new VideoDomainError('INVALID_ASSET_ID', '缺少素材 ID。', 400)
        }
        const engineRoot = getEngineWorkspaceRoot()
        const catalogPath = path.join(engineRoot, 'catalogs', `tenant_${scope.company.id}`, 'catalog.json')
        const raw = await readFile(catalogPath, 'utf8').catch(() => '')
        if (!raw) {
          throw new VideoDomainError('CATALOG_NOT_FOUND', '当前企业尚未建立视觉素材索引库。', 404)
        }
        const doc = JSON.parse(raw) as { assets?: Array<Record<string, unknown>>; usable_videos?: number; usable_assets?: number }
        const assets = Array.isArray(doc.assets) ? doc.assets : []
        const hit = assets.find((a) => a && a.asset_id === assetId)
        if (!hit) {
          throw new VideoDomainError('ASSET_NOT_FOUND', '未在当前企业素材库中找到该素材。', 404)
        }
        if (typeof body.categoryDir === 'string' && body.categoryDir.trim()) {
          hit.category_dir = body.categoryDir.trim().slice(0, 40)
        }
        if (typeof body.productType === 'string' && body.productType.trim()) {
          hit.product_type = body.productType.trim().slice(0, 60)
        }
        if (typeof body.usable === 'boolean') {
          hit.usable = body.usable
        }
        const usableCnt = assets.filter((a) => a && a.usable !== false && a.asset_status !== 'missing').length
        doc.usable_videos = usableCnt
        doc.usable_assets = usableCnt
        const tmpPath = `${catalogPath}.tmp`
        await writeFile(tmpPath, JSON.stringify(doc, null, 2), 'utf8')
        await rename(tmpPath, catalogPath)
        _catalogAssetsCache.delete(scope.company.id)

        const curSettings = await store.getSettings()
        const enrichedItems = await enrichCatalogItemsWithThumbnails(
          scope.company.slug,
          scope.company.id,
          curSettings.catalogSummary.items || [],
        )
        return NextResponse.json({
          ok: true,
          settings: {
            ...curSettings,
            catalogSummary: {
              ...curSettings.catalogSummary,
              totalAssets: enrichedItems.length,
              usableAssets: enrichedItems.filter((i) => i.usable !== false).length,
              items: enrichedItems,
            },
          },
        })
      }

      const settings = await store.saveSettings({
        sourceDir: typeof body.sourceDir === 'string' ? body.sourceDir : undefined,
        verifiedFacts: Array.isArray(body.verifiedFacts) ? body.verifiedFacts.map(String) : undefined,
        defaultMaxBudgetCny:
          body.defaultMaxBudgetCny !== undefined ? Number(body.defaultMaxBudgetCny) : undefined,
        allowPaidImageFallback:
          body.allowPaidImageFallback !== undefined
            ? Boolean(body.allowPaidImageFallback)
            : undefined,
        defaultStyleSpec: (body.defaultStyleSpec as Partial<VideoStyleSpec>) || undefined,
        defaultAudioSpec: (body.defaultAudioSpec as Partial<VideoAudioSpec>) || undefined,
        imageAIConfig: (body.imageAIConfig as Partial<VideoImageAIConfig>) || undefined,
        savedPresets: Array.isArray(body.savedPresets)
          ? (body.savedPresets as VideoSavedPreset[])
          : undefined,
        customBgmTracks: Array.isArray(body.customBgmTracks)
          ? (body.customBgmTracks as VideoBgmTrack[])
          : undefined,
      })
      return NextResponse.json({
        settings,
        bgmTracks: [...BUILTIN_BGM_TRACKS, ...settings.customBgmTracks],
      })
    }

    if (request.method === 'POST') {
      const form = await request.formData()
      const file = form.get('file')
      if (!(file instanceof File) || file.size < 1024) {
        throw new VideoDomainError('INVALID_FILE', '请选择有效的视频或图片素材文件。')
      }
      if (file.size > MAX_UPLOAD_VIDEO_BYTES) {
        throw new VideoDomainError('FILE_TOO_LARGE', '单个实拍素材文件上限为 1GB。')
      }
      const uploadCategory = String(form.get('category') || '').trim().slice(0, 40)
      const rawSafeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._\u4e00-\u9fa5-]/g, '_')}`
      const targetDir = path.join(getPrivateVideoStorageRoot(), `tenant_${scope.company.id}`, 'footage')
      const buf = Buffer.from(await file.arrayBuffer())
      const saved = await saveUploadedFileWithHeicConvert(targetDir, rawSafeName, buf, false)
      const safeName = saved.fileName
      const targetPath = saved.filePath

      if (uploadCategory && uploadCategory !== 'auto') {
        const sidecarPath = path.join(targetDir, '.upload_categories.json')
        let sidecarMap: Record<string, string> = {}
        try {
          sidecarMap = JSON.parse(await readFile(sidecarPath, 'utf8')) as Record<string, string>
        } catch {
          sidecarMap = {}
        }
        sidecarMap[safeName] = uploadCategory
        await writeFile(sidecarPath, JSON.stringify(sidecarMap, null, 2), 'utf8').catch(() => {})
      }

      let thumbnailGenerated = false
      const thumbPath = path.join(targetDir, '.thumbs', `${safeName}.jpg`)
      if (UPLOADED_VIDEO_EXT_RE.test(safeName)) {
        thumbnailGenerated = await generateUploadedVideoThumbnail(targetPath, thumbPath)
      } else if (UPLOADED_IMAGE_EXT_RE.test(safeName)) {
        thumbnailGenerated = await generateUploadedImageThumbnail(targetPath, thumbPath)
      }

      invalidateUploadedFootageCache(scope.company.id)
      const uploadedFootage = await listTenantUploadedFootage(scope.company.id, scope.company.slug)
      return NextResponse.json(
        {
          uploadedPath: targetPath,
          thumbnailGenerated,
          convertedFromHeic: saved.convertedFromHeic,
          uploadedFootage,
        },
        { status: 201 },
      )
    }

    return NextResponse.json({ message: '不支持的请求方法。' }, { status: 405 })
  } catch (error) {
    return jsonError(error)
  }
}

/**
 * 配音在线试听、背景音乐流式试听、自定义音乐/配音/参考图上传及分镜 AI 图缩略预览接口
 */
export async function handleVideoAudioAPI(request: Request, companySlug: string) {
  try {
    const scope = await workspaceSettingsScope(companySlug, settingsEditorRoles, 'video')
    if (scope.error) return scope.error

    const pool = (scope.payload.db as unknown as PostgresAdapter).pool
    const store = createVideoTenantStore(pool, scope.company.id, scope.user.id)
    const engineRoot = getEngineWorkspaceRoot()

    if (request.method === 'GET') {
      const url = new URL(request.url)
      const kind = url.searchParams.get('kind') || 'bgm'

      if (kind === 'shot_img' || kind === 'network_frame') {
        const jobCode = String(url.searchParams.get('job') || '').replace(/[^a-zA-Z0-9_-]/g, '')
        const fileName = String(url.searchParams.get('file') || '').replace(/[^a-zA-Z0-9._-]/g, '')
        if (!jobCode || !fileName || (kind === 'network_frame' && !/^net_commons_video_[0-9]+\.[0-3]\.jpg$/.test(fileName))) {
          throw new VideoDomainError('INVALID_PARAM', '缺少图片文件名参数。', 400)
        }
        const imgPath = path.join(
          engineRoot,
          'workspaces',
          `tenant_${scope.company.id}`,
          jobCode,
          kind === 'network_frame' ? 'network' : 'supplements',
          fileName,
        )
        const info = await stat(imgPath).catch(() => null)
        if (!info?.isFile()) {
          return NextResponse.json({ message: '图片尚未生成' }, { status: 404 })
        }
        const mime = fileName.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg'
        const stream = createReadStream(imgPath)
        return new Response(Readable.toWeb(stream) as ReadableStream, {
          status: 200,
          headers: {
            'Content-Type': mime,
            'Content-Length': String(info.size),
            'Cache-Control': 'private, no-cache',
          },
        })
      }

      // 默认 kind === 'bgm'：安全流式试听音乐库曲目
      const rel = String(url.searchParams.get('rel') || '')
      if (!rel.startsWith('bgm/') || rel.includes('..')) {
        throw new VideoDomainError('INVALID_BGM_PATH', '非法的音乐路径。', 400)
      }
      // 若为租户私有音乐，仅允许本租户访问
      if (rel.startsWith('bgm/tenant_') && !rel.startsWith(`bgm/tenant_${scope.company.id}/`)) {
        throw new VideoDomainError('FORBIDDEN_BGM', '无权访问其他企业的自定义音乐。', 403)
      }

      let bgmPath = path.join(engineRoot, 'public', rel)
      let fInfo = await stat(bgmPath).catch(() => null)
      if (!fInfo?.isFile()) {
        bgmPath = path.join(engineRoot, 'assets', rel)
        fInfo = await stat(bgmPath).catch(() => null)
      }
      if (!fInfo?.isFile()) {
        throw new VideoDomainError('BGM_MISSING', '未找到该音乐文件。', 404)
      }
      const mime = bgmPath.endsWith('.wav') ? 'audio/wav' : 'audio/mpeg'
      const stream = createReadStream(bgmPath)
      return new Response(Readable.toWeb(stream) as ReadableStream, {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Content-Length': String(fInfo.size),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'private, max-age=300',
        },
      })
    }

    if (request.method === 'POST') {
      const contentType = request.headers.get('content-type') || ''

      if (contentType.includes('multipart/form-data')) {
        const form = await request.formData()
        const uploadKind = String(form.get('uploadKind') || 'bgm')
        const file = form.get('file')
        if (!(file instanceof File) || file.size < 512) {
          throw new VideoDomainError('INVALID_FILE', '请选择有效的音频或参考图文件。')
        }
        const safeBase = file.name.replace(/[^a-zA-Z0-9._\u4e00-\u9fa5-]/g, '_')
        const buf = Buffer.from(await file.arrayBuffer())

        if (uploadKind === 'bgm') {
          const relDir = `bgm/tenant_${scope.company.id}`
          const absDir = path.join(engineRoot, 'public', relDir)
          await mkdir(absDir, { recursive: true })
          const fileName = `${Date.now()}_${safeBase}`
          const absPath = path.join(absDir, fileName)
          await writeFile(absPath, buf)

          let durationSec = 60
          try {
            const { stdout } = await execFileAsync('ffprobe', [
              '-v',
              'error',
              '-show_entries',
              'format=duration',
              '-of',
              'default=noprint_wrappers=1:nokey=1',
              absPath,
            ])
            durationSec = Number(Number(stdout.trim() || 60).toFixed(1))
          } catch {
            // 保留默认时长
          }

          const title =
            String(form.get('title') || '').trim() || file.name.replace(/\.[^.]+$/, '')
          const category = String(form.get('category') || '企业自有配乐').trim()
          const licenseSource =
            String(form.get('licenseSource') || '').trim() ||
            `企业自主上传（${new Date().toLocaleDateString('zh-CN')} 登记自有商用授权）`

          const settings = await store.getSettings()
          const newTrack: VideoBgmTrack = {
            id: `custom_${Date.now()}`,
            title,
            category,
            relPath: `${relDir}/${fileName}`,
            durationSec,
            licenseStatus: 'tenant_uploaded',
            licenseSource,
            isCustom: true,
            uploadedAt: new Date().toISOString(),
          }
          const updatedSettings = await store.saveSettings({
            customBgmTracks: [newTrack, ...settings.customBgmTracks],
          })
          return NextResponse.json(
            {
              track: newTrack,
              bgmTracks: [...BUILTIN_BGM_TRACKS, ...updatedSettings.customBgmTracks],
            },
            { status: 201 },
          )
        }

        if (uploadKind === 'voice') {
          const projectId = String(form.get('projectId') || '')
          const shotId = String(form.get('shotId') || 'shot_01')
          const project = await store.getProject(projectId)
          if (!project) throw new VideoDomainError('NOT_FOUND', '未找到目标视频任务。', 404)

          const voiceDir = path.join(
            engineRoot,
            'workspaces',
            `tenant_${scope.company.id}`,
            project.jobCode,
            'custom_voices',
          )
          await mkdir(voiceDir, { recursive: true })
          const targetPath = path.join(voiceDir, `${shotId}_${Date.now()}_${safeBase}`)
          await writeFile(targetPath, buf)

          const updated = await store.updateShotAndQueue(projectId, {
            shotId,
            customVoicePath: targetPath,
            autoRun: false,
          })
          return NextResponse.json(
            { item: updated, uploadedVoicePath: targetPath },
            { status: 201 },
          )
        }

        if (uploadKind === 'reference_image') {
          const refDir = path.join(
            getPrivateVideoStorageRoot(),
            `tenant_${scope.company.id}`,
            'references',
          )
          const saved = await saveUploadedFileWithHeicConvert(
            refDir,
            `${Date.now()}_${safeBase}`,
            buf,
            false,
          )
          return NextResponse.json(
            {
              referenceImagePath: saved.filePath,
              fileName: saved.fileName,
              convertedFromHeic: saved.convertedFromHeic,
            },
            { status: 201 },
          )
        }

        throw new VideoDomainError('UNKNOWN_UPLOAD', '未知的上传类型。', 400)
      }

      // JSON POST: 在线实时配音试听（带本地哈希缓存）
      const body = (await request.json()) as Record<string, unknown>
      if (body.action === 'preview_tts') {
        const store = createVideoTenantStore(
          (scope.payload.db as unknown as PostgresAdapter).pool, scope.company.id, scope.user.id,
        )
        const settings = await store.getSettings()
        let voicePatch: Partial<VideoAudioSpec>
        try {
          voicePatch = voiceConfigPatch({
            ttsProvider: body.ttsProvider, geminiTtsVoice: body.geminiTtsVoice,
            ttsVoice: body.voice, ttsRate: body.rate,
          })
        } catch (error) {
          throw new VideoDomainError('INVALID_VOICE_CONFIG', (error as Error).message, 400)
        }
        const audioSpec = { ...settings.defaultAudioSpec, ...voicePatch }
        const text = String(body.text || '每一处真实细节，都值得认真呈现。').trim().slice(0, 120)
        const requestPayload = { tenantId: scope.company.id, text, audioSpec }
        const keySignature = audioSpec.ttsProvider === 'gemini_flash_lite_tts'
          ? createHash('sha256').update(await readTtsKey(engineRoot, scope.company.id)).digest('hex') : ''
        const cacheKey = createHash('sha256').update(JSON.stringify({ ...requestPayload, keySignature })).digest('hex').slice(0, 20)
        const cacheDir = path.join(getPrivateVideoStorageRoot(), `tenant_${scope.company.id}`, 'tts-preview')
        await mkdir(cacheDir, { recursive: true })
        const wavPath = path.join(cacheDir, `${cacheKey}.wav`)
        const metaPath = `${wavPath}.json`
        let outcome: { providerUsed?: string; fallbackReason?: string } = {}
        try { outcome = JSON.parse(await readFile(metaPath, 'utf8')) } catch { /* no cached outcome */ }
        const cached = await stat(wavPath).catch(() => null)
        // Do not cache Gemini failures as successful Gemini previews.
        if (!cached?.isFile() || !outcome.providerUsed || outcome.fallbackReason) {
          let stdout = ''
          if (getVideoEngineRpcSocket()) {
            let rpcRes
            try {
              rpcRes = await callVideoEngineRpc(
                'tts_preview',
                { stdinJson: { ...requestPayload, outPath: wavPath } },
                90_000,
                getWorkerSecret(),
              )
            } catch {
              throw new Error('配音引擎暂不可用。')
            }
            if (rpcRes.exitCode !== 0) {
              throw new Error('配音试听失败，请检查配音引擎与网络。')
            }
            stdout = rpcRes.stdout
          } else {
            const pyBin = path.join(engineRoot, '.venv', 'bin', 'python')
            stdout = await new Promise<string>((resolve, reject) => {
              const child = spawn(pyBin, ['scripts/speech_provider.py'], { cwd: engineRoot, stdio: ['pipe', 'pipe', 'pipe'] })
              let output = ''
              const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('配音试听超时，请重试。')) }, 90_000)
              child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString('utf8') })
              child.stderr.resume()
              child.on('error', () => { clearTimeout(timer); reject(new Error('配音引擎暂不可用。')) })
              child.on('close', (code) => {
                clearTimeout(timer)
                if (code !== 0) reject(new Error('配音试听失败，请检查配音引擎与网络。'))
                else resolve(output)
              })
              child.stdin.on('error', () => {})
              child.stdin.end(JSON.stringify({ ...requestPayload, outPath: wavPath }))
            })
          }
          outcome = JSON.parse(stdout.trim())
          await writeFile(metaPath, JSON.stringify(outcome))
        }

        const finalStat = await stat(wavPath)
        const stream = createReadStream(wavPath)
        return new Response(Readable.toWeb(stream) as ReadableStream, {
          status: 200,
          headers: {
            'Content-Type': 'audio/wav',
            'X-TTS-Provider': outcome.providerUsed || 'edge_tts',
            'Content-Length': String(finalStat.size),
            'Cache-Control': 'private, max-age=600',
          },
        })
      }
    }

    return NextResponse.json({ message: '不支持的请求方法。' }, { status: 405 })
  } catch (error) {
    return jsonError(error)
  }
}

/**
 * AI 生图设置中心接口：如实展示各生图服务商连接状态、安全保存密钥与连通性实测
 */
export async function handleVideoImageAIAPI(request: Request, companySlug: string) {
  try {
    const scope = await workspaceSettingsScope(companySlug, settingsEditorRoles, 'video')
    if (scope.error) return scope.error

    const pool = (scope.payload.db as unknown as PostgresAdapter).pool
    const store = createVideoTenantStore(pool, scope.company.id, scope.user.id)
    const engineRoot = getEngineWorkspaceRoot()

    const tenantSuffix = `__tenant_${scope.company.id}`
    const tenantGeminiKeyName = `GEMINI_API_KEY${tenantSuffix}`
    const tenantGeminiModelName = `GEMINI_IMAGE_MODEL${tenantSuffix}`
    const tenantGeminiSizeName = `GEMINI_IMAGE_SIZE${tenantSuffix}`

    const buildDirectorStatus = (secrets: Record<string, string>) => {
      const tenantKey = secrets[tenantGeminiKeyName] || ''
      const globalKey = secrets.GEMINI_DIRECTOR_API_KEY || ''
      return {
        connected: Boolean(tenantKey || globalKey),
        source: tenantKey ? 'tenant' : globalKey ? 'global' : 'none',
        tenantConnected: Boolean(tenantKey),
        globalConnected: Boolean(globalKey),
        tenantMaskedKey: maskSecret(tenantKey),
        globalMaskedKey: maskSecret(globalKey),
        model: 'gemini-4-hydrogen',
      } as const
    }

    const buildProvidersStatus = async (
      cfg: VideoImageAIConfig,
      secretsOverride?: Record<string, string>,
    ): Promise<VideoImageProviderStatus[]> => {
      const secrets = secretsOverride || (await readEngineEnvAndRuntimeSecrets())
      const hfToken = secrets.HF_TOKEN || ''
      // Nano Banana 3 密钥按公司严格隔离，仅当前企业手动配置过才可用
      const geminiKey = secrets[tenantGeminiKeyName] || ''
      const geminiSize = cfg.geminiImageSize === '2K' ? '2K' : '1K'

      return [
        {
          id: 'hf_flux_free',
          name: 'HuggingFace FLUX.1-schnell',
          tierLabel: '免费 · 全公司通用',
          connected: true,
          authMode: hfToken ? '已配置 HF_TOKEN' : '免密匿名模式',
          maskedKey: maskSecret(hfToken),
          unitPriceLabel: '免费',
          models: ['black-forest-labs/FLUX.1-schnell'],
          statusNote: '云端免费开源生图，所有公司通用。',
        },
        {
          id: 'gemini_nano_banana',
          name: 'Google Nano Banana 3',
          tierLabel: '本企业专属配置',
          connected: Boolean(geminiKey),
          authMode: geminiKey ? '已配置本企业密钥' : '未配置',
          maskedKey: maskSecret(geminiKey),
          unitPriceLabel: `${geminiSize} · 按量计费`,
          models: ['gemini-nano-banana-3'],
          statusNote: geminiKey
            ? `高精度中文生图与参考图融合（当前 ${geminiSize}）。`
            : '点击右上角「配置 API Key」为当前企业单独配置后可用。',
        },
      ]
    }

    if (request.method === 'GET') {
      const [settings, projects, secrets] = await Promise.all([
        store.getSettings(),
        store.listProjects('', ''),
        readEngineEnvAndRuntimeSecrets(),
      ])
      const providers = await buildProvidersStatus(settings.imageAIConfig, secrets)
      const directorStatus = buildDirectorStatus(secrets)

      // 汇总本企业近期视频分镜中的 AI 生图记录与状态
      const recentRecords: Array<Record<string, unknown>> = []
      for (const p of projects.slice(0, 15)) {
        for (const s of p.manifest?.shots || []) {
          if ((s.sourceKind === 'ai_image' || s.sourceKind === 'before_after_pair') && s.aiImage) {
            const fileName = s.aiImage.fileName
            const absImg = path.join(
              engineRoot,
              'workspaces',
              `tenant_${scope.company.id}`,
              p.jobCode,
              'supplements',
              fileName,
            )
            const exists = Boolean(await stat(absImg).catch(() => null))
            recentRecords.push({
              projectId: p.id,
              jobCode: p.jobCode,
              projectTitle: p.shortTitle || p.title,
              shotId: s.shotId,
              fileName,
              prompt: s.aiImage.prompt,
              providerUsed: s.aiImage.lastProviderUsed || (exists ? '已就绪图片' : '待生成'),
              ready: exists,
              lastError: s.aiImage.lastError || '',
              previewUrl: exists
                ? `/api/workspace/${encodeURIComponent(companySlug)}/video/audio?kind=shot_img&job=${encodeURIComponent(p.jobCode)}&file=${encodeURIComponent(fileName)}`
                : null,
            })
          }
        }
      }

      return NextResponse.json({
        imageAIConfig: settings.imageAIConfig,
        providers,
        directorStatus,
        recentRecords,
      })
    }

    if (request.method === 'PUT') {
      const body = (await request.json()) as Record<string, unknown>
      const keyPatch: Record<string, string | null> = {}
      if (typeof body.hfToken === 'string') {
        keyPatch.HF_TOKEN = body.hfToken.trim() ? body.hfToken.trim() : null
      }
      if (typeof body.geminiApiKey === 'string') {
        keyPatch[tenantGeminiKeyName] = body.geminiApiKey.trim() ? body.geminiApiKey.trim() : null
      }
      if (typeof body.globalDirectorApiKey === 'string') {
        keyPatch.GEMINI_DIRECTOR_API_KEY = body.globalDirectorApiKey.trim()
          ? body.globalDirectorApiKey.trim()
          : null
      }
      if (body.clearKey === 'HF_TOKEN') keyPatch.HF_TOKEN = null
      if (body.clearKey === 'GEMINI_API_KEY') keyPatch[tenantGeminiKeyName] = null
      if (body.clearKey === 'GEMINI_DIRECTOR_API_KEY') keyPatch.GEMINI_DIRECTOR_API_KEY = null

      if (Object.keys(keyPatch).length > 0) {
        await saveEngineRuntimeSecrets(keyPatch)
      }

      const cfgPatch = (body.imageAIConfig as Partial<VideoImageAIConfig>) || {}
      const runtimeModelPatch: Record<string, string | null> = {}
      if (cfgPatch.geminiModel) {
        runtimeModelPatch[tenantGeminiModelName] = cfgPatch.geminiModel
      }
      if (cfgPatch.geminiImageSize) {
        runtimeModelPatch[tenantGeminiSizeName] = cfgPatch.geminiImageSize
      }
      if (Object.keys(runtimeModelPatch).length > 0) {
        await saveEngineRuntimeSecrets(runtimeModelPatch)
      }

      const settings = await store.saveSettings({
        imageAIConfig: cfgPatch,
        allowPaidImageFallback:
          cfgPatch.allowPaidFallback !== undefined ? Boolean(cfgPatch.allowPaidFallback) : undefined,
      })
      const secrets = await readEngineEnvAndRuntimeSecrets()
      const providers = await buildProvidersStatus(settings.imageAIConfig, secrets)
      const directorStatus = buildDirectorStatus(secrets)
      return NextResponse.json({ imageAIConfig: settings.imageAIConfig, providers, directorStatus })
    }

    if (request.method === 'POST') {
      const body = (await request.json()) as Record<string, unknown>
      const providerId = String(body.providerId || 'hf_flux_free')
      const secrets = await readEngineEnvAndRuntimeSecrets()

      if (providerId === 'hf_flux_free') {
        try {
          let stdout = ''
          if (getVideoEngineRpcSocket()) {
            const rpcRes = await callVideoEngineRpc('hf_probe', {}, 22_000, getWorkerSecret())
            if (rpcRes.exitCode !== 0) {
              throw new Error(rpcRes.stderr || 'HuggingFace 探针执行失败')
            }
            stdout = rpcRes.stdout
          } else {
            const pyBin = path.join(engineRoot, '.venv', 'bin', 'python')
            const pyProbe = [
              'import sys; sys.path.insert(0, "scripts")',
              'from providers.image_providers import HuggingFaceFluxFreeAdapter',
              'ad = HuggingFaceFluxFreeAdapter()',
              'ad._get_client(force_reconnect=True)',
              'print("OK|" + ("token" if ad.has_token else "anon"))',
            ].join('; ')
            const execRes = await execFileAsync(pyBin, ['-c', pyProbe], {
              cwd: engineRoot,
              timeout: 22_000,
            })
            stdout = execRes.stdout
          }
          const mode = stdout.includes('token') ? 'Token 认证模式' : '免密匿名模式'
          return NextResponse.json({
            ok: true,
            message: `HuggingFace FLUX.1-schnell 空间握手成功（${mode}，零费用）。`,
          })
        } catch (e) {
          return NextResponse.json({
            ok: false,
            message: `连接受阻：${e instanceof Error ? e.message.slice(0, 140) : '网络超时'}`,
          })
        }
      }

      if (providerId === 'gemini_director') {
        const tenantKey = secrets[tenantGeminiKeyName] || ''
        const globalKey = secrets.GEMINI_DIRECTOR_API_KEY || ''
        const key = tenantKey || globalKey
        if (!key) {
          return NextResponse.json({
            ok: false,
            message: '尚未配置本公司或全公司共享的 Gemini 编导密钥，请先点击「配置 API Key」录入。',
          })
        }
        const resp = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen',
          {
            headers: { 'x-goog-api-key': key },
          },
        ).catch(() => null)
        if (resp?.ok) {
          const sourceLabel = tenantKey ? '本公司专属密钥' : '全公司共享编导密钥'
          return NextResponse.json({
            ok: true,
            message: `Gemini 4 Hydrogen 编导密钥验证通过（使用${sourceLabel}）。`,
          })
        }
        return NextResponse.json({
          ok: false,
          message: `Gemini 编导密钥校验未通过 (HTTP ${resp?.status || '网络连接失败'})，请检查密钥与网络。`,
        })
      }

      if (providerId === 'gemini_nano_banana') {
        const key = secrets[tenantGeminiKeyName] || ''
        if (!key) {
          return NextResponse.json({
            ok: false,
            message: '当前企业尚未配置 GEMINI_API_KEY，请先点击「配置 API Key」录入。',
          })
        }
        const model = secrets[tenantGeminiModelName] || 'gemini-nano-banana-3'
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}`,
          {
            headers: { 'x-goog-api-key': key },
          },
        ).catch(() => null)
        if (resp?.ok) {
          return NextResponse.json({
            ok: true,
            message: `Google Nano Banana 3 (${model}) 密钥验证通过，随时可用。`,
          })
        }
        return NextResponse.json({
          ok: false,
          message: `Google Gemini 密钥校验未通过 (HTTP ${resp?.status || '网络连接失败'})，请检查密钥与网络。`,
        })
      }

      return NextResponse.json({ ok: false, message: '未知的生图服务商标识。' }, { status: 400 })
    }

    return NextResponse.json({ message: '不支持的请求方法。' }, { status: 405 })
  } catch (error) {
    return jsonError(error)
  }
}

/**
 * 租户隔离校验的成片、封面、字幕、文案安全预览与下载接口（支持 HTTP Range 拖动播放）
 */
export async function handleVideoDownload(request: Request, companySlug: string, id: string) {
  try {
    const scope = await workspaceSettingsScope(companySlug, settingsEditorRoles, 'video')
    if (scope.error) return scope.error

    const pool = (scope.payload.db as unknown as PostgresAdapter).pool
    const store = createVideoTenantStore(pool, scope.company.id, scope.user.id)
    const project = await store.getProject(id)
    if (!project) throw new VideoDomainError('NOT_FOUND', '无权访问或未找到该视频任务。', 404)

    const url = new URL(request.url)
    const kind = url.searchParams.get('kind') || 'video'
    const download = url.searchParams.get('download') === '1'
    const safePrefix = (project.shortTitle || project.jobCode).replace(/[^\w\u4e00-\u9fa5-]+/g, '_')

    if (kind === 'srt') {
      const srtText = project.deliverables.srtText || ''
      return new Response(srtText, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${safePrefix}.srt`)}`,
          'Cache-Control': 'private, no-store',
        },
      })
    }

    if (kind === 'copy') {
      const copyText = project.deliverables.publishCopy || ''
      return new Response(copyText, {
        status: 200,
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${safePrefix}_文案.md`)}`,
          'Cache-Control': 'private, no-store',
        },
      })
    }

    const filePath = kind === 'cover' ? project.deliverables.coverUrl : project.deliverables.videoUrl
    if (!filePath) throw new VideoDomainError('ARTIFACT_NOT_READY', '该产物尚未生成完成。', 404)

    const fileInfo = await stat(filePath).catch(() => null)
    if (!fileInfo?.isFile()) throw new VideoDomainError('FILE_MISSING', '本地产物文件不存在。', 404)

    const mime = kind === 'cover' ? 'image/jpeg' : 'video/mp4'
    const ext = kind === 'cover' ? 'jpg' : 'mp4'
    const disposition = download
      ? `attachment; filename*=UTF-8''${encodeURIComponent(`${safePrefix}.${ext}`)}`
      : 'inline'

    const rangeHeader = request.headers.get('range')
    if (rangeHeader && kind === 'video') {
      const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader)
      if (match) {
        const start = Number(match[1])
        const end = match[2] ? Math.min(Number(match[2]), fileInfo.size - 1) : fileInfo.size - 1
        if (start >= 0 && start <= end && start < fileInfo.size) {
          const stream = createReadStream(filePath, { start, end })
          return new Response(Readable.toWeb(stream) as ReadableStream, {
            status: 206,
            headers: {
              'Content-Type': mime,
              'Content-Length': String(end - start + 1),
              'Content-Range': `bytes ${start}-${end}/${fileInfo.size}`,
              'Accept-Ranges': 'bytes',
              'Cache-Control': 'private, no-store',
            },
          })
        }
      }
    }

    const stream = createReadStream(filePath)
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Length': String(fileInfo.size),
        'Accept-Ranges': 'bytes',
        'Content-Disposition': disposition,
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (error) {
    return jsonError(error)
  }
}

/**
 * Worker 节点专用通信接口（领单 claim / 心跳与实时进度 heartbeat / 完成归档 complete）
 */
export async function handleVideoWorkerAPI(request: Request, action: string) {
  try {
    if (request.method !== 'POST') {
      return NextResponse.json({ message: '仅允许 POST 请求。' }, { status: 405 })
    }
    if (!verifyWorkerAuth(request)) {
      return NextResponse.json({ message: 'Worker 认证密钥无效。' }, { status: 401 })
    }

    const payload = await getPayload({ config })
    const pool = (payload.db as unknown as PostgresAdapter).pool
    const queue = createVideoWorkerQueue(pool)
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>

    if (action === 'claim') {
      const workerNode = String(body.workerNode || 'mac-local-worker').slice(0, 100)
      const workerPid =
        typeof body.pid === 'number' && Number.isInteger(body.pid) ? body.pid : null
      const claimed = await queue.claimNext(workerNode)
      await recordVideoWorkerHeartbeat({
        workerNode,
        pid: workerPid,
        state: claimed ? 'busy' : 'idle',
        activeProjectId: claimed ? claimed.project.id : null,
      })
      if (!claimed) {
        return NextResponse.json({ claimed: null })
      }

      const useKb = claimed.project.creativeBrief?.useKnowledgeBase !== false
      const [ctx, uploaded] = await Promise.all([
        fetchTenantProductsAndKnowledge(
          pool,
          claimed.tenant.id,
          claimed.project.productIds,
          claimed.project.topicPrompt,
          useKb,
        ),
        listTenantUploadedFootage(claimed.tenant.id),
      ])

      const mergedFacts = [
        ...claimed.tenantSettings.verifiedFacts,
        ...ctx.chosenProducts.map(
          (p) => `主推产品：${p.title}${p.summary ? `（${p.summary.slice(0, 90)}）` : ''}`,
        ),
        ...ctx.knowledgeExcerpts.map((ex) => `企业知识库核实资料：${ex}`),
      ]

      return NextResponse.json({
        claimed: {
          ...claimed,
          mergedVerifiedFacts: mergedFacts,
          uploadedFootagePaths: uploaded.map((u) => u.path),
        },
      })
    }

    if (action === 'heartbeat') {
      const projectId = String(body.projectId || '')
      const leaseOwner = String(body.leaseOwner || '')
      const workerNode = String(body.workerNode || leaseOwner.split(':')[0] || 'mac-local-worker').slice(0, 100)
      const workerPid =
        typeof body.pid === 'number' && Number.isInteger(body.pid) ? body.pid : null
      await recordVideoWorkerHeartbeat({
        workerNode,
        pid: workerPid,
        state: 'busy',
        activeProjectId: projectId || null,
      })
      const alive = await queue.heartbeat(projectId, leaseOwner, {
        workflowState: body.workflowState as Record<string, unknown> | undefined,
        manifest: body.manifest as Record<string, unknown> | undefined,
        spentCny: body.spentCny !== undefined ? Number(body.spentCny) : undefined,
      })
      return NextResponse.json({ alive })
    }

    if (action === 'complete') {
      const projectId = String(body.projectId || '')
      const leaseOwner = String(body.leaseOwner || '')
      const finalStatus = String(body.finalStatus || 'completed') as VideoProjectStatus
      const deliverables = (body.deliverables || {}) as VideoDeliverables

      if (deliverables.srtText === undefined && typeof body.srtPath === 'string' && body.srtPath) {
        deliverables.srtText = await readFile(body.srtPath, 'utf8').catch(() => '')
      }
      if (
        deliverables.publishCopy === undefined &&
        typeof body.copywritingPath === 'string' &&
        body.copywritingPath
      ) {
        deliverables.publishCopy = await readFile(body.copywritingPath, 'utf8').catch(() => '')
      }

      const item = await queue.finish(projectId, leaseOwner, {
        finalStatus,
        shortTitle: typeof body.shortTitle === 'string' ? body.shortTitle : undefined,
        revision: body.revision !== undefined ? Number(body.revision) : undefined,
        manifest: body.manifest as Record<string, unknown> | undefined,
        workflowState: body.workflowState as Record<string, unknown> | undefined,
        deliverables,
        spentCny: body.spentCny !== undefined ? Number(body.spentCny) : undefined,
        lastError: typeof body.lastError === 'string' ? body.lastError : null,
        catalogSnapshot: body.catalogSnapshot as Record<string, unknown> | undefined,
      })
      await recordVideoWorkerHeartbeat({
        workerNode: leaseOwner.split(':')[0] || 'mac-local-worker',
        state: 'idle',
        activeProjectId: null,
      })
      return NextResponse.json({ item })
    }

    return NextResponse.json({ message: `未知的 Worker 操作: ${action}` }, { status: 404 })
  } catch (error) {
    return jsonError(error)
  }
}

/**
 * 多企业严格隔离的实拍素材关键帧缩略图流式接口（直接复用 catalog/keyframes_full 与租户目录，零原片扫描）
 */
export async function handleVideoMaterialThumbnail(request: Request, companySlug: string) {
  try {
    const scope = await workspaceSettingsScope(companySlug, settingsEditorRoles, 'video')
    if (scope.error) return scope.error

    const url = new URL(request.url)
    const uploadedName = (url.searchParams.get('uploaded') || '').trim()
    if (uploadedName) {
      if (
        uploadedName.length > 220 ||
        uploadedName.includes('..') ||
        uploadedName.includes('/') ||
        uploadedName.includes('\\')
      ) {
        throw new VideoDomainError('INVALID_FILE_NAME', '非法的上传素材文件名。', 400)
      }
      const footageDir = path.resolve(
        getPrivateVideoStorageRoot(),
        `tenant_${scope.company.id}`,
        'footage',
      )
      const isDirectImg = UPLOADED_IMAGE_EXT_RE.test(uploadedName)
      const thumbFile = path.resolve(footageDir, '.thumbs', `${uploadedName}.jpg`)
      let candidatePath = thumbFile
      let fileInfo = await stat(thumbFile).catch(() => null)
      if (!fileInfo?.isFile() && isDirectImg) {
        const rawImgPath = path.resolve(footageDir, uploadedName)
        if (rawImgPath.startsWith(`${footageDir}${path.sep}`)) {
          const rawInfo = await stat(rawImgPath).catch(() => null)
          if (rawInfo?.isFile()) {
            const ok = await generateUploadedImageThumbnail(rawImgPath, thumbFile)
            if (ok) {
              fileInfo = await stat(thumbFile).catch(() => null)
            } else {
              candidatePath = rawImgPath
              fileInfo = rawInfo
            }
          }
        }
      }
      if (!candidatePath.startsWith(`${footageDir}${path.sep}`)) {
        throw new VideoDomainError('FORBIDDEN_THUMBNAIL_PATH', '缩略图路径超出当前企业隔离范围。', 403)
      }
      if (!fileInfo?.isFile()) {
        return NextResponse.json({ message: '未找到该上传素材的缩略图。' }, { status: 404 })
      }
      const mime = candidatePath.toLowerCase().endsWith('.png')
        ? 'image/png'
        : candidatePath.toLowerCase().endsWith('.webp')
          ? 'image/webp'
          : 'image/jpeg'
      const stream = createReadStream(candidatePath)
      return new Response(Readable.toWeb(stream) as ReadableStream, {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Content-Length': String(fileInfo.size),
          'Cache-Control': 'private, max-age=86400',
        },
      })
    }

    const assetId = (url.searchParams.get('assetId') || '').trim()
    const idxRaw = Number(url.searchParams.get('idx') || '0')
    const idx = Number.isFinite(idxRaw) && idxRaw >= 0 ? Math.floor(idxRaw) : 0

    if (!assetId || assetId.length > 160 || assetId.includes('..') || assetId.includes('/')) {
      throw new VideoDomainError('INVALID_ASSET_ID', '非法的素材标识。', 400)
    }

    // 严格仅从当前企业 tenant_{company.id} 的隔离缓存 catalog 索引中 O(1) 查找资产，杜绝跨企业越权与重复磁盘解析
    const catalogEntry = await loadTenantCatalogCacheEntry(scope.company.id)
    const matched = catalogEntry.byId.get(assetId)
    if (!matched) {
      return NextResponse.json({ message: '当前企业素材库中未找到该资产。' }, { status: 404 })
    }

    const kfs = Array.isArray(matched.keyframes) ? matched.keyframes.filter(Boolean) : []
    if (!kfs.length) {
      return NextResponse.json({ message: '该素材暂无可用关键帧缩略图。' }, { status: 404 })
    }

    const chosenPath = path.resolve(kfs[Math.min(idx, kfs.length - 1)])
    const engineRoot = path.resolve(getEngineWorkspaceRoot())
    const allowedRoots = [
      path.join(engineRoot, 'catalog'),
      path.join(engineRoot, 'catalogs', `tenant_${scope.company.id}`),
    ]
    const inAllowedRoot = allowedRoots.some(
      (root) => chosenPath === root || chosenPath.startsWith(`${root}${path.sep}`),
    )
    if (!inAllowedRoot) {
      throw new VideoDomainError('FORBIDDEN_THUMBNAIL_PATH', '缩略图路径超出允许范围。', 403)
    }

    const fileInfo = await stat(chosenPath).catch(() => null)
    if (!fileInfo?.isFile()) {
      return NextResponse.json({ message: '关键帧缩略图文件不存在。' }, { status: 404 })
    }

    const mime = chosenPath.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg'
    const stream = createReadStream(chosenPath)
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Length': String(fileInfo.size),
        'Cache-Control': 'private, max-age=86400',
      },
    })
  } catch (error) {
    return jsonError(error)
  }
}

/**
 * 多企业严格隔离的网络实景素材搜索与无水印导入接口（支持抖音 / B站关键词搜索 + 人工挑选入库）
 */
export async function handleVideoMaterialCollect(request: Request, companySlug: string) {
  try {
    if (request.method !== 'POST') {
      return NextResponse.json({ message: '仅允许 POST 请求。' }, { status: 405 })
    }
    const scope = await workspaceSettingsScope(companySlug, settingsEditorRoles, 'video')
    if (scope.error) return scope.error

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const action = String(body.action || 'search')
    const engineRoot = getEngineWorkspaceRoot()
    const pyBin = path.join(engineRoot, '.venv', 'bin', 'python')
    const scriptPath = path.join(engineRoot, 'scripts', 'net_media_collector.py')

    if (action === 'search') {
      const platform =
        body.platform === 'commons_video' ? 'commons_video' : body.platform === 'commons' ? 'commons' : body.platform === 'youtube'
          ? 'youtube'
          : body.platform === 'bilibili'
            ? 'bilibili'
            : 'douyin'
      const keyword = String(body.keyword || '').trim().slice(0, 80)
      const limit = Math.max(1, Math.min(Number(body.limit || 8) || 8, 12))
      if (!keyword) {
        throw new VideoDomainError('EMPTY_KEYWORD', '请输入要搜集的素材关键词。', 400)
      }

      const rpcArgs = ['search', '--platform', platform, '--keyword', keyword, '--limit', String(limit)]
      let stdout = ''
      if (getVideoEngineRpcSocket()) {
        const rpcRes = await callVideoEngineRpc('net_media', { args: rpcArgs }, 55_000, getWorkerSecret())
        if (rpcRes.exitCode !== 0) {
          throw new Error(rpcRes.stderr || '素材搜索失败')
        }
        stdout = rpcRes.stdout
      } else {
        const execRes = await execFileAsync(
          pyBin,
          [scriptPath, ...rpcArgs],
          { cwd: engineRoot, env: { ...process.env, PATH: process.env.PATH + ':/opt/homebrew/bin:/usr/local/bin' }, timeout: 55_000, maxBuffer: 4 * 1024 * 1024 },
        )
        stdout = execRes.stdout
      }
      const parsed = JSON.parse((stdout || '').trim() || '{"ok":false,"items":[]}')
      return NextResponse.json(parsed)
    }

    if (action === 'import') {
      const platform =
        body.platform === 'commons_video' ? 'commons_video' : body.platform === 'commons' ? 'commons' : body.platform === 'youtube'
          ? 'youtube'
          : body.platform === 'bilibili'
            ? 'bilibili'
            : body.platform === 'url'
              ? 'url'
              : 'douyin'
      const title = String(body.title || '网络实拍素材').trim().slice(0, 80)
      const videoId = String(body.id || '').trim().slice(0, 80)
      const pageUrl = String(body.pageUrl || '').trim().slice(0, 500)
      const downloadUrls = Array.isArray(body.downloadUrls)
        ? body.downloadUrls.filter((u): u is string => typeof u === 'string').slice(0, 5)
        : []
      const maxSec = Math.max(6, Math.min(Number(body.maxSec || 20) || 20, 35))

      if (platform.startsWith('commons') && !/^[1-9][0-9]{0,11}$/.test(videoId)) {
        throw new VideoDomainError('BAD_MEDIA_ID', '素材编号无效。', 400)
      }
      if (!platform.startsWith('commons') && !pageUrl && downloadUrls.length === 0) {
        throw new VideoDomainError('MISSING_URL', '缺少有效的视频下载地址。', 400)
      }

      const targetDir = path.join(
        getPrivateVideoStorageRoot(),
        `tenant_${scope.company.id}`,
        'footage',
      )
      await mkdir(targetDir, { recursive: true })

      const rpcArgs = [
        'import',
        '--platform',
        platform,
        '--target-dir',
        targetDir,
        '--title',
        title,
        '--video-id',
        videoId,
        '--page-url',
        pageUrl,
        '--download-urls-json',
        JSON.stringify(downloadUrls),
        '--max-sec',
        String(maxSec),
      ]
      let stdout = ''
      if (getVideoEngineRpcSocket()) {
        const rpcRes = await callVideoEngineRpc('net_media', { args: rpcArgs }, 120_000, getWorkerSecret())
        if (rpcRes.exitCode !== 0) {
          throw new Error(rpcRes.stderr || '素材导入失败')
        }
        stdout = rpcRes.stdout
      } else {
        const execRes = await execFileAsync(
          pyBin,
          [scriptPath, ...rpcArgs],
          { cwd: engineRoot, env: { ...process.env, PATH: process.env.PATH + ':/opt/homebrew/bin:/usr/local/bin' }, timeout: 120_000, maxBuffer: 4 * 1024 * 1024 },
        )
        stdout = execRes.stdout
      }
      const result = JSON.parse((stdout || '').trim() || '{"ok":false}')
      if (!result.ok) return NextResponse.json(result)
      invalidateUploadedFootageCache(scope.company.id)
      const uploadedFootage = await listTenantUploadedFootage(scope.company.id, scope.company.slug)
      return NextResponse.json({ ...result, uploadedFootage }, { status: 201 })
    }

    return NextResponse.json({ message: `不支持的采集操作: ${action}` }, { status: 400 })
  } catch (error) {
    if (error instanceof VideoDomainError) return jsonError(error)
    return NextResponse.json({ message: '素材来源暂时不可用，请稍后重试或更换来源。' }, { status: 502 })
  }
}

/**
 * Gemini 4 Hydrogen 独立文案生成接口：
 * 根据选题 + 文案创作方向 + 语气 + 目标时长 + 本企业知识库与实拍目录，
 * 一次性生成 3 套切入视角完全不同的高网感口播文案（自动避重历史文案），供用户确认/微调后再选择剪辑风格。
 */
export async function handleVideoCopyDraftAPI(request: Request, companySlug: string) {
  try {
    if (request.method !== 'POST') {
      return NextResponse.json({ message: '不支持的请求方法。' }, { status: 405 })
    }

    const scope = await workspaceSettingsScope(companySlug, settingsEditorRoles, 'video')
    if (scope.error) return scope.error

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const topic = String(body.topicPrompt || body.topic || '').trim()
    if (!topic) {
      throw new VideoDomainError('EMPTY_TOPIC', '请先输入视频选题或核心表达方向。', 400)
    }

    const pool = (scope.payload.db as unknown as PostgresAdapter).pool
    const store = createVideoTenantStore(pool, scope.company.id, scope.user.id)

    const creativeBrief = ((body.creativeBrief as Partial<VideoCreativeBrief>) || {})
    const useKb = creativeBrief.useKnowledgeBase !== false
    const selectedProductIds = Array.isArray(body.productIds)
      ? body.productIds.map(Number).filter(Number.isFinite)
      : []

    const [settings, ctx] = await Promise.all([
      store.getSettings(),
      fetchTenantProductsAndKnowledge(pool, scope.company.id, selectedProductIds, topic, useKb),
    ])

    const mergedFacts = [
      ...settings.verifiedFacts,
      ...ctx.chosenProducts.map(
        (p) => `主推产品：${p.title}${p.summary ? `（${p.summary.slice(0, 90)}）` : ''}`,
      ),
      ...ctx.knowledgeExcerpts.map((ex) => `企业知识库核实资料：${ex}`),
    ]

    const engineRoot = getEngineWorkspaceRoot()
    const pyBin = path.join(engineRoot, '.venv', 'bin', 'python')
    const scriptPath = path.join(engineRoot, 'scripts', 'copywriter.py')

    const stdinObj = {
      topic,
      audience: String(body.targetAudience || '别墅业主、自建房业主、设计师与工程采购方').trim(),
      companyName: scope.company.name,
      verifiedFacts: mergedFacts,
      creativeBrief,
      styleSpec: body.styleSpec || settings.defaultStyleSpec,
      tenantId: scope.company.id,
      variantCount: Math.max(1, Math.min(3, Number(body.variantCount || 3))),
      excludeHooks: Array.isArray(body.excludeHooks) ? body.excludeHooks.map(String) : [],
      excludeArchetypes: Array.isArray(body.excludeArchetypes)
        ? body.excludeArchetypes.map(String)
        : [],
      showBrand: Boolean(body.showBrand),
    }

    let rawStdout = ''
    if (getVideoEngineRpcSocket()) {
      let rpcRes
      try {
        rpcRes = await callVideoEngineRpc(
          'copy_draft',
          { stdinJson: stdinObj },
          72_000,
          getWorkerSecret(),
        )
      } catch {
        throw new VideoDomainError('COPY_START_FAILED', '文案服务暂时无法启动，请稍后重试。', 503)
      }
      if (rpcRes.exitCode !== 0) {
        let message = '文案生成失败，请稍后重试或直接输入文案。'
        try {
          const detail = JSON.parse(rpcRes.stderr.trim().split('\n').pop() || '{}').error
          if (typeof detail === 'string' && /^(Gemini |尚未配置 Gemini )/.test(detail)
            && detail.length < 140 && !/[\r\n/\\]/.test(detail)) message = detail
        } catch {
          // Never expose subprocess output, paths or provider payloads to the browser.
        }
        throw new VideoDomainError('COPY_GEN_FAILED', message, 502)
      }
      rawStdout = rpcRes.stdout
    } else {
      const stdinPayload = JSON.stringify(stdinObj)
      rawStdout = await new Promise<string>((resolve, reject) => {
        const child = spawn(pyBin, [scriptPath, '--stdin-json'], {
          cwd: engineRoot,
          stdio: ['pipe', 'pipe', 'pipe'],
        })
        let out = ''
        let err = ''
        const timer = setTimeout(() => {
          child.kill('SIGKILL')
          reject(new VideoDomainError('COPY_TIMEOUT', 'Gemini 文案生成超时，请稍后重试。', 504))
        }, 72000)

        child.stdout.setEncoding('utf8')
        child.stderr.setEncoding('utf8')
        child.stdout.on('data', (chunk: string) => { out += chunk })
        child.stderr.on('data', (chunk: string) => { err += chunk })
        child.on('error', () => {
          clearTimeout(timer)
          reject(new VideoDomainError('COPY_START_FAILED', '文案服务暂时无法启动，请稍后重试。', 503))
        })
        child.on('close', (code) => {
          clearTimeout(timer)
          if (code !== 0) {
            let message = '文案生成失败，请稍后重试或直接输入文案。'
            try {
              const detail = JSON.parse(err.trim().split('\n').pop() || '{}').error
              if (typeof detail === 'string' && /^(Gemini |尚未配置 Gemini )/.test(detail)
                && detail.length < 140 && !/[\r\n/\\]/.test(detail)) message = detail
            } catch {
              // Never expose subprocess output, paths or provider payloads to the browser.
            }
            reject(new VideoDomainError('COPY_GEN_FAILED', message, 502))
            return
          }
          resolve(out)
        })
        child.stdin.on('error', () => {
          clearTimeout(timer)
          child.kill()
          reject(new VideoDomainError('COPY_INPUT_FAILED', '文案服务连接中断，请重试。', 502))
        })
        child.stdin.end(stdinPayload)
      })
    }

    const parsed = JSON.parse(rawStdout.trim())
    return NextResponse.json(parsed)
  } catch (error) {
    return jsonError(error, 'AI 文案生成失败，请稍后重试。')
  }
}
