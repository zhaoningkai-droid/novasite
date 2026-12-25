import { createHash, timingSafeEqual } from 'node:crypto'
import { lstat, readFile } from 'node:fs/promises'
import path from 'node:path'

export type SocialApprovalInput = {
  approvalRound:string; tenantId:number; targetId:string; accountId:string; externalId:string; platform:string
  assetId:string; fileSha256:string; caption:string; publishAt:string
}
// Only interpolate into statements where t is the tenant-scoped target.
export const approvalRoundSQL = `COALESCE((SELECT max(e.id) FROM platform_social.events e
  WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
    AND e.event IN ('retry_requested','submit_intent','plan_closed')),0)::text`

export function socialApprovalDigest(input:SocialApprovalInput) {
  return createHash('sha256').update(JSON.stringify([
    'novasite-social-approval-v2','public',input.approvalRound,input.tenantId,input.targetId,input.accountId,input.externalId,
    input.platform,input.assetId,input.fileSha256,input.caption,new Date(input.publishAt).toISOString(),
  ])).digest('hex')
}
export function matchesSocialApproval(input:SocialApprovalInput,expected:string | undefined) {
  if (!expected || !/^[0-9a-f]{64}$/.test(expected)) return false
  return timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(socialApprovalDigest(input),'hex'))
}
/** The operator creates this private file only after reviewing the exact targets. */
export async function readSocialApprovals(file:string):Promise<Map<string,string>> {
  if (!path.isAbsolute(file)) throw new Error('Approval file must be absolute.')
  const info = await lstat(file)
  if (!info.isFile() || info.isSymbolicLink() || (info.mode & 0o077) !== 0 || info.size > 65536)
    throw new Error('Approval file must be a private regular file.')
  const entries:unknown = JSON.parse(await readFile(file,'utf8'))
  if (!Array.isArray(entries) || !entries.length) throw new Error('Approval file is empty.')
  const approvals = new Map<string,string>()
  for (const entry of entries) {
    if (!entry || typeof entry.targetId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entry.targetId) ||
      typeof entry.digest !== 'string' || !/^[0-9a-f]{64}$/.test(entry.digest) || approvals.has(entry.targetId))
      throw new Error('Invalid approval entry.')
    approvals.set(entry.targetId,entry.digest)
  }
  return approvals
}

/** A stale approved worker must leave a new retry available for its new approval. */
export async function eligibleSocialTargets(pool:import('@payloadcms/db-postgres').PostgresAdapter['pool'],
  approvals:ReadonlyMap<string,string>) {
  const rows = await pool.query(`SELECT ${approvalRoundSQL} AS approval_round,t.id,t.tenant_id,t.account_id,
    a.platform,a.external_id,p.asset_id,p.caption,p.publish_at,s.file_sha256
    FROM platform_social.targets t
    JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
    JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
    JOIN platform_social.assets s ON s.tenant_id=t.tenant_id AND s.id=p.asset_id
    WHERE t.id=ANY($1::uuid[]) AND t.state='waiting' AND p.state='enabled'`,[[...approvals.keys()]])
  return rows.rows.filter(row => matchesSocialApproval({
    approvalRound:row.approval_round,tenantId:row.tenant_id,targetId:row.id,accountId:row.account_id,
    externalId:row.external_id,platform:row.platform,assetId:row.asset_id,fileSha256:row.file_sha256,
    caption:row.caption,publishAt:row.publish_at,
  },approvals.get(row.id))).map(row => String(row.id))
}
