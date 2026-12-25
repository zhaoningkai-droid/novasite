import {randomUUID} from 'node:crypto'
import {unlink} from 'node:fs/promises'
import path from 'node:path'
import type {PostgresAdapter} from '@payloadcms/db-postgres'
import {SocialError} from './plans'
import {runSauBridge} from './sau-bridge'

type Platform = 'douyin'|'wechat'|'kuaishou'|'xiaohongshu'

/** Scan into a fresh session without holding a database transaction open. */
export async function connectSauAccount(pool:PostgresAdapter['pool'],tenant:number,platform:Platform,
  nickname:string,bridge:typeof runSauBridge=runSauBridge) {
  const current=await pool.query('SELECT id,external_id,credential_ref FROM platform_social.accounts '+
    "WHERE tenant_id=$1 AND platform=$2 AND state<>'disabled'",[tenant,platform])
  const previous=current.rows[0]
  if (previous && !String(previous.external_id).startsWith('pending:'))
    throw new SocialError('此平台已有已核实账号，请先解绑。',409)
  const ref=randomUUID()
  const id=String(previous?.id || ref)
  let saved=false
  let commitStarted=false
  try {
    const request={tenantId:tenant,accountId:ref,platform}
    if ((await bridge({...request,action:'login'})).state !== 'connected')
      throw new SocialError('授权未完成，请在本地浏览器中重新登录。',409)
    const identity=await bridge({...request,action:'identity'})
    const verified=identity.state==='connected' && typeof identity.externalId==='string' &&
      /^[A-Za-z0-9_.-]{1,100}$/.test(identity.externalId) && typeof identity.nickname==='string' &&
      identity.nickname.trim().length>0 && identity.nickname.length<=100
    const client=await pool.connect()
    try {
      await client.query('BEGIN')
      const lock=await client.query('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS acquired',[tenant+':sau:'+platform])
      if (!lock.rows[0]?.acquired) throw new SocialError('此平台绑定正在变更，请刷新后重试。',409)
      const active=await client.query('SELECT id,external_id,credential_ref FROM platform_social.accounts '+
        "WHERE tenant_id=$1 AND platform=$2 AND state<>'disabled' FOR UPDATE",[tenant,platform])
      const row=active.rows[0]
      if (previous ? !row || row.id!==previous.id || row.external_id!==previous.external_id ||
        row.credential_ref!==previous.credential_ref : !!row)
        throw new SocialError('账号绑定已变更，请刷新后重试。',409)
      const externalId=verified ? String(identity.externalId) : 'pending:'+id
      const display=verified ? String(identity.nickname) : nickname
      const state=verified ? 'connected' : 'expired'
      if (row) {
        await client.query('UPDATE platform_social.accounts SET external_id=$3,nickname=$4,'+
          'credential_ref=$5,state=$6,updated_at=now() WHERE tenant_id=$1 AND id=$2',
          [tenant,id,externalId,display,ref,state])
      } else {
        await client.query('INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) '+
          'VALUES($1,$2,$3,$4,$5,$6,$7)',[id,tenant,platform,externalId,display,ref,state])
      }
      // A lost commit response may still mean the binding was persisted.
      commitStarted=true
      await client.query('COMMIT')
      saved=true
    } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
    return {id,identityPending:!verified}
  } finally {
    const root=process.env.SOCIAL_SAU_STATE_ROOT
    if (!saved && !commitStarted && bridge===runSauBridge && root && path.isAbsolute(root)) {
      const file=platform==='wechat' ? 'tencent_account.json' : platform+'_account.json'
      await unlink(path.join(root,String(tenant),ref,'cookies',file)).catch(()=>{})
    }
  }
}
