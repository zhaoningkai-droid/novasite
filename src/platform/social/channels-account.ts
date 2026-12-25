import { randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import path from 'node:path'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { SocialError } from './plans'
import { runSauBridge } from './sau-bridge'

type Pool = PostgresAdapter['pool']
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function manageChannelsAccount(pool:Pool, tenantId:number, id:string,
  action:'check'|'renew'|'confirm', bridge:typeof runSauBridge = runSauBridge, expectedExternalId?:string) {
  const current = await pool.query(`SELECT external_id,credential_ref FROM platform_social.accounts
    WHERE tenant_id=$1 AND id=$2 AND platform='wechat' AND state<>'disabled'`,[tenantId,id])
  const row = current.rows[0]
  if (!row || !uuid.test(row.credential_ref)) throw new SocialError('视频号账号不可用，请刷新。',409)
  const ref = action === 'renew' ? randomUUID() : row.credential_ref
  const request = {tenantId,accountId:ref,platform:'wechat' as const}
  const discardScan = async () => {
    const root = process.env.SOCIAL_SAU_STATE_ROOT
    if (action !== 'renew' || !root || !path.isAbsolute(root) || bridge !== runSauBridge) return
    await unlink(path.join(root,String(tenantId),ref,'cookies','tencent_account.json'))
      .catch((error:NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error })
  }
  try {
    if (action === 'renew') {
      const login = await bridge({...request,action:'login'})
      if (login.state !== 'connected') throw new SocialError('扫码未完成，原账号未变更。',409)
    }
    const identity = await bridge({...request,action:'identity'})
    const pending = row.external_id.startsWith('pending:')
    const verified = identity.state === 'connected' && typeof identity.externalId === 'string' &&
      /^[A-Za-z0-9_.-]+$/.test(identity.externalId) && typeof identity.nickname === 'string' &&
      identity.nickname.trim().length > 0 && identity.nickname.length <= 100
    if (action === 'confirm' && (!pending || !verified || identity.externalId !== expectedExternalId))
      throw new SocialError('待核实账号已变更，请重新检查身份。',409)
    if (action === 'check' && pending && verified)
      return {ok:true,id,identityPending:true,candidate:{externalId:identity.externalId,nickname:identity.nickname}}
    const matches = verified && (pending || identity.externalId === row.external_id)
    if (!matches && action === 'renew')
      throw new SocialError(verified ? '扫码视频号与原账号不一致，已保留原绑定。' : '无法核实视频号身份，已保留原绑定。',409)
    if (!verified && identity.state !== 'expired')
      throw new SocialError('视频号身份尚未核实，原状态已保留。',503)
    const result = await pool.query(`UPDATE platform_social.accounts SET
        state=$5,credential_ref=$6,external_id=$7,nickname=COALESCE($8,nickname),updated_at=now()
      WHERE tenant_id=$1 AND id=$2 AND platform='wechat' AND credential_ref=$3
        AND external_id=$4 AND state<>'disabled'`,
      [tenantId,id,row.credential_ref,row.external_id,matches?'connected':'expired',ref,
        matches?identity.externalId:row.external_id,matches?identity.nickname:null])
    if (!result.rowCount) throw new SocialError('绑定已变更，请刷新后核实。',409)
    if (!matches) throw new SocialError(verified ? '登录身份已变更，请用原视频号重新授权。' : '视频号登录已失效，请重新授权。',409)
    return {ok:true,id,identityPending:false}
  } catch (error) {
    await discardScan()
    throw error
  }
}
