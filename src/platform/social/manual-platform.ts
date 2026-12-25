import type { PostgresAdapter } from '@payloadcms/db-postgres'

type Pool = PostgresAdapter['pool']
/** Read the author of the unconsumed confirmation while the target is locked. */
export async function manualSocialConfirmationActor(client:Pick<Pool,'query'>,tenant:number,target:string,platform:string) {
  const event = platform === 'youtube' ? 'youtube_publish_requested' : ['kuaishou','xiaohongshu'].includes(platform) ? 'domestic_publish_requested' : platform === 'douyin' ? 'manual_publish_requested' : platform === 'wechat'
    ? 'channels_publish_requested' : ['facebook','instagram'].includes(platform) ? 'meta_publish_requested' : null
  if (!event) return null
  const result = await client.query(`SELECT e.actor_id FROM platform_social.events e
    WHERE e.tenant_id=$1 AND e.target_id=$2 AND e.event=$3 AND e.actor_id IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM platform_social.events later WHERE later.tenant_id=e.tenant_id
        AND later.target_id=e.target_id AND later.id>e.id AND later.event IN ('submit_intent','retry_requested','plan_closed'))
    ORDER BY e.id DESC LIMIT 1`,[tenant,target,event])
  return result.rowCount ? Number(result.rows[0].actor_id) : null
}
/** The operator explicitly approved automatic submission for this confirmation round. */
export async function hasDomesticAutoSubmitConfirmation(client:Pick<Pool,'query'>,tenant:number,target:string,actor:number) {
  const result = await client.query(`SELECT 1 FROM platform_social.events e
    WHERE e.tenant_id=$1 AND e.target_id=$2 AND e.actor_id=$3 AND e.event='domestic_auto_submit_requested'
      AND NOT EXISTS(SELECT 1 FROM platform_social.events later WHERE later.tenant_id=e.tenant_id
        AND later.target_id=e.target_id AND later.id>e.id
        AND later.event IN ('domestic_publish_requested','submit_intent','retry_requested','plan_closed')) LIMIT 1`,[tenant,target,actor])
  return Boolean(result.rowCount)
}
export type ManualPlatformGroup = 'meta'|'channels'|'domestic'|'youtube'
function platformScope(group:ManualPlatformGroup) {
  if (group === 'youtube') return {platforms:['youtube'],sqlPlatforms:"'youtube'",event:'youtube_publish_requested'}
  if (group === 'domestic') return {platforms:['kuaishou','xiaohongshu'],sqlPlatforms:"'kuaishou','xiaohongshu'",event:'domestic_publish_requested'}
  return group === 'channels'
    ? {platforms:['wechat'],sqlPlatforms:"'wechat'",event:'channels_publish_requested'}
    : {platforms:['facebook','instagram'],sqlPlatforms:"'facebook','instagram'",event:'meta_publish_requested'}
}
// Immediate plans use clock_timestamp() while event defaults use transaction time.
const domesticConfirmationTime = `(e.created_at>=p.publish_at OR EXISTS (
  SELECT 1 FROM platform_social.events initial WHERE initial.tenant_id=e.tenant_id
    AND initial.target_id=e.target_id AND initial.event='created_immediate'))`

/** Only unconsumed, recent workbench confirmations can be claimed in manual mode. */
export async function pendingManualPlatformTargets(pool:Pool, group:ManualPlatformGroup = 'meta') {
  const {sqlPlatforms,event} = platformScope(group)
  const result = await pool.query(`SELECT t.id FROM platform_social.targets t
    JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
    JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
    WHERE t.state='waiting' AND p.state='enabled' AND a.platform IN (${sqlPlatforms})
      AND t.next_at<=now() AND t.next_at>=now()-interval '5 minutes'
      AND EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
        AND e.event='${event}' AND e.actor_id IS NOT NULL
        ${['domestic','youtube'].includes(group) ? 'AND ' + domesticConfirmationTime : ''}
        AND (e.created_at>=now()-interval '5 minutes' OR (p.publish_at=t.next_at AND p.publish_at>e.created_at
          AND NOT EXISTS(SELECT 1 FROM platform_social.events mode WHERE mode.tenant_id=t.tenant_id
            AND mode.target_id=t.id AND mode.event='created_immediate')))
        AND NOT EXISTS(SELECT 1 FROM platform_social.events later WHERE later.tenant_id=e.tenant_id
          AND later.target_id=e.target_id AND later.id>e.id AND later.event IN ('submit_intent','retry_requested','plan_closed')))
    ORDER BY t.next_at LIMIT 100`)
  return result.rows.map(row => String(row.id))
}

