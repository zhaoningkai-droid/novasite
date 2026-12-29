import type { PoolClient } from 'pg'
import { CommercialError } from './validation'
import { isOfferId, makeOfferSnapshot, type PriceTier } from './offers'

export async function quoteOffer(conn: PoolClient, id: unknown, tier: unknown, tenant?: number, agreedPrice?: unknown, agreedRenewal?: unknown) {
  if (!isOfferId(id) || (tier !== 'activity' && tier !== 'regular')) throw new CommercialError('请选择有效套餐和价格档')
  const base = makeOfferSnapshot(id, tier as PriceTier)
  const price = agreedPrice === undefined ? base.priceFen : agreedPrice
  if (typeof price !== 'number' || !Number.isSafeInteger(price) || price > 2147483647 ||
      (base.startingPrice ? price < base.priceFen : price !== base.priceFen))
    throw new CommercialError('成交金额与套餐价格不一致')
  const renewal = agreedRenewal === undefined ? base.renewalFen : agreedRenewal
  if (typeof renewal !== 'number' || !Number.isSafeInteger(renewal) || renewal > 2147483647 ||
      (base.startingPrice ? renewal < base.renewalFen : renewal !== base.renewalFen))
    throw new CommercialError('续费金额与套餐规则不一致')
  const snapshot = {...base, priceFen:price, renewalFen:renewal}
  if (tier === 'activity' && id !== 'landing') {
    // The caller holds this transaction lock through order registration.
    await conn.query('SELECT pg_advisory_xact_lock(669100)')
    const count = await conn.query(ACTIVITY_COUNT, [tenant || null])
    if (count.rows[0].n >= 100) throw new CommercialError('首批整站活动名额已满，请选择常规价',409)
  }
  return snapshot
}

// Count registered activity orders and historical paid full-site customers once per company.
export const ACTIVITY_COUNT = `SELECT count(*)::int AS n FROM (
  SELECT tenant_id FROM platform_commercial.clients
    WHERE to_jsonb(offer_snapshot)->>'tier'='activity' AND to_jsonb(offer_snapshot)->>'offerId'<>'landing'
  UNION
  SELECT r.tenant_id FROM platform_commercial.receipts r
    JOIN platform_commercial.clients c ON c.tenant_id=r.tenant_id
    WHERE r.kind='build' AND c.offer_snapshot IS NULL AND c.plan<>'landing'
      AND NOT EXISTS (SELECT 1 FROM platform_commercial.receipts x WHERE x.reversal_of=r.id AND x.kind='reversal')
  ) slots WHERE ($1::int IS NULL OR tenant_id<>$1)`
