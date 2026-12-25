import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { SocialError } from './plans'

/** Request closure of the current assisted browser window after operator review. */
export async function finishDomesticHandoff(pool:PostgresAdapter['pool'],tenant:number,id:string,actor:number) {
  const result = await pool.query(`WITH active_handoff AS MATERIALIZED (
    SELECT t.tenant_id,t.id,t.lease_owner FROM platform_social.targets t
    JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
    WHERE t.tenant_id=$1 AND t.id=$2 AND t.state='running'
      AND t.lease_owner IS NOT NULL AND t.lease_until>clock_timestamp()
      AND (t.error LIKE '等待本人%确认发布' OR t.error IN ('等待本人修正平台标题或文案','等待核实账号身份'))
      AND a.platform IN ('kuaishou','xiaohongshu')
    FOR UPDATE OF t
  ) INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event)
    SELECT c.tenant_id,c.id,$3,'domestic_handoff_finish:' || c.lease_owner::text FROM active_handoff c
    WHERE NOT EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=c.tenant_id
      AND e.target_id=c.id AND e.event='domestic_handoff_finish:' || c.lease_owner::text)
    RETURNING id`,[tenant,id,actor])
  if (!result.rowCount) throw new SocialError('辅助窗口已结束或尚未准备好，请刷新记录。',409)
}

export async function domesticHandoffFinishRequested(pool:PostgresAdapter['pool'],tenant:number,id:string,lease:string) {
  const result = await pool.query(`SELECT 1 FROM platform_social.targets t
    JOIN platform_social.events e ON e.tenant_id=t.tenant_id AND e.target_id=t.id
      AND e.event='domestic_handoff_finish:' || t.lease_owner::text
    WHERE t.tenant_id=$1 AND t.id=$2 AND t.lease_owner=$3 AND t.state='running'
      AND t.lease_until>clock_timestamp()`,[tenant,id,lease])
  return Boolean(result.rowCount)
}
