import { socialObservation } from './history'
import { randomUUID } from 'node:crypto'
import type { PostgresAdapter } from '@payloadcms/db-postgres'

type Pool = PostgresAdapter['pool']
export type SocialResult =
  | { state: 'published'; url?: string; externalJob?: string }
  | { state: 'unknown'; reason: string; externalJob?: string }
  | { state: 'failed'; reason: string; definitelyNotSubmitted: boolean; retryable: boolean }

export interface SocialPublisher {
  publish(input: { leaseOwner:string; targetId: string; tenantId: number; accountId: string; assetId: string; caption: string }): Promise<SocialResult>
}

/** An interrupted submit is ambiguous. Never put an expired running lease back into waiting. */
export async function recoverInterruptedSocialTargets(pool: Pool, allowedTargets?:string[]) {
  return pool.query(`WITH interrupted AS (UPDATE platform_social.targets SET state='unknown',error='执行中断，请先核实平台作品',
    lease_owner=NULL,lease_until=NULL,updated_at=now()
    WHERE state='running' AND lease_until < now() AND ($1::uuid[] IS NULL OR id=ANY($1::uuid[]))
    RETURNING tenant_id,id)
    INSERT INTO platform_social.events(tenant_id,target_id,event)
      SELECT tenant_id,id,'interrupted' FROM interrupted`,[allowedTargets ?? null])
}

export async function claimSocialTarget(pool: Pool, worker = randomUUID(), allowedTargets?:string[], protectSchedules=false) {
  try {
    const result = await pool.query(`WITH candidate AS (
    SELECT t.id FROM platform_social.targets t
    JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
    JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
    JOIN platform_social.assets s ON s.tenant_id=p.tenant_id AND s.id=p.asset_id
    WHERE t.state='waiting' AND p.state='enabled' AND t.next_at<=now()
      AND ($2::uuid[] IS NULL OR t.id=ANY($2::uuid[]))
      AND t.next_at>=now()-interval '5 minutes'
      AND (NOT $3::boolean OR t.next_at<>p.publish_at OR t.next_at>=now()-interval '30 seconds'
        OR EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id
          AND e.target_id=t.id AND e.event='created_immediate'))
      AND a.state='connected' AND s.deleted_at IS NULL
      AND pg_try_advisory_xact_lock(hashtextextended(t.tenant_id::text || ':' || t.account_id::text,0))
      AND NOT EXISTS (SELECT 1 FROM platform_social.targets busy WHERE busy.tenant_id=t.tenant_id
        AND busy.account_id=t.account_id AND busy.state='running')
    ORDER BY t.next_at FOR UPDATE OF t SKIP LOCKED LIMIT 1
  ) UPDATE platform_social.targets t SET state='running',attempts=attempts+1,
    lease_owner=$1::uuid,lease_until=now()+interval '15 minutes',updated_at=now()
    FROM candidate WHERE t.id=candidate.id RETURNING t.*`, [worker,allowedTargets ?? null,protectSchedules])
    return result.rows[0] as { id: string; tenant_id: number; plan_id: string; account_id: string; attempts: number } | undefined
  } catch (error) {
    // Two workers can race between the statement snapshot and the unique index.
    const pg = error as {code?:string;constraint?:string}
    if (pg.code === '23505' && pg.constraint === 'social_one_running_account') return undefined
    throw error
  }
}

