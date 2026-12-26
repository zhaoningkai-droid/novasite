import { demoLocales } from '@/platform/commercial/demo-capabilities'
import { submitGoogle, activeProperty } from '@/platform/commercial/search-console'
import { provisionClient } from '@/platform/commercial/provision'
import { serviceAction, lifecycleRun } from '@/platform/commercial/lifecycle'
import { issueInvite, setCustomerCredentials } from '@/platform/commercial/invites'
import { domainAction } from '@/platform/commercial/domain-service'
import { randomUUID } from 'node:crypto'
import { commercialAdmin, commercialResponse, CommercialError, requiredText, optionalText, dateValue, money, uuid } from '@/platform/commercial/server'
import { isCommercialPlan, isReceiptKind, normalizeClientModules, validCode } from '@/platform/commercial/rules'
import { getLegacyTemplate } from '@/platform/legacy-template-catalog'
import { getNewTemplate } from '@/platform/new-templates/registry'
import { requireSameOrigin } from '@/platform/commercial/validation'
import { releaseReadiness, recipientFieldsReady } from '@/platform/commercial/release-readiness'
import { listTenantEntitlements, upsertTenantEntitlement } from '@/platform/commercial/entitlements'
import { isSiteLocale } from '@/platform/site-locales'

export const dynamic = 'force-dynamic'
export async function GET() {
  try {
    const { pool, payload } = await commercialAdmin()
    const [settings, catalog, clients, summary, receipts, domains, submissions, connections, ledger, tenantsRes, usersRes, entitlements] = await Promise.all([
      pool.query('SELECT * FROM platform_commercial.settings WHERE id=1'),
      pool.query('SELECT * FROM platform_commercial.catalog ORDER BY featured DESC,sort_order,code'),
      pool.query(`SELECT c.*,c.start_on::text,c.end_on::text,c.delivered_on::text,t.name,t.slug,t.status,t.primary_domain,
        t.default_locale,t.seo_indexing_enabled,cat.code,cat.display_name,
        c.end_on-(now() AT TIME ZONE 'Asia/Shanghai')::date AS remaining,
        (SELECT u.email FROM platform_commercial.invites i JOIN public.users u ON u.id=i.user_id WHERE i.tenant_id=c.tenant_id ORDER BY i.expires_at DESC LIMIT 1) AS email
        FROM platform_commercial.clients c JOIN public.tenants t ON t.id=c.tenant_id
        LEFT JOIN platform_commercial.catalog cat ON cat.template_id=t.selected_template_id ORDER BY c.created_at DESC`),
      pool.query(`SELECT count(*)::int AS clients, count(*) FILTER(WHERE lifecycle_enabled AND end_on BETWEEN (now() AT TIME ZONE 'Asia/Shanghai')::date AND (now() AT TIME ZONE 'Asia/Shanghai')::date+30)::int AS expiring FROM platform_commercial.clients`),
      pool.query(`SELECT coalesce(sum(CASE WHEN kind='reversal' THEN -amount_fen ELSE amount_fen END),0)::text AS total,
        coalesce(sum(CASE WHEN paid_at >= date_trunc('month',now() AT TIME ZONE 'Asia/Shanghai')::date AND paid_at < (date_trunc('month',now() AT TIME ZONE 'Asia/Shanghai')+interval '1 month')::date THEN CASE WHEN kind='reversal' THEN -amount_fen ELSE amount_fen END ELSE 0 END),0)::text AS month FROM platform_commercial.receipts`),
      pool.query(`SELECT hostname,tenant_id,kind,state,verified_at,last_error,CASE WHEN state='pending' THEN verification_token END AS txt FROM platform_commercial.domains ORDER BY hostname`),
      pool.query('SELECT tenant_id,sitemap_url,status,submitted_at,error_summary FROM platform_commercial.submissions ORDER BY submitted_at DESC LIMIT 100'),
      pool.query('SELECT tenant_id,property_url,verified_at FROM platform_commercial.search_connections'),
      pool.query('SELECT id,tenant_id,kind,paid_at::text,amount_fen,reversal_of FROM platform_commercial.receipts ORDER BY paid_at DESC,created_at DESC'),
      payload.find({ collection: 'tenants', limit: 200, depth: 0, overrideAccess: true, sort: '-updatedAt' }),
      payload.find({ collection: 'users', where: { roles: { contains: 'customer' } }, limit: 200, depth: 0, overrideAccess: true }),
      listTenantEntitlements(pool),
    ])
    const companies = tenantsRes.docs.map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      status: t.status || 'building',
      primaryDomain: t.primaryDomain || '',
      defaultLocale: t.defaultLocale || 'zh',
      enabledLocales: Array.isArray(t.enabledLocales) && t.enabledLocales.length ? t.enabledLocales : ['zh'],
      selectedTemplate: typeof t.selectedTemplate === 'number' ? t.selectedTemplate : null,
    }))
    const companyAccounts: Record<number, Array<{ id: number; name: string; email: string }>> = {}
    for (const u of usersRes.docs) {
      const tenantIds = (u.tenants || []).map((row) => (typeof row.tenant === 'number' ? row.tenant : row.tenant?.id)).filter((id): id is number => typeof id === 'number')
      for (const tid of tenantIds) {
        if (!companyAccounts[tid]) companyAccounts[tid] = []
        companyAccounts[tid].push({ id: u.id, name: u.name || u.email, email: u.email })
      }
    }
    const usage: Record<number, { translationCalls: number; translationChars: number; geoArticles: number }> = {}
    try {
      const [tuRes, geoRes] = await Promise.all([
        pool.query(`SELECT to_regclass('platform_jobs.translation_usage') AS t`),
        pool.query(`SELECT to_regclass('platform_geo.articles') AS t`),
      ])
      if (tuRes.rows[0]?.t) {
        const rows = await pool.query(`SELECT tenant_id, count(*)::int AS calls, coalesce(sum(characters),0)::int AS chars FROM platform_jobs.translation_usage GROUP BY tenant_id`)
        for (const r of rows.rows) {
          usage[r.tenant_id] = { translationCalls: r.calls || 0, translationChars: r.chars || 0, geoArticles: 0 }
        }
      }
      if (geoRes.rows[0]?.t) {
        const rows = await pool.query(`SELECT tenant_id, count(*)::int AS cnt FROM platform_geo.articles GROUP BY tenant_id`)
        for (const r of rows.rows) {
          usage[r.tenant_id] = { ...(usage[r.tenant_id] || { translationCalls: 0, translationChars: 0, geoArticles: 0 }), geoArticles: r.cnt || 0 }
        }
      }
    } catch { /* Non-blocking if usage tables have different schema */ }
    return Response.json({ recipientReady:await recipientFieldsReady(pool), readiness:releaseReadiness(), companies, companyAccounts, entitlements, ledger:ledger.rows, settings: settings.rows[0], catalog: catalog.rows, clients: clients.rows, domains:domains.rows, submissions:submissions.rows, connections:connections.rows, usage, summary: { ...summary.rows[0], ...receipts.rows[0] } }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) { return commercialResponse(e) }
}
export async function POST(request: Request) {
  try {
    requireSameOrigin(request)
    const { pool, payload, user } = await commercialAdmin()
    const b = await request.json()
    if(b.action==='notification-recipient') {
      const tenant=Number(b.tenantId),email=requiredText(b.email,254).toLowerCase()
      if(!Number.isSafeInteger(tenant) || tenant<1 || b.confirmed!==true || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email))
        throw new CommercialError('请核对收件邮箱并勾选确认')
      if(!await recipientFieldsReady(pool)) throw new CommercialError('请先审核并执行询盘收件隔离迁移；网站公开邮箱不会被修改',503)
      const result=await pool.query('UPDATE platform_commercial.clients SET notification_email=$2,notification_confirmed_at=now(),revision=revision+1 WHERE tenant_id=$1 AND revision=$3 RETURNING tenant_id',
        [tenant,email,Number.isSafeInteger(b.revision)?b.revision:0])
      if(!result.rowCount) throw new CommercialError('客户档案已变化或不存在，请重新读取后操作',409)
      return Response.json({ok:true})
    }
    if (b.action === 'google-submit') return Response.json(await submitGoogle(pool,Number(b.tenantId),b.retryUnknown===true))
    if (b.action === 'indexing') {
      const tenant=Number(b.tenantId)
      if (b.enabled===true) await activeProperty(pool,tenant)
      const r=await pool.query(`UPDATE public.tenants SET seo_indexing_enabled=$2 WHERE id=$1 AND EXISTS
        (SELECT 1 FROM platform_commercial.clients WHERE tenant_id=$1) RETURNING id`,[tenant,b.enabled===true])
      if (!r.rowCount) throw new CommercialError('客户不存在',404)
      return Response.json({enabled:b.enabled===true})
    }
    if (b.action === 'provision') return Response.json(await provisionClient(b))
    if (['pause','resume','renew'].includes(b.action)) return Response.json(await serviceAction(pool,b,user.id))
    if (b.action === 'lifecycle-preview') return Response.json({ rows:await lifecycleRun(pool) })
    if (b.action === 'invite') return Response.json(await issueInvite(Number(b.tenantId), b.email))
    if (b.action === 'set-credentials') return Response.json(await setCustomerCredentials(Number(b.tenantId), b.account, b.password))
    if (b.action === 'update-modules') {
      const tenant = Number(b.tenantId)
      if (!Number.isSafeInteger(tenant) || tenant < 1) throw new CommercialError('公司无效')
      const modules = normalizeClientModules(b.modules)
      const r = await pool.query(
        `UPDATE platform_commercial.clients SET modules=$2::jsonb, revision=revision+1 WHERE tenant_id=$1 RETURNING tenant_id, modules`,
        [tenant, JSON.stringify(modules)],
      )
      if (!r.rowCount) throw new CommercialError('客户档案不存在', 404)
      return Response.json(r.rows[0])
    }
    if (typeof b.action === 'string' && b.action.startsWith('domain-')) return Response.json(await domainAction(b))
    if (b.action === 'catalog') {
      const template = await payload.findByID({ collection: 'templates', id: Number(b.templateId), depth: 0 })
      if (template.status !== 'published' || (!getLegacyTemplate(template.key) && !getNewTemplate(template.key))) throw new CommercialError('模板尚未接入或未发布')
      if (!validCode(b.code)) throw new CommercialError('编号应为三位数字')
      if (b.visible && !demoLocales(template.key).includes(b.locale)) throw new CommercialError('此模板没有对应语言的独立演示，请先修复')
      if (b.visible && !uuid(b.coverId)) throw new CommercialError('上架前需要审核封面')
      if (b.visible) {
        const asset = await pool.query('SELECT 1 FROM platform_commercial.assets WHERE id=$1 AND approved=true',[b.coverId])
        if (!asset.rowCount) throw new CommercialError('封面尚未审核')
      }
      const result = await pool.query(`INSERT INTO platform_commercial.catalog(id,template_id,template_key,code,display_name,category,summary,cover_id,locale,featured,sort_order,visible,reviewed_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,CASE WHEN $12 THEN now() END)
        ON CONFLICT(template_id) DO UPDATE SET display_name=excluded.display_name,category=excluded.category,summary=excluded.summary,
        cover_id=excluded.cover_id,locale=excluded.locale,featured=excluded.featured,sort_order=excluded.sort_order,visible=excluded.visible,
        reviewed_at=excluded.reviewed_at,revision=platform_commercial.catalog.revision+1 WHERE platform_commercial.catalog.code=excluded.code RETURNING *`,
        [randomUUID(),template.id,template.key,b.code,requiredText(b.name),requiredText(b.category),optionalText(b.summary,1000),uuid(b.coverId)?b.coverId:null,
        demoLocales(template.key).includes(b.locale)?b.locale:'zh',b.featured===true,Number.isSafeInteger(b.sortOrder)?b.sortOrder:0,b.visible===true])
      if (!result.rowCount) throw new CommercialError('该模板已有固定编号，请使用目录中的编辑入口',409)
      return Response.json(result.rows[0])
    }
    if (b.action === 'settings') {
      if (b.logoId && (!uuid(b.logoId) || !(await pool.query('SELECT 1 FROM platform_commercial.assets WHERE id=$1 AND approved',[b.logoId])).rowCount)) throw new CommercialError('标识图片无效')
      if (b.contactQrAssetId && (!uuid(b.contactQrAssetId) || !(await pool.query('SELECT 1 FROM platform_commercial.assets WHERE id=$1 AND approved',[b.contactQrAssetId])).rowCount)) throw new CommercialError('微信二维码图片无效')
      const taobaoUrl = optionalText(b.taobaoUrl, 500)
      if (taobaoUrl && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(taobaoUrl)) throw new CommercialError('淘宝/店铺链接必须为有效的 http(s) 地址')
      const plansConfig = b.plansConfig && typeof b.plansConfig === 'object' ? JSON.stringify(b.plansConfig) : null
      const v15Col = await pool.query(`SELECT 1 FROM information_schema.columns WHERE table_schema='platform_commercial' AND table_name='settings' AND column_name='plans_config'`)
      const result = v15Col.rowCount
        ? await pool.query(`UPDATE platform_commercial.settings SET brand_name=$1,contact_text=$2,show_prices=$3,basic_price_fen=$4,pro_price_fen=$5,pro_description=$6,logo_id=$7,plans_config=COALESCE($8::jsonb,plans_config),contact_qr_asset_id=$9,taobao_url=$10,revision=revision+1 WHERE id=1 RETURNING *`,
          [requiredText(b.brandName),optionalText(b.contactText),b.showPrices===true,money(b.basicPrice),money(b.proPrice),requiredText(b.proDescription,1000),b.logoId || null,plansConfig,b.contactQrAssetId || null,taobaoUrl])
        : await pool.query(`UPDATE platform_commercial.settings SET brand_name=$1,contact_text=$2,show_prices=$3,basic_price_fen=$4,pro_price_fen=$5,pro_description=$6,logo_id=$7,revision=revision+1 WHERE id=1 RETURNING *`,
          [requiredText(b.brandName),optionalText(b.contactText),b.showPrices===true,money(b.basicPrice),money(b.proPrice),requiredText(b.proDescription,1000),b.logoId || null])
      return Response.json(result.rows[0])
    }
    if (b.action === 'save-entitlements') {
      const tenantId = Number(b.tenantId)
      if (!Number.isSafeInteger(tenantId) || tenantId < 1) throw new CommercialError('公司参数无效')
      const adminSourceLocale =
        typeof b.adminSourceLocale === 'string' && isSiteLocale(b.adminSourceLocale)
          ? b.adminSourceLocale
          : null
      const entitlement = await upsertTenantEntitlement(pool, tenantId, {
        enableGeo: b.enableGeo === true,
        enableVideo: b.enableVideo === true,
        enableSocial: b.enableSocial === true,
        maxLocales: typeof b.maxLocales === 'number' ? b.maxLocales : undefined,
        adminSourceLocale,
      })
      if (Array.isArray(b.enabledLocales)) {
        const nextLocales = [...new Set<string>(b.enabledLocales.filter((v: unknown): v is string => typeof v === 'string' && isSiteLocale(v)))]
        if (!nextLocales.length) throw new CommercialError('至少保留一种启用语言')
        const nextDefault = typeof b.defaultLocale === 'string' && nextLocales.includes(b.defaultLocale)
          ? b.defaultLocale
          : nextLocales[0]
        await payload.update({
          collection: 'tenants',
          id: tenantId,
          data: {
            enabledLocales: nextLocales as never,
            defaultLocale: nextDefault as never,
          },
          overrideAccess: true,
        })
      }
      return Response.json({ ok: true, entitlement })
    }
    if (b.action === 'set-client-account') {
      const tenantId = Number(b.tenantId)
      if (!Number.isSafeInteger(tenantId) || tenantId < 1) throw new CommercialError('公司参数无效')
      const accountName = requiredText(b.accountName, 60)
      if (accountName.length < 2) throw new CommercialError('账号名至少 2 个字符')
      const password = typeof b.password === 'string' ? b.password : ''
      if (password.length < 6) throw new CommercialError('密码至少需要 6 位')
      const rawEmail = optionalText(b.email, 254).toLowerCase()
      const email = rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
        ? rawEmail
        : `${accountName.toLowerCase().replace(/[^a-z0-9._-]/g, '') || `client${tenantId}`}@o669.com`
      const existing = await payload.find({
        collection: 'users',
        where: { or: [{ name: { equals: accountName } }, { email: { equals: email } }] },
        limit: 5,
        depth: 0,
        overrideAccess: true,
      })
      const hit = existing.docs[0]
      if (hit) {
        if ((hit.roles || []).some((r) => r !== 'customer')) {
          throw new CommercialError('该账号名或邮箱属于平台管理员，请换一个', 409)
        }
        const updated = await payload.update({
          collection: 'users',
          id: hit.id,
          data: {
            name: accountName,
            email,
            password,
            roles: ['customer'],
            tenants: [{ tenant: tenantId }],
          },
          overrideAccess: true,
        })
        return Response.json({ ok: true, account: { id: updated.id, name: updated.name, email: updated.email } })
      }
      const created = await payload.create({
        collection: 'users',
        data: {
          name: accountName,
          email,
          password,
          roles: ['customer'],
          tenants: [{ tenant: tenantId }],
        },
        overrideAccess: true,
      })
      return Response.json({ ok: true, account: { id: created.id, name: created.name, email: created.email } })
    }
    if (b.action === 'client') {
      const tenant = Number(b.tenantId)
      if (!Number.isSafeInteger(tenant) || tenant < 1 || !isCommercialPlan(b.plan)) throw new CommercialError('公司或套餐无效')
      const start = dateValue(b.startOn), end = dateValue(b.endOn), delivered = dateValue(b.deliveredOn)
      if (start && end && end < start) throw new CommercialError('到期日早于开通日')
      const stage = ['preparing','building','review','delivered'].includes(b.stage)?b.stage:'preparing'
      const result = await pool.query(`INSERT INTO platform_commercial.clients(tenant_id,contact_name,contact_method,source,plan,deal_fen,project_stage,internal_note,start_on,end_on,delivered_on,lifecycle_enabled)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        ON CONFLICT(tenant_id) DO UPDATE SET contact_name=excluded.contact_name,contact_method=excluded.contact_method,source=excluded.source,
        plan=excluded.plan,deal_fen=excluded.deal_fen,project_stage=excluded.project_stage,internal_note=excluded.internal_note,
        start_on=excluded.start_on,end_on=excluded.end_on,delivered_on=excluded.delivered_on,lifecycle_enabled=excluded.lifecycle_enabled,
        revision=platform_commercial.clients.revision+1 WHERE platform_commercial.clients.revision=$13 RETURNING *`,
        [tenant,optionalText(b.contactName),optionalText(b.contactMethod),optionalText(b.source),b.plan,money(b.dealFen),stage,optionalText(b.note,4000),start,end,delivered,Boolean(b.lifecycleEnabled && end),Number.isSafeInteger(b.revision)?b.revision:0])
      if (!result.rowCount) throw new CommercialError('客户档案已变化，请刷新后重新编辑，未覆盖现有资料',409)
      return Response.json(result.rows[0])
    }
    if (b.action === 'receipt') {
      if (!uuid(b.requestId) || !isReceiptKind(b.kind) || !dateValue(b.paidAt) || money(b.amountFen)<1) throw new CommercialError('收款信息无效')
      if (b.kind !== 'reversal') b.reversalOf = null
      if (b.kind === 'reversal' && !uuid(b.reversalOf)) throw new CommercialError('冲正需关联原单')
      const result = await pool.query(`INSERT INTO platform_commercial.receipts(id,tenant_id,kind,amount_fen,paid_at,actor_id,request_id,reversal_of)
        SELECT $1,$2,$3,$4,$5,$6,$7,$8 WHERE $3<>'reversal' OR EXISTS
        (SELECT 1 FROM platform_commercial.receipts WHERE id=$8 AND tenant_id=$2 AND kind<>'reversal' AND amount_fen=$4)
        ON CONFLICT(request_id) DO NOTHING RETURNING *`,[randomUUID(),Number(b.tenantId),b.kind,b.amountFen,b.paidAt,user.id,b.requestId,b.reversalOf||null])
      if (!result.rowCount) {
        const prior = (await pool.query('SELECT *,paid_at::text AS paid_date FROM platform_commercial.receipts WHERE request_id=$1',[b.requestId])).rows[0]
        if (prior && prior.tenant_id === Number(b.tenantId) && prior.kind === b.kind &&
            prior.amount_fen === b.amountFen && prior.paid_date === b.paidAt &&
            (prior.reversal_of || null) === (b.reversalOf || null)) return Response.json({ ...prior, replayed: true })
        throw new CommercialError('重复请求或原单不匹配',409)
      }
      return Response.json(result.rows[0])
    }
    throw new CommercialError('未知操作')
  } catch (e) { return commercialResponse(e) }
}
