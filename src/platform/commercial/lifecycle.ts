import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import { businessDate, dayDifference, lifecycleState } from './rules'
import { CommercialError, dateValue, money, uuid } from './validation'

export async function lifecycleRun(pool: Pool, today = businessDate(), apply = false) {
  const rows = (await pool.query(`SELECT c.tenant_id,c.end_on::text,c.lifecycle_enabled,c.pause_reason,t.status
    FROM platform_commercial.clients c JOIN public.tenants t ON t.id=c.tenant_id
    WHERE c.lifecycle_enabled AND c.end_on IS NOT NULL`)).rows
  const report: {tenant:number; state:string; end:string}[] = []
  for (const row of rows) {
    const state = lifecycleState(row.end_on,today,true)
    report.push({tenant:row.tenant_id,state,end:row.end_on})
    if (!apply) continue
    const conn = await pool.connect()
    try {
      await conn.query('BEGIN')
      const locked = await conn.query(`SELECT c.end_on::text,c.lifecycle_enabled,c.pause_reason,t.status FROM platform_commercial.clients c
        JOIN public.tenants t ON t.id=c.tenant_id WHERE c.tenant_id=$1 FOR UPDATE OF c,t`,[row.tenant_id])
      const current = locked.rows[0]
      if (!current || !current.lifecycle_enabled || current.end_on!==row.end_on) { await conn.query('ROLLBACK'); continue }
      const remaining = dayDifference(current.end_on,today)
      const events = remaining>0 && remaining<=30 ? (remaining<=7?['remind30','remind7']:['remind30'])
        : remaining===0?['expired']:remaining < -7?['auto-paused']:[]
      for (const event of events) {
        if (event==='auto-paused') {
          if (current.status!=='published' || current.pause_reason) continue
          await conn.query("UPDATE platform_commercial.clients SET pause_reason='expiry',previous_status='published',revision=revision+1 WHERE tenant_id=$1",[row.tenant_id])
          await conn.query("UPDATE public.tenants SET status='suspended' WHERE id=$1 AND status='published'",[row.tenant_id])
        }
        await conn.query(`INSERT INTO platform_commercial.events(id,tenant_id,event_type,end_on) VALUES($1,$2,$3,$4)
          ON CONFLICT(tenant_id,event_type,end_on) DO NOTHING`,[randomUUID(),row.tenant_id,event,current.end_on])
      }
      await conn.query('COMMIT')
    } catch(e) { await conn.query('ROLLBACK'); throw e } finally { conn.release() }
  }
  return report
}
export async function serviceAction(pool: Pool, b: any, actor: number) {
  const tenant = Number(b.tenantId)
  if (!Number.isSafeInteger(tenant) || tenant<1) throw new CommercialError('公司编号无效')
  const conn = await pool.connect()
  try {
    await conn.query('BEGIN')
    const result = await conn.query(`SELECT c.*,c.end_on::text AS end_text,t.status FROM platform_commercial.clients c
      JOIN public.tenants t ON t.id=c.tenant_id WHERE c.tenant_id=$1 FOR UPDATE OF c,t`,[tenant])
    const row = result.rows[0]
    if (!row) throw new CommercialError('商业客户不存在',404)
    if (b.action==='pause') {
      if (row.status!=='published') throw new CommercialError('仅已发布网站可暂停',409)
      await conn.query("UPDATE platform_commercial.clients SET pause_reason='manual',previous_status='published',revision=revision+1 WHERE tenant_id=$1",[tenant])
      await conn.query("UPDATE public.tenants SET status='suspended' WHERE id=$1",[tenant])
    } else if (b.action==='resume') {
      if (row.status!=='suspended' || row.previous_status!=='published') throw new CommercialError('网站未暂停',409)
      await conn.query("UPDATE platform_commercial.clients SET pause_reason=NULL,previous_status=NULL,revision=revision+1 WHERE tenant_id=$1",[tenant])
      await conn.query("UPDATE public.tenants SET status='published' WHERE id=$1",[tenant])
    } else if (b.action==='renew') {
      const end = dateValue(b.endOn), paid = dateValue(b.paidAt), amount = money(b.amountFen)
      if (uuid(b.requestId)) {
        const prior = await conn.query('SELECT tenant_id,kind,amount_fen,paid_at::text AS paid FROM platform_commercial.receipts WHERE request_id=$1',[b.requestId])
        if (prior.rows[0]) {
          const r = prior.rows[0]
          if (r.tenant_id !== tenant || r.kind !== 'renewal' || r.amount_fen !== amount || r.paid !== paid || row.end_text !== end)
            throw new CommercialError('请求编号已用于其他续费',409)
          await conn.query('COMMIT')
          return {ok:true,replayed:true}
        }
      }
      if (row.offer_snapshot && amount !== Number(row.offer_snapshot.renewalFen))
        throw new CommercialError('续费金额与成交时约定不一致')
      if (!end || !paid || !amount || !uuid(b.requestId) || end < businessDate() || (row.end_text && end<=row.end_text)) throw new CommercialError('新到期日须不早于今天且晚于原到期日，收款日期和金额必须填写')
      await conn.query(`INSERT INTO platform_commercial.receipts(id,tenant_id,kind,amount_fen,paid_at,actor_id,request_id)
        VALUES($1,$2,'renewal',$3,$4,$5,$6)`,[randomUUID(),tenant,amount,paid,actor,b.requestId])
      await conn.query('UPDATE platform_commercial.clients SET end_on=$2,revision=revision+1 WHERE tenant_id=$1',[tenant,end])
      if (row.pause_reason==='expiry' && row.status==='suspended' && row.previous_status==='published') {
        await conn.query("UPDATE public.tenants SET status='published' WHERE id=$1",[tenant])
        await conn.query('UPDATE platform_commercial.clients SET pause_reason=NULL,previous_status=NULL WHERE tenant_id=$1',[tenant])
      }
    } else throw new CommercialError('未知操作')
    await conn.query('COMMIT')
    return {ok:true}
  } catch(e) { await conn.query('ROLLBACK'); throw e } finally { conn.release() }
}
