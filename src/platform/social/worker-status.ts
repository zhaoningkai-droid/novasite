import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

type Capability = 'douyin'|'channels'|'domestic'|'domesticAuto'|'meta'|'youtube'
type Heartbeat = {at:number;mode:'approved'|'scheduled'|'manual';capabilities?:Partial<Record<Capability,boolean>>;scope?:unknown}
function enabledCapabilities():Record<Capability,boolean> {
  return {douyin:douyinSendingEnabled(),channels:channelsSendingEnabled(),domestic:domesticSendingEnabled(),
    domesticAuto:domesticSendingEnabled() && process.env.SOCIAL_DOMESTIC_AUTO_SUBMIT_ENABLED === 'true',
    meta:process.env.SOCIAL_META_ALLOW_PUBLISH === 'true',youtube:youtubeSendingEnabled()}
}

function directory() {
  const dir = process.env.SOCIAL_WORKER_STATE_DIRECTORY ?? path.join(process.cwd(),'.codex-runtime','social-manual-state')
  if (!dir || !path.isAbsolute(dir)) throw new Error('社媒执行目录未配置。')
  const resolved = path.resolve(dir), publicRoot = path.resolve(process.cwd(),'public')
  if (resolved === publicRoot || resolved.startsWith(publicRoot+path.sep) || publicRoot.startsWith(resolved+path.sep))
    throw new Error('社媒执行目录必须为私有目录。')
  return resolved
}
async function privateDirectory(create:boolean) {
  const dir = directory()
  if (create) await mkdir(dir,{recursive:true,mode:0o700})
  const info = await lstat(dir)
  if (!info.isDirectory() || info.isSymbolicLink() || (info.mode & 0o077) !== 0)
    throw new Error('社媒执行目录权限无效。')
  return dir
}
export async function writeSocialHeartbeat(instance:string,mode:'approved'|'scheduled'|'manual',scope?:readonly string[]) {
  // A target-scoped worker cannot serve new workbench requests. It must not
  // advertise global readiness or overwrite an unrestricted worker's heartbeat.
  if (scope !== undefined && mode !== 'manual') throw new Error('限定任务仅支持手动执行。')
  const dir = await privateDirectory(true), temp = path.join(dir,randomUUID()+'.tmp')
  try {
    await writeFile(temp,JSON.stringify({instance,mode,at:Date.now(),scope,capabilities:enabledCapabilities()}),{mode:0o600,flag:'wx'})
    await rename(temp,path.join(dir,scope === undefined ? 'heartbeat.json' : 'scoped-heartbeat.json'))
  } finally { await unlink(temp).catch(() => {}) }
}
/** A stale heartbeat never proves that a worker is running. */
async function readHeartbeat(now:number,scoped=false):Promise<Heartbeat|null> {
  try {
    const dir = await privateDirectory(false)
    const value = JSON.parse(await readFile(path.join(dir,scoped ? 'scoped-heartbeat.json' : 'heartbeat.json'),'utf8')) as Heartbeat
    if (!Number.isFinite(value.at) || value.at > now+5000 || now-value.at > 30000) return null
    return ['approved','scheduled','manual'].includes(value.mode) ? value : null
  } catch { return null }
}
export async function socialWorkerStatus(now=Date.now()):Promise<'offline'|'approved'|'scheduled'|'manual'> {
  return (await readHeartbeat(now))?.mode ?? 'offline'
}
async function platformConfirmationWorkerReady(capability:Capability,manualOnly=false) {
  const heartbeat = await readHeartbeat(Date.now())
  return !!heartbeat && (heartbeat.mode === 'manual' || (!manualOnly && heartbeat.mode === 'scheduled')) &&
    heartbeat.capabilities?.[capability] === true
}

/** Both switches must be deliberately enabled by the local administrator. */
export function douyinSendingEnabled() {
  return process.env.SOCIAL_DOUYIN_PUBLISH_ENABLED === 'true' &&
    process.env.SOCIAL_SAU_ALLOW_PUBLISH === 'true'
}
export async function douyinManualReady() {
  return douyinSendingEnabled() && await platformConfirmationWorkerReady('douyin',true)
}

