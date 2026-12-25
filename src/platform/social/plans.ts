import { createHash, randomUUID } from 'node:crypto'
import type { PostgresAdapter } from '@payloadcms/db-postgres'

type Pool = PostgresAdapter['pool']
export const socialPlatforms = ['douyin','kuaishou','xiaohongshu','wechat','facebook','instagram','tiktok','youtube'] as const
// Only these platforms currently have a publishing adapter.
export const socialPublishPlatforms:readonly string[] = ['douyin','wechat','facebook','instagram','kuaishou','xiaohongshu','youtube']
export const socialAccountSnapshot = (platform:string,externalId:string) => 'account_snapshot:' + platform + ':' + externalId

export class SocialError extends Error {
  constructor(message: string, public status = 422) { super(message) }
}

export async function createSocialPlan(pool: Pool, input: {
  tenantId: number; actorId: number; requestKey: string; name: string; caption: string
  assetId: string; accountIds: string[]; publishAt: Date; enabled: boolean; immediate?:boolean; approveDouyin?:boolean; approveMeta?:boolean; approveChannels?:boolean; approveDomestic?:boolean; approveDomesticSubmit?:boolean; approveYoutube?:boolean; youtubeMadeForKids?:boolean; aiGenerated?:boolean
}) {
  const { tenantId, actorId, requestKey, assetId, accountIds, publishAt, enabled } = input
  const name = input.name.trim(), caption = input.caption.trim()
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if (!uuid.test(requestKey) || !uuid.test(assetId) || !accountIds.length ||
      accountIds.length > 8 || new Set(accountIds).size !== accountIds.length ||
      accountIds.some(id => !uuid.test(id)) || !name || name.length > 200 ||
      !caption || caption.length > 10000 || !Number.isFinite(publishAt.getTime()))
    throw new SocialError('请检查计划名称、视频、平台和文案。')
  // Immediate requests use a fresh browser timestamp on each retry.
  const fingerprint = createHash('sha256').update(JSON.stringify([
    tenantId,actorId,name,caption,assetId.toLowerCase(),[...accountIds].map(id=>id.toLowerCase()).sort(),
    Boolean(input.immediate),input.immediate ? null : publishAt.toISOString(),enabled,
    input.aiGenerated === true,input.approveDouyin === true,input.approveMeta === true,input.approveChannels === true,input.approveDomestic === true,
    ...(typeof input.youtubeMadeForKids === 'boolean' ? [input.youtubeMadeForKids,input.approveYoutube === true] : []),
    ...(input.approveDomesticSubmit === true ? ['domestic-workbench-submit-v1'] : []),
  ])).digest('hex')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[tenantId + ':' + requestKey])
    const previous = await client.query(`SELECT p.id, EXISTS (
      SELECT 1 FROM platform_social.targets t JOIN platform_social.events e
        ON e.tenant_id=t.tenant_id AND e.target_id=t.id
      WHERE t.tenant_id=p.tenant_id AND t.plan_id=p.id AND e.event=$3
    ) AS matches FROM platform_social.plans p WHERE p.tenant_id=$1 AND p.request_key=$2`,
      [tenantId,requestKey,'request_fingerprint:' + fingerprint])
    if (previous.rowCount) {
      if (!previous.rows[0].matches)
        throw new SocialError('此提交编号已用于其他内容或旧计划，请先查看发布计划，避免重复发布。',409)
      await client.query('COMMIT')
      return String(previous.rows[0].id)
    }
    const now = (await client.query('SELECT clock_timestamp() AS at')).rows[0].at as Date
    if (enabled && !input.immediate && publishAt.getTime() <= now.getTime())
      throw new SocialError('定时发布时间必须晚于当前时间。已错过的计划请单独确认补发。',409)
    const asset = await client.query('SELECT id,media_id,video_project_id,approved_revision FROM platform_social.assets WHERE tenant_id=$1 AND id=$2 AND deleted_at IS NULL FOR SHARE',[tenantId,assetId])
    if (!asset.rowCount) throw new SocialError('视频素材不存在或已删除。',404)
    const source = asset.rows[0]
    if (source.video_project_id) {
      const revision = await client.query(`SELECT id FROM platform_video.projects
        WHERE tenant_id=$1 AND id=$2 AND status='approved' AND revision=approved_revision
          AND approved_revision=$3 AND deliverables->>'videoMediaId'=$4 FOR SHARE`,
        [tenantId,source.video_project_id,source.approved_revision,String(source.media_id)])
      if (!revision.rowCount) throw new SocialError('云剪成片已重新剪辑或撤回审核，请刷新后重新选片。',409)
    }
    const accounts = await client.query("SELECT id,platform,external_id FROM platform_social.accounts WHERE tenant_id=$1 AND id=ANY($2::uuid[]) AND state='connected' FOR SHARE",[tenantId,accountIds])
    if (accounts.rowCount !== accountIds.length) throw new SocialError('部分账号未连接或不属于当前公司。')
    if (accounts.rows.some(account => !socialPublishPlatforms.includes(account.platform) ||
      !/^[A-Za-z0-9_.-]{1,100}$/.test(String(account.external_id))))
      throw new SocialError('所选平台尚未完成发布接入或账号身份核实。',409)
    if (accounts.rows.some(a => a.platform === 'youtube') && typeof input.youtubeMadeForKids !== 'boolean')
      throw new SocialError('请明确选择 YouTube 视频是否面向儿童。')
    const id = randomUUID()
    // Use the database clock for immediately claimable work, including across hosts.
    const effectiveAt = input.immediate ? now : publishAt
    await client.query(`INSERT INTO platform_social.plans(id,tenant_id,request_key,name,caption,asset_id,publish_at,state,actor_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[id,tenantId,requestKey,name,caption,assetId,effectiveAt,enabled?'enabled':'draft',actorId])
    for (const accountId of accountIds) {
      const target = randomUUID()
      const account = accounts.rows.find(a => a.id === accountId.toLowerCase())!
      await client.query(`INSERT INTO platform_social.targets(id,tenant_id,plan_id,account_id,state,next_at)
        VALUES($1,$2,$3,$4,'waiting',$5)`,[target,tenantId,id,accountId,effectiveAt])
      await client.query('INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,$4)',[tenantId,target,actorId,input.immediate ? 'created_immediate' : 'created'])
      if (accountId === accountIds[0])
        await client.query('INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,$4)',
          [tenantId,target,actorId,'request_fingerprint:' + fingerprint])
      await client.query('INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,$4)',
        [tenantId,target,actorId,socialAccountSnapshot(account.platform,account.external_id)])
      if (account.platform === 'youtube') {
        await client.query('INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,$4)',
          [tenantId,target,actorId,input.youtubeMadeForKids ? 'youtube_audience:children' : 'youtube_audience:general'])
        if (input.approveYoutube && enabled && input.immediate)
          await client.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,'youtube_publish_requested')",[tenantId,target,actorId])
      }
      if (input.aiGenerated === true) {
        await client.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,'ai_declaration_confirmed')",[tenantId,target,actorId])
      }
      if (input.approveChannels && enabled && accounts.rows.some(a => a.id === accountId && a.platform === 'wechat'))
        await client.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,'channels_publish_requested')",[tenantId,target,actorId])
      if (input.approveDomestic && enabled && input.immediate && accounts.rows.some(a => a.id === accountId && ['kuaishou','xiaohongshu'].includes(a.platform)))
        await client.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,'domestic_publish_requested')",[tenantId,target,actorId])
      if (input.approveDomesticSubmit && input.approveDomestic && enabled && input.immediate && accounts.rows.some(a => a.id === accountId && ['kuaishou','xiaohongshu'].includes(a.platform)))
        await client.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,'domestic_auto_submit_requested')",[tenantId,target,actorId])
      if (input.approveMeta && enabled &&
          accounts.rows.some(a => a.id === accountId && ['facebook','instagram'].includes(a.platform))) {
        await client.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,'meta_publish_requested')",[tenantId,target,actorId])
      }
      if (input.approveDouyin && enabled && input.immediate &&
          accounts.rows.some(a => a.id === accountId && a.platform === 'douyin')) {
        await client.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,'manual_publish_requested')",[tenantId,target,actorId])
      }
    }
    await client.query('COMMIT')
    return id
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}

export async function setSocialPlanEnabled(pool: Pool, tenantId: number, id: string, enabled: boolean) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const plan = await client.query(`SELECT state,publish_at FROM platform_social.plans
      WHERE tenant_id=$1 AND id=$2 FOR UPDATE`,[tenantId,id])
    const state = plan.rows[0]?.state
    if (!plan.rowCount || !(enabled ? ['draft','closed'] : ['enabled']).includes(state))
      throw new SocialError('计划不存在或状态已变更。',409)
    const targets = await client.query(`SELECT id,state,attempts FROM platform_social.targets
      WHERE tenant_id=$1 AND plan_id=$2 FOR UPDATE`,[tenantId,id])
    // Closing stops future work even if another target is in flight. Its
    // result remains available for reconciliation. Reopening must wait.
    if (enabled && targets.rows.some(t => ['running','unknown'].includes(t.state)))
      throw new SocialError('计划正在执行或等待核实，暂不能更改。',409)
    let missed = 0
    if (!enabled) {
      await client.query(`INSERT INTO platform_social.events(tenant_id,target_id,event)
        SELECT tenant_id,id,'plan_closed' FROM platform_social.targets
        WHERE tenant_id=$1 AND plan_id=$2 AND state='waiting'`,[tenantId,id])
    }
    if (enabled) {
      const immediate = await client.query(`SELECT 1 FROM platform_social.events e
        JOIN platform_social.targets t ON t.tenant_id=e.tenant_id AND t.id=e.target_id
        WHERE t.tenant_id=$1 AND t.plan_id=$2 AND e.event='created_immediate' LIMIT 1`,[tenantId,id])
      if (immediate.rowCount && state === 'draft') {
        await client.query('UPDATE platform_social.plans SET publish_at=now() WHERE tenant_id=$1 AND id=$2',[tenantId,id])
        await client.query("UPDATE platform_social.targets SET next_at=now() WHERE tenant_id=$1 AND plan_id=$2 AND state='waiting' AND attempts=0",[tenantId,id])
      } else {
        // Reopening is an explicit action. Do not treat a passed deadline as
        // ordinary polling jitter, even if the worker is currently offline.
        const expired = await client.query(`WITH missed AS (
          UPDATE platform_social.targets SET state='failed',updated_at=now(),
            error='已错过发布时间，请人工确认补发'
          WHERE tenant_id=$1 AND plan_id=$2 AND state='waiting' AND next_at<now()
          RETURNING tenant_id,id
        ) INSERT INTO platform_social.events(tenant_id,target_id,event)
          SELECT tenant_id,id,'missed' FROM missed`,[tenantId,id])
        missed = expired.rowCount || 0
      }
    }
    const completed = missed > 0 && missed === targets.rows.filter(t => t.state === 'waiting').length
    await client.query('UPDATE platform_social.plans SET state=$3 WHERE tenant_id=$1 AND id=$2',
      [tenantId,id,completed?'completed':enabled?'enabled':'closed'])
    await client.query('COMMIT')
    return {missed}
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}

/** Soft-delete the social reference only. Original media and published works remain untouched. */
export async function deleteSocialAsset(pool: Pool, tenantId: number, id: string) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const asset = await client.query('SELECT id FROM platform_social.assets WHERE tenant_id=$1 AND id=$2 AND deleted_at IS NULL FOR UPDATE',[tenantId,id])
    if (!asset.rowCount) throw new SocialError('素材不存在。',404)
    const references = await client.query(`SELECT p.name FROM platform_social.plans p WHERE p.tenant_id=$1 AND p.asset_id=$2
      AND (p.state IN ('draft','enabled','closed') OR (p.state='completed' AND EXISTS (
        SELECT 1 FROM platform_social.targets t WHERE t.tenant_id=p.tenant_id AND t.plan_id=p.id AND t.state='failed')))
      ORDER BY p.created_at`,[tenantId,id])
    if (references.rowCount) throw new SocialError('素材仍被以下计划引用，请先取消计划。' + references.rows.map(r => r.name).join('、'),409)
    await client.query('UPDATE platform_social.assets SET deleted_at=now() WHERE tenant_id=$1 AND id=$2',[tenantId,id])
    await client.query('COMMIT')
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}

export async function cancelSocialPlan(pool: Pool, tenantId: number, id: string) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const plan = await client.query(`SELECT p.id FROM platform_social.plans p WHERE p.tenant_id=$1 AND p.id=$2
      AND (p.state IN ('draft','enabled','closed') OR (p.state='completed' AND EXISTS (
        SELECT 1 FROM platform_social.targets t WHERE t.tenant_id=p.tenant_id AND t.plan_id=p.id AND t.state='failed')))
      FOR UPDATE OF p`,[tenantId,id])
    if (!plan.rowCount) throw new SocialError('计划不存在或已结束。',409)
    const active = await client.query("SELECT state FROM platform_social.targets WHERE tenant_id=$1 AND plan_id=$2 FOR UPDATE",[tenantId,id])
    if (active.rows.some(t => ['running','unknown'].includes(t.state))) throw new SocialError('请先核实正在发布的目标。',409)
    await client.query("UPDATE platform_social.targets SET state='cancelled',updated_at=now() WHERE tenant_id=$1 AND plan_id=$2 AND state='waiting'",[tenantId,id])
    await client.query("UPDATE platform_social.plans SET state='cancelled' WHERE tenant_id=$1 AND id=$2",[tenantId,id])
    await client.query('COMMIT')
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}

/** Only failed targets can be retried. Unknown results must be reconciled with the platform first. */
export async function retrySocialTarget(pool: Pool, tenantId: number, id: string) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(`SELECT p.id FROM platform_social.plans p JOIN platform_social.targets t
      ON t.tenant_id=p.tenant_id AND t.plan_id=p.id WHERE t.tenant_id=$1 AND t.id=$2 FOR UPDATE OF p`,[tenantId,id])
    const r = await client.query(`UPDATE platform_social.targets t SET state='waiting',next_at=now(),
      attempts=0,error=NULL,updated_at=now() FROM platform_social.plans p,platform_social.accounts a,platform_social.assets s
      WHERE t.tenant_id=$1 AND t.id=$2 AND t.state='failed' AND p.tenant_id=t.tenant_id AND p.id=t.plan_id
        AND p.state IN ('enabled','completed') AND a.tenant_id=t.tenant_id AND a.id=t.account_id AND a.state='connected'
        AND s.tenant_id=p.tenant_id AND s.id=p.asset_id AND s.deleted_at IS NULL RETURNING p.id`,[tenantId,id])
    if (!r.rowCount) throw new SocialError('此记录不可补发，请核对账号和素材状态。',409)
    await client.query("UPDATE platform_social.plans SET state='enabled' WHERE tenant_id=$1 AND id=$2 AND state='completed'",[tenantId,r.rows[0].id])
    await client.query("INSERT INTO platform_social.events(tenant_id,target_id,event) VALUES($1,$2,'retry_requested')",[tenantId,id])
    await client.query('COMMIT')
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}

// The group confirmation can be unavailable after another target has finished.
// Return only untouched, eligible targets for a separate operator confirmation.
function manualStartTargetsSQL(platforms:string,event:string,alias:string,requireDue:boolean) {
  return `COALESCE(jsonb_agg(jsonb_build_object('id',t.id,'platform',a.platform,'nickname',a.nickname,
    'externalId',a.external_id)) FILTER (WHERE a.platform IN (${platforms})
    AND p.state IN ('draft','enabled','closed') ${requireDue ? 'AND p.publish_at<=now()' : ''}
    AND a.state='connected' AND t.state='waiting' AND t.attempts=0
    AND EXISTS(SELECT 1 FROM platform_social.events snap WHERE snap.tenant_id=t.tenant_id
      AND snap.target_id=t.id AND snap.event='account_snapshot:' || a.platform || ':' || a.external_id)
    AND NOT EXISTS(SELECT 1 FROM platform_social.events sent WHERE sent.tenant_id=t.tenant_id
      AND sent.target_id=t.id AND sent.event='submit_intent')
    AND NOT EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
      AND e.event='${event}'
      AND (e.created_at>=now()-interval '5 minutes' OR (t.next_at=p.publish_at AND p.publish_at>e.created_at
        AND NOT EXISTS(SELECT 1 FROM platform_social.events mode WHERE mode.tenant_id=t.tenant_id
          AND mode.target_id=t.id AND mode.event='created_immediate')))
      AND NOT EXISTS(SELECT 1 FROM platform_social.events later WHERE later.tenant_id=e.tenant_id
        AND later.target_id=e.target_id AND later.id>e.id AND later.event IN ('submit_intent','retry_requested','plan_closed')))),
    '[]'::jsonb) AS ${alias}`
}

export async function listSocialPlans(pool:Pool,tenant:number,cursor?:{at:string;id:string},limit=200,planId?:string) {
  return (await pool.query(`SELECT p.id,p.name,p.caption,p.publish_at,p.state,p.asset_id,p.created_at,
    to_char(p.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_at,
    EXISTS(SELECT 1 FROM platform_social.targets ti JOIN platform_social.events ei
      ON ei.tenant_id=ti.tenant_id AND ei.target_id=ti.id
      WHERE ti.tenant_id=p.tenant_id AND ti.plan_id=p.id AND ei.event='created_immediate') AS immediate,
    max(a.nickname) AS manual_account_name,max(a.external_id) AS manual_external_id,
    COALESCE(jsonb_agg(jsonb_build_object('platform',a.platform,'nickname',a.nickname,'externalId',a.external_id))
      FILTER (WHERE a.id IS NOT NULL),'[]'::jsonb) AS target_accounts,
    ${manualStartTargetsSQL("'kuaishou','xiaohongshu'",'domestic_publish_requested','domestic_start_targets',true)},
    ${manualStartTargetsSQL("'facebook','instagram'",'meta_publish_requested','meta_start_targets',false)},
    (p.state IN ('draft','enabled','closed') AND count(t.id) FILTER (WHERE a.platform='douyin')=1
      AND bool_and(a.state='connected' AND t.state='waiting' AND t.attempts=0) FILTER (WHERE a.platform='douyin')
      AND EXISTS(SELECT 1 FROM platform_social.targets tt JOIN platform_social.events e
        ON e.tenant_id=tt.tenant_id AND e.target_id=tt.id
        JOIN platform_social.accounts aa ON aa.tenant_id=tt.tenant_id AND aa.id=tt.account_id
        WHERE tt.tenant_id=p.tenant_id AND tt.plan_id=p.id AND aa.platform='douyin'
          AND (e.event='created_immediate' OR (e.event='created' AND p.publish_at<=now())))
      AND NOT EXISTS(SELECT 1 FROM platform_social.targets tt JOIN platform_social.events e
        ON e.tenant_id=tt.tenant_id AND e.target_id=tt.id
        JOIN platform_social.accounts aa ON aa.tenant_id=tt.tenant_id AND aa.id=tt.account_id
        WHERE tt.tenant_id=p.tenant_id AND tt.plan_id=p.id AND aa.platform='douyin' AND e.event='submit_intent')
      AND NOT EXISTS(SELECT 1 FROM platform_social.targets tt JOIN platform_social.events e
        ON e.tenant_id=tt.tenant_id AND e.target_id=tt.id JOIN platform_social.accounts aa
        ON aa.tenant_id=tt.tenant_id AND aa.id=tt.account_id WHERE tt.tenant_id=p.tenant_id AND aa.platform='douyin'
        AND tt.plan_id=p.id AND e.event='manual_publish_requested' AND e.created_at>=now()-interval '5 minutes'
        AND NOT EXISTS(SELECT 1 FROM platform_social.events later WHERE later.tenant_id=e.tenant_id
          AND later.target_id=e.target_id AND later.id>e.id AND later.event='plan_closed'))) AS manual_douyin_start,
    (p.state IN ('draft','enabled','closed') AND count(t.id) FILTER (WHERE a.platform IN ('facebook','instagram'))>0
      AND bool_and(a.state='connected' AND t.state='waiting' AND t.attempts=0) FILTER (WHERE a.platform IN ('facebook','instagram'))
      AND NOT EXISTS(SELECT 1 FROM platform_social.targets tt JOIN platform_social.events e
        ON e.tenant_id=tt.tenant_id AND e.target_id=tt.id
        JOIN platform_social.accounts aa ON aa.tenant_id=tt.tenant_id AND aa.id=tt.account_id
        WHERE tt.tenant_id=p.tenant_id AND tt.plan_id=p.id AND aa.platform IN ('facebook','instagram')
        AND (e.event='submit_intent' OR (e.event='meta_publish_requested' AND NOT EXISTS(
          SELECT 1 FROM platform_social.events later WHERE later.tenant_id=e.tenant_id AND later.target_id=e.target_id
            AND later.id>e.id AND later.event IN ('plan_closed','retry_requested')))))) AS manual_meta_start,
    (p.state IN ('draft','enabled','closed') AND count(t.id) FILTER (WHERE a.platform='wechat')>0
      AND bool_and(a.state='connected' AND t.state='waiting' AND t.attempts=0) FILTER (WHERE a.platform='wechat')
      AND NOT EXISTS(SELECT 1 FROM platform_social.targets tt JOIN platform_social.events e
        ON e.tenant_id=tt.tenant_id AND e.target_id=tt.id
        JOIN platform_social.accounts aa ON aa.tenant_id=tt.tenant_id AND aa.id=tt.account_id
        WHERE tt.tenant_id=p.tenant_id AND tt.plan_id=p.id AND aa.platform='wechat'
        AND (e.event='submit_intent' OR (e.event='channels_publish_requested' AND NOT EXISTS(
          SELECT 1 FROM platform_social.events later WHERE later.tenant_id=e.tenant_id AND later.target_id=e.target_id
            AND later.id>e.id AND later.event IN ('plan_closed','retry_requested')))))) AS manual_channels_start,
    (p.state IN ('draft','enabled','closed') AND count(t.id) FILTER (WHERE a.platform IN ('kuaishou','xiaohongshu'))>0
      AND bool_and(a.state='connected' AND t.state='waiting' AND t.attempts=0) FILTER (WHERE a.platform IN ('kuaishou','xiaohongshu'))
      AND NOT EXISTS(SELECT 1 FROM platform_social.targets tt JOIN platform_social.events e
        ON e.tenant_id=tt.tenant_id AND e.target_id=tt.id
        JOIN platform_social.accounts aa ON aa.tenant_id=tt.tenant_id AND aa.id=tt.account_id
        WHERE tt.tenant_id=p.tenant_id AND tt.plan_id=p.id AND aa.platform IN ('kuaishou','xiaohongshu')
        AND (e.event='submit_intent' OR (e.event='domestic_publish_requested' AND NOT EXISTS(
          SELECT 1 FROM platform_social.events later WHERE later.tenant_id=e.tenant_id AND later.target_id=e.target_id
            AND later.id>e.id AND later.event IN ('plan_closed','retry_requested')))))) AS manual_domestic_start,
    max(CASE WHEN a.platform='youtube' THEN (SELECT e.event FROM platform_social.events e
      WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id AND e.event IN ('youtube_audience:children','youtube_audience:general')
      ORDER BY e.id DESC LIMIT 1) END) AS youtube_audience,
    (p.state IN ('draft','enabled','closed') AND count(t.id) FILTER (WHERE a.platform='youtube')>0
      AND bool_and(a.state='connected' AND t.state='waiting' AND t.attempts=0) FILTER (WHERE a.platform='youtube')
      AND NOT EXISTS(SELECT 1 FROM platform_social.targets tt JOIN platform_social.events e
        ON e.tenant_id=tt.tenant_id AND e.target_id=tt.id JOIN platform_social.accounts aa
        ON aa.tenant_id=tt.tenant_id AND aa.id=tt.account_id
        WHERE tt.tenant_id=p.tenant_id AND tt.plan_id=p.id AND aa.platform='youtube'
        AND (e.event='submit_intent' OR (e.event='youtube_publish_requested' AND NOT EXISTS(
          SELECT 1 FROM platform_social.events later WHERE later.tenant_id=e.tenant_id AND later.target_id=e.target_id
            AND later.id>e.id AND later.event IN ('plan_closed','retry_requested')))))) AS manual_youtube_start,
    count(t.id)::int AS target_count,count(t.id) FILTER (WHERE t.state='published')::int AS published_count,
    count(t.id) FILTER (WHERE t.state IN ('waiting','running'))::int AS active_count,
    count(t.id) FILTER (WHERE t.state='running')::int AS running_count,
    min(t.next_at) FILTER (WHERE t.state IN ('waiting','running')) AS next_active_at,
    count(t.id) FILTER (WHERE t.state='failed')::int AS failed_count,
    count(t.id) FILTER (WHERE t.state='failed' AND t.error='已错过发布时间，请人工确认补发')::int AS missed_count
    FROM platform_social.plans p LEFT JOIN platform_social.targets t ON t.tenant_id=p.tenant_id AND t.plan_id=p.id
    LEFT JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
    WHERE p.tenant_id=$1 AND ($2::timestamptz IS NULL OR (p.created_at,p.id)<($2::timestamptz,$3::uuid))
      AND ($5::uuid IS NULL OR p.id=$5)
    GROUP BY p.id ORDER BY p.created_at DESC,p.id DESC LIMIT $4`,[tenant,cursor?.at ?? null,cursor?.id ?? null,limit,planId ?? null])).rows
}