export async function finishSocialTarget(pool: Pool, id: string, worker: string, result: SocialResult) {
  const retry = result.state === 'failed' && result.definitelyNotSubmitted && result.retryable
  const state = result.state === 'failed' && !result.definitelyNotSubmitted ? 'unknown' : retry ? 'waiting' : result.state
  const reason = result.state === 'published' ? null : result.reason.slice(0, 500)
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    // Plan operations lock the plan before its targets. Keep the same lock order.
    await client.query(`SELECT p.id FROM platform_social.plans p JOIN platform_social.targets t
      ON t.tenant_id=p.tenant_id AND t.plan_id=p.id WHERE t.id=$1::uuid FOR UPDATE OF p`,[id])
    const changed = await client.query(`UPDATE platform_social.targets SET
      state=CASE WHEN $3='waiting' AND attempts>=3 THEN 'failed' ELSE $3 END,
      next_at=CASE WHEN $3='waiting' AND attempts<3 THEN now()+CASE WHEN attempts=1 THEN interval '30 seconds' ELSE interval '120 seconds' END ELSE next_at END,
      error=$4,work_url=$5,external_job=$6,lease_owner=NULL,lease_until=NULL,updated_at=now()
      WHERE id=$1::uuid AND lease_owner=$2::uuid AND state='running' AND lease_until>clock_timestamp() RETURNING tenant_id,plan_id,state`,
      [id,worker,state,reason,result.state === 'published' ? result.url || null : null,
       result.state === 'unknown' || result.state === 'published' ? result.externalJob || null : null])
    if (!changed.rowCount) { await client.query('ROLLBACK'); return false }
    const row = changed.rows[0]
    const observation = socialObservation(reason)
    if (observation) await client.query('INSERT INTO platform_social.events(tenant_id,target_id,event) VALUES($1,$2,$3)',
      [row.tenant_id,id,observation])
    await client.query(`INSERT INTO platform_social.events(tenant_id,target_id,event) VALUES($1,$2,$3)`,[row.tenant_id,id,row.state])
    await client.query(`UPDATE platform_social.plans p SET state='completed' WHERE p.tenant_id=$1 AND p.id=$2
      AND p.state='enabled' AND NOT EXISTS(SELECT 1 FROM platform_social.targets t WHERE t.tenant_id=p.tenant_id
        AND t.plan_id=p.id AND t.state IN ('waiting','running','unknown'))`,[row.tenant_id,row.plan_id])
    await client.query('COMMIT')
    return true
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}

/** Missed schedules require an explicit user decision. Ordinary polling delays fit within the grace period. */
export async function markMissedSocialTargets(pool: Pool, allowedTargets?:string[], graceSeconds = 300) {
  if (!Number.isSafeInteger(graceSeconds) || graceSeconds < 0 || graceSeconds > 300)
    throw new Error('Invalid schedule grace period')
  return pool.query(`WITH locked_plans AS MATERIALIZED (
    SELECT p.tenant_id,p.id FROM platform_social.plans p WHERE p.state='enabled'
      AND EXISTS(SELECT 1 FROM platform_social.targets t WHERE t.tenant_id=p.tenant_id AND t.plan_id=p.id
        AND t.state='waiting' AND t.next_at<now()-($2::int * interval '1 second')
        AND ($1::uuid[] IS NULL OR t.id=ANY($1::uuid[])))
      FOR UPDATE OF p SKIP LOCKED
  ), missed AS (
    UPDATE platform_social.targets t SET state='failed',
      error='已错过发布时间，请人工确认补发',updated_at=now()
    FROM locked_plans p WHERE p.tenant_id=t.tenant_id AND p.id=t.plan_id
      AND t.state='waiting' AND t.next_at<now()-($2::int * interval '1 second')
      AND ($1::uuid[] IS NULL OR t.id=ANY($1::uuid[])) RETURNING t.tenant_id,t.plan_id,t.id
  ), logged AS (
    INSERT INTO platform_social.events(tenant_id,target_id,event)
      SELECT tenant_id,id,'missed' FROM missed
  ) UPDATE platform_social.plans p SET state='completed'
    WHERE p.state='enabled' AND EXISTS(SELECT 1 FROM missed m WHERE m.tenant_id=p.tenant_id AND m.plan_id=p.id)
      AND NOT EXISTS(SELECT 1 FROM platform_social.targets t WHERE t.tenant_id=p.tenant_id AND t.plan_id=p.id
        AND t.state IN ('waiting','running','unknown') AND t.id NOT IN (SELECT id FROM missed))`,[allowedTargets ?? null,graceSeconds])
}

