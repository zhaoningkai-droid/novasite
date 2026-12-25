import { randomUUID } from 'node:crypto'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { unlink } from 'node:fs/promises'
import path from 'node:path'
import { SocialError } from './plans'
import { runSauBridge } from './sau-bridge'

export type DomesticPlatform = 'kuaishou'|'xiaohongshu'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isDomesticPlatform = (value:unknown):value is DomesticPlatform => value === 'kuaishou' || value === 'xiaohongshu'

/** Renew into a separate session and keep the old binding unless identity matches. */
export async function manageDomesticAccount(pool:PostgresAdapter['pool'],tenant:number,id:string,
  platform:DomesticPlatform,action:'check'|'renew'|'confirm',bridge:typeof runSauBridge = runSauBridge,expectedExternalId?:string) {
  const result = await pool.query(`SELECT external_id,credential_ref FROM platform_social.accounts
    WHERE tenant_id=$1 AND id=$2 AND platform=$3 AND state<>'disabled'`,[tenant,id,platform])
  const row = result.rows[0]
  if (!row || !uuid.test(row.credential_ref)) throw new SocialError('账号不可用，请刷新。',409)
  const ref = action === 'renew' ? randomUUID() : row.credential_ref
  const request = {tenantId:tenant,accountId:ref,platform}
  const discard = async () => {
    const root = process.env.SOCIAL_SAU_STATE_ROOT
    if (action === 'renew' && bridge === runSauBridge && root && path.isAbsolute(root))
      await unlink(path.join(root,String(tenant),ref,'cookies',platform+'_account.json')).catch(() => {})
  }
  try {
    if (action === 'renew' && (await bridge({...request,action:'login'})).state !== 'connected')
      throw new SocialError('扫码未完成，原绑定已保留。',409)
    const identity = await bridge({...request,action:'identity'})
    const verified = identity.state === 'connected' && typeof identity.externalId === 'string' &&
      /^[A-Za-z0-9_.-]{1,100}$/.test(identity.externalId) && typeof identity.nickname === 'string' &&
      identity.nickname.trim().length > 0 && identity.nickname.length <= 100
    const pending = String(row.external_id).startsWith('pending:')
    if (action === 'check' && pending && verified)
      return {ok:true,id,identityPending:true,candidate:{externalId:identity.externalId,nickname:identity.nickname}}
    if (action === 'confirm' && (!pending || !verified || identity.externalId !== expectedExternalId))
      throw new SocialError('待核实账号已变更，请重新检查身份。',409)
    const matches = verified && (pending || identity.externalId === row.external_id)
    if (!matches && action === 'renew') throw new SocialError('账号身份无法匹配，原绑定已保留。',409)
    if (!verified && identity.state !== 'expired') throw new SocialError('暂时无法核实账号身份，原绑定已保留。',503)
    const changed = await pool.query(`UPDATE platform_social.accounts SET state=$6,credential_ref=$7,
      external_id=$8,nickname=COALESCE($9,nickname),updated_at=now() WHERE tenant_id=$1 AND id=$2
      AND platform=$3 AND credential_ref=$4 AND external_id=$5 AND state<>'disabled'`,
      [tenant,id,platform,row.credential_ref,row.external_id,matches?'connected':'expired',ref,
        matches?identity.externalId:row.external_id,matches?identity.nickname:null])
    if (!changed.rowCount) throw new SocialError('绑定已变更，请刷新。',409)
    if (!matches) throw new SocialError('账号身份未通过检查，请重新授权。',409)
    return {ok:true,id,identityPending:false}
  } catch (error) { await discard(); throw error }
}
