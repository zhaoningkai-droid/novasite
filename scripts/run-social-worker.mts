import { randomUUID } from 'node:crypto'
import { getPayload } from 'payload'
import config from '../src/payload.config'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { createSocialPublisher } from '../src/platform/social/publisher'
import { markLateScheduledTargets, recoverInterruptedSocialTargets, startSocialTarget } from '../src/platform/social/scheduler'
import { stopSauBridges } from '../src/platform/social/sau-bridge'
import { pendingManualPlatformTargets, recoverManualPlatformIds, markMissedManualPlatformTargets } from '../src/platform/social/manual-platform'
import { pendingManualDouyinTargets, recoverManualDouyinIds, markMissedManualDouyinTargets } from '../src/platform/social/manual-douyin'
import { channelsSendingEnabled, douyinSendingEnabled, domesticSendingEnabled, youtubeSendingEnabled, writeSocialHeartbeat } from '../src/platform/social/worker-status'
import { eligibleSocialTargets, readSocialApprovals } from '../src/platform/social/approval'
import { socialWorkerScope, scopedSocialTargets } from '../src/platform/social/worker-scope'

if (process.env.NODE_ENV !== 'production' || process.env.SOCIAL_WORKER_ENABLED !== 'true')
  throw new Error('Social worker is disabled. Use production mode with explicit operator configuration.')
const mode = process.env.SOCIAL_WORKER_MODE === 'manual' ? 'manual' : process.env.SOCIAL_WORKER_MODE === 'scheduled' ? 'scheduled' : 'approved'
const scope = socialWorkerScope(process.env.SOCIAL_WORKER_TARGET_IDS,mode)
const approvals = mode === 'approved' ? await readSocialApprovals(process.env.SOCIAL_WORKER_APPROVAL_FILE || '') : undefined
const approved = approvals ? [...approvals.keys()] : []
if (mode === 'scheduled' && process.env.SOCIAL_WORKER_SCHEDULED_ENABLED !== 'true')
  throw new Error('Scheduled publishing requires explicit operator enablement.')
if (mode === 'approved' && (!approved.length || approved.some(x => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x))))
  throw new Error('Explicit approved target IDs are required.')
const instance = randomUUID()
const payload = await getPayload({config})
try {
  const pool = (payload.db as unknown as PostgresAdapter).pool
  const publisher = createSocialPublisher(payload,approvals,undefined,mode === 'manual',mode === 'manual' || mode === 'scheduled',mode === 'manual' || mode === 'scheduled',mode === 'manual' || mode === 'scheduled',mode === 'manual' || mode === 'scheduled')
  let stop = false, heartbeatFailed = false
  const active = new Set<Promise<void>>()
  let executionError:unknown
  const waitForWork = async () => {
    let timer:ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([...active,new Promise<void>(resolve => { timer = setTimeout(resolve,5000) })])
    } finally { if (timer) clearTimeout(timer) }
  }
  await writeSocialHeartbeat(instance,mode,scope)
  const timer = setInterval(() => {
    void writeSocialHeartbeat(instance,mode,scope).catch(() => { heartbeatFailed=true; stop=true })
  },10000)
  const stopWorker = () => { stop = true; stopSauBridges() }
  process.once('SIGTERM',stopWorker)
  process.once('SIGINT',stopWorker)
  try {
    while (!stop) {
      if (approvals) await recoverInterruptedSocialTargets(pool,approved)
      if (mode === 'manual' || mode === 'scheduled') {
        const interrupted = await recoverManualDouyinIds(pool)
        if (!scope && mode === 'manual' && douyinSendingEnabled()) await markMissedManualDouyinTargets(pool)
        if (!scope && process.env.SOCIAL_META_ALLOW_PUBLISH === 'true') await markMissedManualPlatformTargets(pool)
        if (!scope && channelsSendingEnabled()) await markMissedManualPlatformTargets(pool,'channels')
        if (!scope && domesticSendingEnabled()) await markMissedManualPlatformTargets(pool,'domestic')
        if (!scope && youtubeSendingEnabled()) await markMissedManualPlatformTargets(pool,'youtube')
        const metaInterrupted = await recoverManualPlatformIds(pool)
        const channelsInterrupted = await recoverManualPlatformIds(pool,'channels')
        const domesticInterrupted = await recoverManualPlatformIds(pool,'domestic')
        const youtubeInterrupted = await recoverManualPlatformIds(pool,'youtube')
        const allInterrupted = scopedSocialTargets([...interrupted,...metaInterrupted,...channelsInterrupted,...domesticInterrupted,...youtubeInterrupted],scope)
        if (allInterrupted.length) await recoverInterruptedSocialTargets(pool,allInterrupted)
      }
      const eligible = mode === 'manual' ? [
        ...(douyinSendingEnabled() ? await pendingManualDouyinTargets(pool) : []),
        ...(process.env.SOCIAL_META_ALLOW_PUBLISH === 'true' ? await pendingManualPlatformTargets(pool) : []),
        ...(channelsSendingEnabled() ? await pendingManualPlatformTargets(pool,'channels') : []),
        ...(domesticSendingEnabled() ? await pendingManualPlatformTargets(pool,'domestic') : []),
        ...(youtubeSendingEnabled() ? await pendingManualPlatformTargets(pool,'youtube') : []),
      ] : mode === 'scheduled' ? [
        ...(process.env.SOCIAL_META_ALLOW_PUBLISH === 'true' ? await pendingManualPlatformTargets(pool) : []),
        ...(channelsSendingEnabled() ? await pendingManualPlatformTargets(pool,'channels') : []),
        ...(domesticSendingEnabled() ? await pendingManualPlatformTargets(pool,'domestic') : []),
        ...(youtubeSendingEnabled() ? await pendingManualPlatformTargets(pool,'youtube') : []),
      ] :
        approvals ? await eligibleSocialTargets(pool,approvals) : undefined
      const permitted = eligible && scopedSocialTargets(eligible,scope)
      if (permitted?.length) await markLateScheduledTargets(pool,permitted)
      if (permitted && !permitted.length) {
        if (mode === 'approved' && !active.size) break
        await waitForWork(); continue
      }
      while (!stop && active.size < 4) {
        const started = await startSocialTarget(pool,publisher,permitted,true)
        if (!started) break
        const tracked = started.done.catch(error => { executionError = error; stop = true })
          .finally(() => { active.delete(tracked) })
        active.add(tracked)
      }
      if (!stop) await waitForWork()
    }
    if (executionError) throw executionError
    if (heartbeatFailed) throw new Error('Social worker heartbeat failed; stopping.')
  } finally { clearInterval(timer); await Promise.allSettled(active) }
} finally { await payload.destroy() }

// Payload may leave background handles after destroy, as in the other local workers.
process.exit(0)