export async function metaManualReady() {
  return process.env.SOCIAL_META_ALLOW_PUBLISH === 'true' && await platformConfirmationWorkerReady('meta')
}

export function channelsSendingEnabled() {
  return process.env.SOCIAL_SAU_ALLOW_PUBLISH === 'true' && process.env.SOCIAL_CHANNELS_PUBLISH_ENABLED === 'true'
}
export async function channelsManualReady() {
  return channelsSendingEnabled() && await platformConfirmationWorkerReady('channels')
}
export function domesticSendingEnabled() {
  return process.env.SOCIAL_SAU_ALLOW_PUBLISH === 'true' && process.env.SOCIAL_DOMESTIC_PUBLISH_ENABLED === 'true'
}

/** Safe, operator-facing explanations without paths or environment values. */
export function domesticServiceGuidance(mode:Awaited<ReturnType<typeof socialWorkerStatus>>, setupIssues:readonly string[],
  ready?:{douyin:boolean;channels:boolean;domestic:boolean}) {
  const issues:string[] = []
  if (mode !== 'manual' && mode !== 'scheduled') issues.push('本地社媒执行服务未在线，请联系管理员启动服务。')
  else if (mode === 'scheduled') issues.push('抖音手动发布需要管理员启动手动执行服务。')
  const all = process.env.SOCIAL_SAU_ALLOW_PUBLISH === 'true'
  const disabled = [
    ...(!all || process.env.SOCIAL_DOUYIN_PUBLISH_ENABLED !== 'true' ? ['抖音'] : []),
    ...(!all || process.env.SOCIAL_CHANNELS_PUBLISH_ENABLED !== 'true' ? ['视频号'] : []),
    ...(!all || process.env.SOCIAL_DOMESTIC_PUBLISH_ENABLED !== 'true' ? ['快手','小红书'] : []),
  ]
  if (disabled.length) issues.push(disabled.join('、') + '的发送尚未启用，请联系管理员核对发布设置。')
  if (ready && (mode === 'manual' || mode === 'scheduled')) {
    const mismatch = [
      ...(mode === 'manual' && douyinSendingEnabled() && !ready.douyin ? ['抖音'] : []),
      ...(channelsSendingEnabled() && !ready.channels ? ['视频号'] : []),
      ...(domesticSendingEnabled() && !ready.domestic ? ['快手','小红书'] : []),
    ]
    if (mismatch.length) issues.push(mismatch.join('、') + '的后台与执行服务设置不一致，请管理员检查并重启执行服务。')
  }
  if (setupIssues.length) issues.push('社媒连接器尚未就绪，请管理员查看账号管理中的设置提示。')
  return issues
}
export async function domesticManualReady() {
  return domesticSendingEnabled() && await platformConfirmationWorkerReady('domestic')
}
export async function domesticAutoSubmitReady() {
  return process.env.SOCIAL_DOMESTIC_AUTO_SUBMIT_ENABLED === 'true' && await domesticManualReady() &&
    await platformConfirmationWorkerReady('domesticAuto')
}

/** A scoped worker only accepts explicitly listed targets. It never signals global readiness. */
export async function scopedChannelsReadyTargets(now=Date.now()):Promise<string[]> {
  if (!channelsSendingEnabled()) return []
  try {
    const value = await readHeartbeat(now,true)
    if (!value || value.mode !== 'manual' || value.capabilities?.channels !== true || !Array.isArray(value.scope)) return []
    return value.scope.filter((id):id is string => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))
  } catch { return [] }
}

export function youtubeSendingEnabled() { return process.env.SOCIAL_YOUTUBE_PUBLISH_ENABLED === 'true' }
export async function youtubeManualReady() {
  return youtubeSendingEnabled() && await platformConfirmationWorkerReady('youtube')
}
