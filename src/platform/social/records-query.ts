// Parameters are tenant, plan, platform, state, from, until and edit permission.
const socialRecordsBaseSQL = `SELECT t.id,p.id AS plan_id,p.name,CASE WHEN $7::boolean THEN p.caption ELSE NULL END AS caption,
          CASE WHEN $7::boolean THEN p.asset_id ELSE NULL END AS asset_id,a.platform,a.nickname,a.external_id,t.state,t.next_at,t.work_url,
          CASE WHEN $7::boolean THEN t.external_job ELSE NULL END AS external_job,t.error,t.attempts,
          (t.state='published' AND EXISTS (SELECT 1 FROM platform_social.events e
            WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id AND e.event='manual_verified_published')) AS manually_confirmed,
          (t.state='waiting' AND p.state='enabled' AND t.next_at<now()-interval '5 minutes') AS overdue,
          (t.state='waiting' AND p.state='enabled' AND a.state='connected' AND a.platform IN ('douyin','youtube')
            AND NOT EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
              AND e.event=CASE a.platform WHEN 'douyin' THEN 'manual_publish_requested' ELSE 'youtube_publish_requested' END
              AND e.actor_id IS NOT NULL AND (e.created_at>=now()-interval '5 minutes' OR
                (a.platform='youtube' AND p.publish_at=t.next_at AND p.publish_at>e.created_at
                  AND NOT EXISTS(SELECT 1 FROM platform_social.events mode WHERE mode.tenant_id=t.tenant_id
                    AND mode.target_id=t.id AND mode.event='created_immediate')))
              AND NOT EXISTS(SELECT 1 FROM platform_social.events later WHERE later.tenant_id=e.tenant_id
                AND later.target_id=e.target_id AND later.id>e.id AND later.event IN ('submit_intent','retry_requested','plan_closed')))) AS awaiting_manual_confirmation,
          (t.state='waiting' AND p.state='enabled' AND a.platform IN ('kuaishou','xiaohongshu')
            AND NOT EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
              AND e.event='domestic_publish_requested' AND NOT EXISTS(SELECT 1 FROM platform_social.events later
                WHERE later.tenant_id=e.tenant_id AND later.target_id=e.target_id AND later.id>e.id
                  AND later.event IN ('submit_intent','retry_requested','plan_closed')))) AS awaiting_domestic_confirmation,
          (t.state='waiting' AND p.state='closed') AS paused,
          (t.state='failed' AND t.error='已错过发布时间，请人工确认补发') AS missed,
          EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
            AND e.event='account_snapshot:' || a.platform || ':' || a.external_id) AS account_snapshot_valid,
          (t.state='failed' AND p.state IN ('enabled','completed') AND a.state='connected' AND s.deleted_at IS NULL
            AND EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
              AND e.event='account_snapshot:' || a.platform || ':' || a.external_id)) AS can_retry
          FROM platform_social.targets t JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
          JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
          JOIN platform_social.assets s ON s.tenant_id=p.tenant_id AND s.id=p.asset_id
          WHERE t.tenant_id=$1 AND p.state<>'draft' AND (t.state<>'waiting' OR t.next_at<=now()) AND ($2::uuid IS NULL OR p.id=$2)
          AND ($3::text IS NULL OR a.platform=$3) AND ($4::text IS NULL OR t.state=$4)
          AND ($5::timestamptz IS NULL OR t.next_at >= $5) AND ($6::timestamptz IS NULL OR t.next_at < $6)`

export const socialRecordsSQL = socialRecordsBaseSQL + ` ORDER BY t.updated_at DESC,t.id DESC LIMIT 500`
// Preserve database microseconds in the cursor, including when multiple targets change together.
export const socialRecordsPageSQL = `SELECT page.*,to_char(page.updated_at AT TIME ZONE 'UTC',
  'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_at FROM (` +
  socialRecordsBaseSQL.replace('t.id,p.id AS plan_id','t.id,t.updated_at,p.id AS plan_id') + `
  AND ($8::timestamptz IS NULL OR (t.updated_at,t.id)<($8::timestamptz,$9::uuid))
  ORDER BY t.updated_at DESC,t.id DESC LIMIT 501) page ORDER BY page.updated_at DESC,page.id DESC`
