// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { OFFERS, offerIds, makeOfferSnapshot } from '@/platform/commercial/offers'
import { commercialSQL } from '@/platform/commercial/schema'

const state = vi.hoisted(() => ({ pool: null as any, locales: [] as string[] }))
vi.mock('@/platform/commercial/server', async () => {
  const validation = await import('@/platform/commercial/validation')
  return { ...validation, commercialAdmin: async () => ({
    pool: state.pool,
    payload: {
      findByID: async () => ({ status:'published' }),
      find: async ({collection}: {collection:string}) => collection === 'site-navigation'
        ? {docs:state.locales.map(localeCode => ({localeCode}))} : {docs:[]},
    },
  }) }
})
vi.mock('@/app/(workspace)/api/workspace/companies/route', () => ({
  POST: async (request: Request) => {
    const data = await request.json()
    state.locales = data.enabledLocales
    const row = await state.pool.query('INSERT INTO public.tenants(id,status) VALUES(nextval(\'tenant_ids\'),\'building\') RETURNING id')
    return Response.json({company:row.rows[0]})
  },
}))
vi.mock('@/platform/commercial/invites', () => ({
  issueInvite: async () => ({path:'/activate/test'}),
  setCustomerCredentials: async () => ({account:'test'}),
}))
import { provisionClient } from '@/platform/commercial/provision'
import { quoteOffer } from '@/platform/commercial/offer-store'
import { serviceAction } from '@/platform/commercial/lifecycle'

describe('商业套餐目录', () => {
  it('固定价格与首次交付权益', () => {
    expect(offerIds.map(id => [OFFERS[id].activity,OFFERS[id].regular,OFFERS[id].renewal])).toEqual([
      [19900,19900,9900],[49900,59900,19900],[89900,99900,29900],
      [149900,169900,39900],[269900,299900,59900],[459900,499900,79900],
    ])
    expect(makeOfferSnapshot('pro','activity')).toMatchObject({
      priceFen:149900, renewalFen:39900, modules:['website'],
      delivery:{languages:5,products:60,banners:3,white:10,scenes:3,logos:1,revisions:3,annualEdits:4,geo:20},
    })
    expect(makeOfferSnapshot('landing','activity').modules).toEqual([])
  })
})

const url = process.env.TEST_COMMERCIAL_DATABASE_URL
describe.skipIf(!url)('隔离数据库商业开通流程', () => {
  let pool: Pool
  beforeAll(async () => {
    const parsed = new URL(url!)
    if (!['localhost','127.0.0.1'].includes(parsed.hostname) || parsed.port !== '63150' || parsed.pathname !== '/commercial_test')
      throw new Error('仅允许指定本地隔离数据库')
    pool = new Pool({connectionString:url})
    state.pool = pool
    const existing = await pool.query("SELECT to_regclass('public.tenants') t,to_regnamespace('platform_commercial') c")
    if (existing.rows[0].t || existing.rows[0].c) throw new Error('拒绝使用非空测试库')
    await pool.query(`CREATE SEQUENCE tenant_ids;
      CREATE TABLE public.tenants(id integer PRIMARY KEY,status text);
      CREATE TABLE public.users(id integer PRIMARY KEY);
      CREATE TABLE public.templates(id integer PRIMARY KEY);
      INSERT INTO public.templates VALUES(1); INSERT INTO public.users VALUES(1);`)
    await pool.query(commercialSQL)
    await pool.query(`ALTER TABLE platform_commercial.clients ADD COLUMN offer_snapshot jsonb;
      ALTER TABLE platform_commercial.clients DROP CONSTRAINT clients_plan_check;
      ALTER TABLE platform_commercial.clients ADD CONSTRAINT clients_plan_check CHECK(plan IN ('basic','standard','export','growth','custom','pro','landing'));`)
    const asset = randomUUID()
    await pool.query("INSERT INTO platform_commercial.assets(id,mime,bytes,approved) VALUES($1,'image/png','\\x01',true)",[asset])
    await pool.query(`INSERT INTO platform_commercial.catalog(id,template_id,template_key,code,display_name,category,summary,cover_id,visible,reviewed_at)
      VALUES($1,1,'test','001','Test','工业','测试',$2,true,now())`,[randomUUID(),asset])
  })
  afterAll(async () => { await pool?.end() })
  it('专业活动价开通、重试、续费与权限隔离', async () => {
    const input = {requestId:randomUUID(),name:'测试专业客户',slug:'test-pro',email:'test@example.com',
      templateId:1,locales:['zh','en','es','fr','de'],plan:'pro',tier:'activity',dealFen:149900,
      modules:['website','geo','knowledge']}
    const result = await provisionClient(input)
    const replay = await provisionClient(input)
    expect(replay).toMatchObject({tenantId:result.tenantId,replayed:true})
    const c = (await pool.query('SELECT * FROM platform_commercial.clients WHERE tenant_id=$1',[result.tenantId])).rows[0]
    expect(c).toMatchObject({plan:'pro',deal_fen:149900,modules:['website'],offer_snapshot:{renewalFen:39900,delivery:{geo:20,products:60}}})
    const e = (await pool.query('SELECT * FROM platform_commercial.tenant_entitlements WHERE tenant_id=$1',[result.tenantId])).rows[0]
    expect(e).toMatchObject({enable_geo:false,enable_video:false,enable_social:false,max_locales:5})
    const renewal = {action:'renew',tenantId:result.tenantId,endOn:'2099-12-31',paidAt:'2026-12-28',amountFen:39900,requestId:randomUUID()}
    await expect(serviceAction(pool,{...renewal,amountFen:29900},1)).rejects.toThrow()
    await serviceAction(pool,renewal,1)
    expect(await serviceAction(pool,renewal,1)).toMatchObject({replayed:true})
    await expect(provisionClient({...input,requestId:randomUUID(),slug:'bad-price',dealFen:39900})).rejects.toThrow()
  })
  it('其他套餐报价和活动名额校验', async () => {
    const conn=await pool.connect()
    try {
      for (const id of offerIds) for (const tier of ['activity','regular'] as const) {
        await conn.query('BEGIN')
        expect(await quoteOffer(conn,id,tier,undefined,OFFERS[id][tier])).toEqual(makeOfferSnapshot(id,tier))
        await conn.query('COMMIT')
      }
      await conn.query('BEGIN')
      expect(await quoteOffer(conn,'custom','regular',undefined,599900,99900)).toMatchObject({priceFen:599900,renewalFen:99900})
      await expect(quoteOffer(conn,'custom','regular',undefined,459800)).rejects.toThrow()
      await conn.query('ROLLBACK')
      await pool.query(`INSERT INTO public.tenants(id,status) SELECT n,'building' FROM generate_series(100,198) n`)
      await pool.query(`INSERT INTO platform_commercial.clients(tenant_id,plan,offer_snapshot)
        SELECT n,'basic','{"tier":"activity","offerId":"basic"}'::jsonb FROM generate_series(100,198) n`)
      await conn.query('BEGIN')
      await expect(quoteOffer(conn,'pro','activity')).rejects.toThrow('名额已满')
      await conn.query('ROLLBACK')
      await conn.query('BEGIN')
      expect((await quoteOffer(conn,'landing','activity')).priceFen).toBe(19900)
      expect((await quoteOffer(conn,'pro','regular')).priceFen).toBe(169900)
      await conn.query('COMMIT')
    } finally { await conn.query('ROLLBACK'); conn.release() }
  })
})
