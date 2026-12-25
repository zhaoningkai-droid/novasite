import pg from 'pg'
import { approvalRoundSQL, socialApprovalDigest } from '../src/platform/social/approval'

const target = process.argv[2]
if (!target || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target))
  throw new Error('Provide one target UUID.')
const url = new URL(process.env.DATABASE_URL || '')
if (!['localhost','127.0.0.1','[::1]'].includes(url.hostname) || url.pathname !== '/novasite')
  throw new Error('This inspection command is restricted to the local NovaSite database.')
const pool = new pg.Pool({connectionString:url.toString()})
const client = await pool.connect()
try {
  await client.query('BEGIN READ ONLY')
  const r = await client.query(`SELECT ${approvalRoundSQL} AS approval_round,t.id AS target_id,t.tenant_id,t.account_id,t.state,p.name,p.caption,
    p.publish_at,p.asset_id,a.platform,a.external_id,a.nickname,s.file_sha256
    FROM platform_social.targets t JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
    JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
    JOIN platform_social.assets s ON s.tenant_id=p.tenant_id AND s.id=p.asset_id
    WHERE t.id=$1`,[target])
  if (!r.rowCount || !r.rows[0].file_sha256) throw new Error('Target or file digest unavailable.')
  const x = r.rows[0]
  const digest = socialApprovalDigest({approvalRound:x.approval_round,tenantId:x.tenant_id,targetId:x.target_id,accountId:x.account_id,
    externalId:x.external_id,platform:x.platform,assetId:x.asset_id,fileSha256:x.file_sha256,
    caption:x.caption,publishAt:x.publish_at})
  console.log(JSON.stringify({approvalRound:x.approval_round,targetId:x.target_id,companyId:x.tenant_id,plan:x.name,platform:x.platform,
    account:x.nickname,externalId:x.external_id,assetId:x.asset_id,caption:x.caption,
    publishAt:x.publish_at,state:x.state,digest},null,2))
  await client.query('ROLLBACK')
} catch (error) { await client.query('ROLLBACK'); throw error }
finally { client.release(); await pool.end() }
