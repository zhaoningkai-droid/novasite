import type { PostgresAdapter } from '@payloadcms/db-postgres'

type Pool = PostgresAdapter['pool']

/** Only fresh, explicit requests from the workbench can be picked up. A consumed
 * request, a retry, an old plan or a request from another platform never qualifies. */
export async function pendingManualDouyinTargets(pool:Pool) {
  const result = await pool.query(`SELECT t.id FROM platform_social.targets t
    JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
    JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
    WHERE t.state='waiting' AND p.state='enabled' AND a.platform='douyin'
      AND t.next_at<=now() AND t.next_at>=now()-interval '5 minutes'
      AND EXISTS (SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id
        AND e.target_id=t.id AND e.event='manual_publish_requested'
        AND e.created_at>=now()-interval '5 minutes'
        AND NOT EXISTS (SELECT 1 FROM platform_social.events later
          WHERE later.tenant_id=e.tenant_id AND later.target_id=e.target_id AND later.id>e.id
            AND later.event IN ('submit_intent','retry_requested','plan_closed')))
    ORDER BY t.next_at LIMIT 100`)
  return result.rows.map(row => String(row.id))
}

/** Called inside the publisher's target lock immediately before recording intent. */
export async function hasManualDouyinRequest(client:Pick<Pool,'query'>,tenant:number,target:string) {
  const result = await client.query(`SELECT 1 FROM platform_social.events e JOIN platform_social.targets t ON t.tenant_id=e.tenant_id AND t.id=e.target_id
    WHERE e.tenant_id=$1 AND e.target_id=$2 AND e.event='manual_publish_requested'
      AND e.actor_id IS NOT NULL AND t.state='running' AND t.lease_until>clock_timestamp()
      AND NOT EXISTS (SELECT 1 FROM platform_social.events later
        WHERE later.tenant_id=e.tenant_id AND later.target_id=e.target_id AND later.id>e.id
          AND later.event IN ('submit_intent','retry_requested','plan_closed')) LIMIT 1`,[tenant,target])
  return Boolean(result.rowCount)
}

/** Recover only work explicitly started by this workflow, even when sending is now off. */
export async function recoverManualDouyinIds(pool:Pool) {
  const result = await pool.query(`SELECT t.id FROM platform_social.targets t
    JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
    WHERE t.state='running' AND t.lease_until<now() AND a.platform='douyin'
      AND EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id
        AND e.target_id=t.id AND e.event='manual_publish_requested')`)
  return result.rows.map(row => String(row.id))
}

/** A confirmed task missed during downtime must be explicitly confirmed again. */
export async function markMissedManualDouyinTargets(pool:Pool) {
  const result = await pool.query(`SELECT t.id FROM platform_social.targets t
    JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
    JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
    WHERE t.state='waiting' AND p.state='enabled' AND a.platform='douyin'
      AND t.next_at<now()-interval '5 minutes'
      AND EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id
        AND e.target_id=t.id AND e.event='manual_publish_requested' AND e.actor_id IS NOT NULL
        AND NOT EXISTS(SELECT 1 FROM platform_social.events later WHERE later.tenant_id=e.tenant_id
          AND later.target_id=e.target_id AND later.id>e.id AND later.event IN ('submit_intent','retry_requested','plan_closed')))`)
  if (result.rowCount) {
    const { markMissedSocialTargets } = await import('./scheduler')
    await markMissedSocialTargets(pool,result.rows.map(row => String(row.id)))
  }
}

/** Explicitly start an immediate or due scheduled target, or retry a failed one.
 * Lock the plan first, matching the scheduler's lock order. */
export async function requestManualDouyin(pool:Pool,tenant:number,actor:number,
  request:{kind:'draft';planId:string}|{kind:'retry';targetId:string}) {
  const {SocialError} = await import('./plans')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const plan = await client.query(`SELECT p.id,p.state,p.asset_id,p.publish_at<=clock_timestamp() AS due FROM platform_social.plans p
      WHERE p.tenant_id=$1 AND (p.id=$2::uuid OR p.id IN (
        SELECT t.plan_id FROM platform_social.targets t WHERE t.tenant_id=$1 AND t.id=$3::uuid))
      FOR UPDATE OF p`,[tenant,request.kind==='draft'?request.planId:null,request.kind==='retry'?request.targetId:null])
    if (plan.rowCount !== 1) throw new SocialError('计划不存在或已变更。',409)
    const p = plan.rows[0]
    const targets = await client.query(`SELECT t.id,t.state,t.attempts,a.platform,a.state AS account_state,
      s.deleted_at, EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id
        AND e.target_id=t.id AND e.event='created_immediate') AS immediate,
      EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id
        AND e.target_id=t.id AND e.event='submit_intent') AS submitted
      FROM platform_social.targets t JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
      JOIN platform_social.assets s ON s.tenant_id=t.tenant_id AND s.id=$3
      WHERE t.tenant_id=$1 AND t.plan_id=$2 AND ($4::uuid IS NULL OR t.id=$4) AND a.platform='douyin' FOR UPDATE OF t`,
      [tenant,p.id,p.asset_id,request.kind==='retry'?request.targetId:null])
    const t = targets.rows[0]
    if (targets.rowCount !== 1 || t.platform !== 'douyin' || t.account_state !== 'connected' || t.deleted_at)
      throw new SocialError('仅支持账号和视频有效的单条抖音任务。',409)
    if (request.kind === 'draft') {
      if (!['draft','enabled','closed'].includes(p.state) || t.state !== 'waiting' || t.attempts !== 0 ||
        (!t.immediate && !p.due) || t.submitted)
        throw new SocialError('定时计划到点后才可确认，已执行任务不能重复发布。',409)
      const pending = await client.query(`SELECT 1 FROM platform_social.events e WHERE e.tenant_id=$1 AND e.target_id=$2
        AND e.event='manual_publish_requested' AND e.created_at>=now()-interval '5 minutes'
        AND NOT EXISTS(SELECT 1 FROM platform_social.events later WHERE later.tenant_id=e.tenant_id
          AND later.target_id=e.target_id AND later.id>e.id AND later.event='plan_closed') LIMIT 1`,[tenant,t.id])
      if (pending.rowCount) throw new SocialError('本次发布已确认，请查看发布记录。',409)
      await client.query(`UPDATE platform_social.plans SET state='enabled',
        publish_at=CASE WHEN $3 THEN now() ELSE publish_at END WHERE tenant_id=$1 AND id=$2`,[tenant,p.id,t.immediate])
    } else {
      if (t.id !== request.targetId || t.state !== 'failed' || !['enabled','completed'].includes(p.state))
        throw new SocialError('仅可补发已明确失败的记录。',409)
      await client.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,'retry_requested')",[tenant,t.id,actor])
      await client.query("UPDATE platform_social.plans SET state='enabled' WHERE tenant_id=$1 AND id=$2",[tenant,p.id])
    }
    await client.query(`UPDATE platform_social.targets SET state='waiting',next_at=now(),attempts=0,
      error=NULL,updated_at=now() WHERE tenant_id=$1 AND id=$2`,[tenant,t.id])
    await client.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,'manual_publish_requested')",[tenant,t.id,actor])
    await client.query('COMMIT')
    return {planId:String(p.id)}
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}
