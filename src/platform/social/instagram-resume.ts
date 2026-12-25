import { randomUUID } from 'node:crypto'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { SocialError, socialAccountSnapshot } from './plans'
import { inspectInstagramContainer, instagramContainerPending, publishInstagramContainer, type MetaCredential } from './meta-client'
import { readMetaSecret } from './meta-vault'

const pendingReceipt = 'Instagram 已请求发表，结果待核实，请勿重复提交'
type Pool = PostgresAdapter['pool']
const targetSQL = `SELECT t.external_job,t.account_id,a.external_id,a.credential_ref,
  (SELECT e.event FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
    AND e.event LIKE 'account_snapshot:%' ORDER BY e.id LIMIT 1) AS snapshot
  FROM platform_social.targets t JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
  JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
  WHERE t.tenant_id=$1 AND t.id=$2 AND t.state='unknown' AND t.error=$3
    AND a.platform='instagram' AND a.state='connected' AND p.state='enabled'`

/** Resume only the original, explicitly confirmed container. An uncertain POST can never be retried here. */
export async function resumeInstagramContainer(pool:Pool,tenant:number,target:string,actor:number) {
  if (process.env.SOCIAL_META_ALLOW_PUBLISH !== 'true') throw new SocialError('Meta 真实发布尚未启用。',409)
  const row = (await pool.query(targetSQL,[tenant,target,instagramContainerPending])).rows[0]
  if (!row || !/^\d+$/.test(String(row.external_job || '')) ||
    row.snapshot !== socialAccountSnapshot('instagram',row.external_id))
    throw new SocialError('此记录不能继续发表，请先核实平台结果。',409)
  const credential = await readMetaSecret<MetaCredential>(row.credential_ref)
  if (credential.tenantId !== tenant || credential.platform !== 'instagram' || credential.externalId !== row.external_id)
    throw new SocialError('原 Instagram 账号身份不匹配。',409)
  let status:string
  try { status = await inspectInstagramContainer(credential,row.external_job) }
  catch { throw new SocialError('无法核实原 Instagram 容器及账号。',409) }
  if (status !== 'FINISHED') throw new SocialError('原容器尚未就绪，请先核实平台状态。',409)

  const lease = randomUUID(), client = await pool.connect()
  try {
    await client.query('BEGIN')
    const locked = (await client.query(targetSQL + ' FOR UPDATE OF t,a,p',[tenant,target,instagramContainerPending])).rows[0]
    if (!locked || locked.external_job !== row.external_job || locked.account_id !== row.account_id ||
      locked.credential_ref !== row.credential_ref || locked.snapshot !== row.snapshot || locked.external_id !== row.external_id)
      throw new SocialError('记录或账号已变更，请刷新核实。',409)
    const prior = await client.query("SELECT 1 FROM platform_social.events WHERE tenant_id=$1 AND target_id=$2 AND event='instagram_container_publish_intent' LIMIT 1",[tenant,target])
    if (prior.rowCount) throw new SocialError('已请求过发表，请先核实平台结果。',409)
    await client.query(`INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event)
      VALUES($1,$2,$3,'instagram_container_publish_intent')`,[tenant,target,actor])
    await client.query(`UPDATE platform_social.targets SET state='running',lease_owner=$3,
      lease_until=now()+interval '15 minutes',error=$4,updated_at=now() WHERE tenant_id=$1 AND id=$2`,
      [tenant,target,lease,pendingReceipt])
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally { client.release() }

  // The intent is durable before the only POST. A timeout or lost response stays unknown.
  let mediaId:string|undefined
  try { mediaId = await publishInstagramContainer(credential,row.external_job) } catch { /* Never retry an uncertain request. */ }
  const finish = await pool.connect()
  try {
    await finish.query('BEGIN')
    const changed = await finish.query(`UPDATE platform_social.targets SET state='unknown',external_job=COALESCE($4,external_job),
      error=$5,lease_owner=NULL,lease_until=NULL,updated_at=now()
      WHERE tenant_id=$1 AND id=$2 AND state='running' AND lease_owner=$3 RETURNING id`,
      [tenant,target,lease,mediaId ?? null,pendingReceipt])
    if (!changed.rowCount) throw new SocialError('记录已变更，请核实平台结果。',409)
    await finish.query('INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,$4)',
      [tenant,target,actor,mediaId ? 'instagram_container_publish_receipt' : 'instagram_container_publish_unknown'])
    await finish.query('COMMIT')
  } catch (error) { await finish.query('ROLLBACK').catch(() => {}); throw error }
  finally { finish.release() }
  return {received:!!mediaId}
}