/** Rechecked under the target lock before submission intent is recorded. */
export async function hasManualPlatformRequest(client:Pick<Pool,'query'>,tenant:number,target:string,group:ManualPlatformGroup = 'meta') {
  const {event} = platformScope(group)
  const result = await client.query(`SELECT 1 FROM platform_social.events e
    JOIN platform_social.targets t ON t.tenant_id=e.tenant_id AND t.id=e.target_id
    JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
    WHERE e.tenant_id=$1 AND e.target_id=$2 AND e.event='${event}'
      AND e.actor_id IS NOT NULL
      ${['domestic','youtube'].includes(group) ? 'AND ' + domesticConfirmationTime : ''}
      AND (e.created_at>=now()-interval '5 minutes' OR (p.publish_at=t.next_at AND p.publish_at>e.created_at
          AND NOT EXISTS(SELECT 1 FROM platform_social.events mode WHERE mode.tenant_id=t.tenant_id
            AND mode.target_id=t.id AND mode.event='created_immediate')))
      AND t.state='running' AND t.lease_until>clock_timestamp()
      AND NOT EXISTS(SELECT 1 FROM platform_social.events later WHERE later.tenant_id=e.tenant_id
        AND later.target_id=e.target_id AND later.id>e.id AND later.event IN ('submit_intent','retry_requested','plan_closed'))
    LIMIT 1`,[tenant,target])
  return Boolean(result.rowCount)
}

export async function recoverManualPlatformIds(pool:Pool, group:ManualPlatformGroup = 'meta') {
  const {sqlPlatforms,event} = platformScope(group)
  const result = await pool.query(`SELECT t.id FROM platform_social.targets t
    JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
    WHERE t.state='running' AND t.lease_until<now() AND a.platform IN (${sqlPlatforms})
      AND EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id
        AND e.target_id=t.id AND e.event='${event}')`)
  return result.rows.map(row => String(row.id))
}

