import { randomUUID } from 'node:crypto'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { unlink } from 'node:fs/promises'
import path from 'node:path'
import { SocialError } from './plans'
import { runSauBridge } from './sau-bridge'

type Pool = PostgresAdapter['pool']
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function manageDouyinAccount(pool:Pool, tenantId:number, id:string,
  action:'check'|'renew', bridge:typeof runSauBridge = runSauBridge) {
  const current = await pool.query(`SELECT external_id,credential_ref FROM platform_social.accounts
    WHERE tenant_id=$1 AND id=$2 AND platform='douyin' AND state<>'disabled'`,[tenantId,id])
  const row = current.rows[0]
  if (!row || !uuid.test(row.credential_ref)) throw new SocialError('抖音账号不可用，请刷新。',409)
  // Scan into a fresh private directory so an incorrect scan cannot overwrite a live session.
  const ref = action === 'renew' ? randomUUID() : row.credential_ref
  const request = {tenantId,accountId:ref,platform:'douyin' as const}
  const discardScan = async () => {
    const root = process.env.SOCIAL_SAU_STATE_ROOT
    if (action !== 'renew' || !root || !path.isAbsolute(root) || bridge !== runSauBridge) return
    // Only remove the newly generated, rejected login file, never the original binding.
    await unlink(path.join(root,String(tenantId),ref,'cookies','douyin_account.json'))
      .catch((error:NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error })
  }
  if (action === 'renew') {
    const login = await bridge({...request,action:'login'})
    if (login.state !== 'connected') {
      await discardScan()
      throw new SocialError('扫码未完成，原账号未变更。',409)
    }
  }
  const identity = await bridge({...request,action:'identity'}).catch(async error => {
    await discardScan()
    throw error
  })
  const pending = row.external_id.startsWith('pending:')
  const verified = identity.state === 'connected' && typeof identity.externalId === 'string' &&
    /^[A-Za-z0-9_.-]+$/.test(identity.externalId) && typeof identity.nickname === 'string' &&
    identity.nickname.trim().length > 0 && identity.nickname.length <= 100
  const matches = verified && (pending || identity.externalId === row.external_id)
  if (!matches && action === 'renew') {
    await discardScan()
    throw new SocialError(verified ? '扫码账号与原抖音号不一致，已保留原绑定。' : '无法核实抖音号，已保留原绑定。',409)
  }
  if (!verified && identity.state !== 'expired')
    throw new SocialError('暂时无法核实抖音号，原状态已保留。',503)
  const result = await pool.query(`UPDATE platform_social.accounts SET
      state=$5,credential_ref=$6,external_id=$7,nickname=COALESCE($8,nickname),updated_at=now()
    WHERE tenant_id=$1 AND id=$2 AND platform='douyin' AND credential_ref=$3
      AND external_id=$4 AND state<>'disabled'`,
    [tenantId,id,row.credential_ref,row.external_id,matches?'connected':'expired',ref,
      matches?identity.externalId:row.external_id,matches?identity.nickname:null])
  if (!result.rowCount) {
    await discardScan()
    throw new SocialError('绑定已变更，请刷新后核实。',409)
  }
  if (!matches) throw new SocialError(verified ? '登录身份已变更，请用原抖音号重新授权。':'登录已失效，请重新授权。',409)
  return {ok:true,id,identityPending:false}
}