/** Never catch up schedules after a long suspension or service restart. */
export async function markLateScheduledTargets(pool:Pool, eligibleIds:string[]) {
  if (!eligibleIds.length) return
  const result = await pool.query(`SELECT t.id FROM platform_social.targets t
    JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
    WHERE t.id=ANY($1::uuid[]) AND t.state='waiting' AND p.state='enabled'
      AND t.next_at=p.publish_at AND t.next_at<now()-interval '30 seconds'
      AND NOT EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id
        AND e.target_id=t.id AND e.event='created_immediate')`,[eligibleIds])
  if (result.rowCount) await markMissedSocialTargets(pool,result.rows.map(row=>String(row.id)),30)
}

/** Adapter exceptions after invocation may have occurred after submission. Quarantine them. */
export async function runSocialTargetOnce(pool: Pool, publisher: SocialPublisher, allowedTargets?:string[]) {
  await recoverInterruptedSocialTargets(pool,allowedTargets)
  await markMissedSocialTargets(pool,allowedTargets)
  const worker = randomUUID()
  const target = await claimSocialTarget(pool,worker,allowedTargets)
  if (!target) return false
  await runClaimedSocialTarget(pool,publisher,worker,target)
  return true
}

type ClaimedTarget = NonNullable<Awaited<ReturnType<typeof claimSocialTarget>>>

/** Starts one target and returns its completion handle without waiting for the platform. */
export async function startSocialTarget(pool:Pool,publisher:SocialPublisher,allowedTargets?:string[],protectSchedules=false) {
  await recoverInterruptedSocialTargets(pool,allowedTargets)
  await markMissedSocialTargets(pool,allowedTargets)
  const worker = randomUUID()
  const target = await claimSocialTarget(pool,worker,allowedTargets,protectSchedules)
  if (!target) return undefined
  return {done:runClaimedSocialTarget(pool,publisher,worker,target)}
}

async function runClaimedSocialTarget(pool:Pool,publisher:SocialPublisher,worker:string,target:ClaimedTarget) {
  const data = await pool.query(`SELECT p.asset_id,p.caption,p.state AS plan_state,a.state AS account_state,s.deleted_at
    FROM platform_social.plans p JOIN platform_social.accounts a ON a.tenant_id=p.tenant_id AND a.id=$3
    JOIN platform_social.assets s ON s.tenant_id=p.tenant_id AND s.id=p.asset_id
    WHERE p.tenant_id=$1 AND p.id=$2`,[target.tenant_id,target.plan_id,target.account_id])
  const row = data.rows[0]
  if (!row || row.plan_state !== 'enabled' || row.account_state !== 'connected' || row.deleted_at) {
    await finishSocialTarget(pool,target.id,worker,{state:'failed',reason:'计划、账号或视频已失效',
      definitelyNotSubmitted:true,retryable:false})
    return
  }
  // A visible verification can take longer than one lease. Never revive an expired lease.
  const renewal = setInterval(() => {
    void pool.query(`UPDATE platform_social.targets SET lease_until=now()+interval '15 minutes'
      WHERE id=$1 AND lease_owner=$2 AND state='running' AND lease_until>clock_timestamp()`,
      [target.id,worker]).catch(() => {})
  },30000)
  renewal.unref()
  let result: SocialResult
  try {
    result = await publisher.publish({leaseOwner:worker,targetId:target.id,tenantId:target.tenant_id,
      accountId:target.account_id,assetId:row.asset_id,caption:row.caption})
  } catch {
    result = {state:'unknown',reason:'执行异常，请先核实平台作品'}
  } finally { clearInterval(renewal) }
  await finishSocialTarget(pool,target.id,worker,result)
}