/** Recover only an explicit connector abort before the editor was handed over. */
export async function recoverDomesticBeforeHandoff(pool:Pool,tenant:number,actor:number,input:{
  targetId:string; planId:string; externalId:string; caption:string; fileSha256:string; confirmed:boolean
}) {
  const { SocialError } = await import('./plans')
  if (!input.confirmed) throw new SocialError('需要确认原任务。',409)
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const plan = await client.query(`SELECT p.id,p.state,p.caption,s.file_sha256,s.deleted_at
      FROM platform_social.plans p JOIN platform_social.assets s ON s.tenant_id=p.tenant_id AND s.id=p.asset_id
      WHERE p.tenant_id=$1 AND p.id=$2 FOR UPDATE OF p`,[tenant,input.planId])
    const target = await client.query(`SELECT t.state,t.attempts,t.error,a.platform,a.external_id,a.state AS account_state,
      t.updated_at>now()-interval '45 minutes' AS recent,
      (SELECT e.actor_id FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
        AND e.event='domestic_publish_requested' ORDER BY e.id DESC LIMIT 1) AS confirmer,
      (SELECT e.event FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
        AND e.event LIKE 'account_snapshot:%' ORDER BY e.id LIMIT 1) AS snapshot,
      EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
        AND e.event='pre_handoff_aborted') AS recovered
      FROM platform_social.targets t JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
      WHERE t.tenant_id=$1 AND t.id=$2 AND t.plan_id=$3 FOR UPDATE OF t`,[tenant,input.targetId,input.planId])
    const p=plan.rows[0], t=target.rows[0]
    if (!p || !t || p.deleted_at || p.caption !== input.caption || p.file_sha256 !== input.fileSha256 ||
        !['enabled','completed'].includes(p.state) || t.platform !== 'kuaishou' || t.external_id !== input.externalId ||
        t.snapshot !== 'account_snapshot:kuaishou:' + input.externalId || t.account_state !== 'connected' ||
        t.state !== 'unknown' || t.attempts !== 1 || !t.recent || t.recovered || Number(t.confirmer) !== actor ||
        t.error !== '未交接发布，账号身份无法核实，请核实平台状态')
      throw new SocialError('无法证明原任务在交接前停止，请人工核实。',409)
    await client.query(`INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event)
      VALUES($1,$2,$3,'pre_handoff_aborted'),($1,$2,$3,'retry_requested'),($1,$2,$3,'domestic_publish_requested')`,
      [tenant,input.targetId,actor])
    await client.query(`UPDATE platform_social.targets SET state='waiting',attempts=0,error=NULL,next_at=now(),
      lease_owner=NULL,lease_until=NULL,updated_at=now() WHERE tenant_id=$1 AND id=$2`,[tenant,input.targetId])
    await client.query("UPDATE platform_social.plans SET state='enabled' WHERE tenant_id=$1 AND id=$2",[tenant,input.planId])
    await client.query('COMMIT')
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}

/** Confirm one immediate Meta target, or retry one definitely failed target. */
export async function requestManualPlatform(pool:Pool,tenant:number,actor:number,
  request:({kind:'draft';planId:string}|{kind:'target';targetId:string}|{kind:'retry';targetId:string;skipOptionalAiDeclaration?:boolean}) & {autoSubmit?:boolean},group:ManualPlatformGroup = 'meta') {
  const {platforms,event} = platformScope(group)
  const { SocialError } = await import('./plans')
  if (request.autoSubmit && group !== 'domestic') throw new SocialError('此平台不支持该确认方式。',409)
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const plan = await client.query(`SELECT p.id,p.state,p.asset_id,p.publish_at,
      p.publish_at<=clock_timestamp() AS overdue FROM platform_social.plans p
      WHERE p.tenant_id=$1 AND (p.id=$2::uuid OR p.id IN (
        SELECT t.plan_id FROM platform_social.targets t WHERE t.tenant_id=$1 AND t.id=$3::uuid))
      FOR UPDATE OF p`,[tenant,request.kind==='draft'?request.planId:null,request.kind!=='draft'?request.targetId:null])
    if (plan.rowCount !== 1) throw new SocialError('计划不存在或已变更。',409)
    const p = plan.rows[0]
    const targets = await client.query(`SELECT t.id,t.state,t.attempts,t.error,a.platform,a.state AS account_state,s.deleted_at,
      EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
        AND e.event='created_immediate') AS immediate,
      EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
        AND e.event='submit_intent') AS submitted,
      EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
        AND e.event='${event}'
        AND (e.created_at>=now()-interval '5 minutes' OR (t.next_at=$5 AND $5>e.created_at
          AND NOT EXISTS(SELECT 1 FROM platform_social.events mode WHERE mode.tenant_id=t.tenant_id
            AND mode.target_id=t.id AND mode.event='created_immediate')))
        AND NOT EXISTS(SELECT 1 FROM platform_social.events later WHERE later.tenant_id=e.tenant_id
          AND later.target_id=e.target_id AND later.id>e.id AND later.event IN ('submit_intent','retry_requested','plan_closed'))) AS pending
      FROM platform_social.targets t JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
      JOIN platform_social.assets s ON s.tenant_id=t.tenant_id AND s.id=$3
      WHERE t.tenant_id=$1 AND t.plan_id=$2 AND ($4::uuid IS NULL OR t.id=$4)
        AND a.platform=ANY($6::text[]) ORDER BY t.id FOR UPDATE OF t`,
      [tenant,p.id,p.asset_id,request.kind!=='draft'?request.targetId:null,p.publish_at,platforms])
    const rows = targets.rows
    if (!rows.length || rows.some(t => !platforms.includes(t.platform) ||
      t.account_state !== 'connected' || t.deleted_at))
      throw new SocialError('仅支持账号和视频有效的当前平台任务。',409)
    if (request.kind !== 'retry') {
      if (!['draft','enabled','closed'].includes(p.state) || rows.some(t =>
        t.state !== 'waiting' || t.attempts !== 0 || t.submitted || t.pending))
        throw new SocialError('此计划不可重复确认。',409)
      if (['domestic','youtube'].includes(group) && !p.overdue)
        throw new SocialError('辅助发布需到计划时间后由本人确认。',409)
      const immediate = rows.every(t => t.immediate)
      // Only an explicit workbench confirmation can start an overdue,
      // never-submitted target. Preserve the original plan time.
      if (!immediate && p.overdue)
        await client.query(`INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event)
          SELECT $1,unnest($2::uuid[]),$3,'schedule_catchup_requested'`,[tenant,rows.map(t=>t.id),actor])
      await client.query(`UPDATE platform_social.plans SET state='enabled',
        publish_at=CASE WHEN $3 THEN now() ELSE publish_at END WHERE tenant_id=$1 AND id=$2`,[tenant,p.id,immediate])
    } else {
      const t = rows[0]
      if (rows.length !== 1 || t.id !== request.targetId || t.state !== 'failed' || !['enabled','completed'].includes(p.state))
        throw new SocialError('仅可补发已明确失败的记录。',409)
      if (request.skipOptionalAiDeclaration && (group !== 'channels' || t.error !== '视频号 AI 内容声明尚未核实'))
        throw new SocialError('此记录不能跳过可选视频标注。',409)
      await client.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,'retry_requested')",[tenant,t.id,actor])
      if (request.skipOptionalAiDeclaration)
        await client.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,'channels_optional_ai_label_skipped')",[tenant,t.id,actor])
      await client.query("UPDATE platform_social.plans SET state='enabled' WHERE tenant_id=$1 AND id=$2",[tenant,p.id])
    }
    for (const t of rows) {
      await client.query(`UPDATE platform_social.targets SET state='waiting',
        next_at=CASE WHEN $3 THEN now() ELSE next_at END,attempts=0,error=NULL,
        updated_at=now() WHERE tenant_id=$1 AND id=$2`,[tenant,t.id,request.kind==='retry' || t.immediate || p.overdue])
      await client.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,$4)",[tenant,t.id,actor,event])
      if (request.autoSubmit)
        await client.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,'domestic_auto_submit_requested')",[tenant,t.id,actor])
    }
    await client.query('COMMIT')
    return {planId:String(p.id)}
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}

/** A scheduled confirmation that missed its window is never sent automatically. */
export async function markMissedManualPlatformTargets(pool:Pool, group:ManualPlatformGroup = 'meta') {
  const {sqlPlatforms,event} = platformScope(group)
  const result = await pool.query(`SELECT t.id FROM platform_social.targets t
    JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
    JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
    WHERE t.state='waiting' AND p.state='enabled' AND a.platform IN (${sqlPlatforms})
      AND t.next_at<now()-interval '5 minutes'
      AND EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
        AND e.event='${event}' AND e.actor_id IS NOT NULL
        AND NOT EXISTS(SELECT 1 FROM platform_social.events later WHERE later.tenant_id=e.tenant_id
          AND later.target_id=e.target_id AND later.id>e.id AND later.event IN ('submit_intent','retry_requested','plan_closed')))`)
  if (result.rowCount) {
    const { markMissedSocialTargets } = await import('./scheduler')
    await markMissedSocialTargets(pool,result.rows.map(row => String(row.id)))
  }
}
