import { createHash } from 'node:crypto'
import { commercialAdmin, CommercialError, requiredText, optionalText, money, uuid, dateValue } from './server'
import { normalizeClientModules } from './rules'
import { quoteOffer } from './offer-store'
import { upsertTenantEntitlement } from './entitlements'
import { isOfferId } from './offers'
import { isSiteLocale } from '@/platform/site-locales'
import { issueInvite, setCustomerCredentials } from './invites'
import { POST as createCompany } from '@/app/(workspace)/api/workspace/companies/route'

export async function provisionClient(b: any) {
  const { pool, payload } = await commercialAdmin()
  const plan: unknown = b.plan
  if (!uuid(b.requestId) || !isOfferId(plan)) throw new CommercialError('请求信息无效')
  const name=requiredText(b.name), slug=requiredText(b.slug,56)
  const existingTenantId = b.existingTenantId === undefined || b.existingTenantId === null || b.existingTenantId === ''
    ? undefined : Number(b.existingTenantId)
  if (existingTenantId !== undefined && (!Number.isSafeInteger(existingTenantId) || existingTenantId < 1))
    throw new CommercialError('已有预览企业编号无效')
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new CommercialError('站点标识无效')
  const root=process.env.PLATFORM_ROOT_DOMAIN?.toLowerCase()
  const admin=process.env.PLATFORM_ADMIN_HOST?.toLowerCase()
  const reserved=['www','admin','demo','api','assets','cdn','mail','preview','localhost','app']
  if (root && admin?.endsWith('.'+root)) reserved.push(admin.slice(0,-root.length-1))
  if (reserved.includes(slug)) throw new CommercialError('此站点标识由平台保留，请换一个')
  const customerAccount = optionalText(b.customerAccount, 120)
  const customerPassword = optionalText(b.customerPassword, 120)
  if (customerPassword && customerPassword.length < 6) throw new CommercialError('密码长度不能少于6位')
  const rawEmail = optionalText(b.email, 254).toLowerCase()
  if (!rawEmail && !(customerAccount && customerPassword)) {
    throw new CommercialError('请填写客户账号和密码（或客户邮箱）')
  }
  const email = rawEmail || `${(customerAccount || slug).toLowerCase().replace(/[^a-z0-9._-]/g, '') || slug}@client.novasite`
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new CommercialError('邮箱无效')
  const tier: unknown = b.tier
  if (tier !== 'activity' && tier !== 'regular') throw new CommercialError('请选择价格档')
  const { OFFERS } = await import('./offers')
  const price = money(b.dealFen)
  if (plan === 'export' || plan === 'custom' ? price < OFFERS[plan][tier] : price !== OFFERS[plan][tier])
    throw new CommercialError('成交金额与所选套餐不一致')
  if (plan === 'landing' && (customerAccount || customerPassword)) throw new CommercialError('单页不含客户独立后台账号')
  const modules = plan === 'landing' ? [] : normalizeClientModules(['website'])
  const templateId=Number(b.templateId)
  if (b.locales !== undefined && (!Array.isArray(b.locales) || b.locales.some((v:unknown)=>typeof v!=='string' || !isSiteLocale(v))))
    throw new CommercialError('请选择支持的网站语言')
  const locales=Array.isArray(b.locales)?[...new Set<string>(b.locales)]:['zh']
  if (locales.length > OFFERS[plan].languages) throw new CommercialError('所选语言超过套餐约定数量')
  if (!Number.isSafeInteger(templateId) || templateId<1 || !locales.length) throw new CommercialError('模板或语言无效')
  const template=await payload.findByID({collection:'templates',id:templateId,depth:0})
  if (template.status!=='published') throw new CommercialError('模板未发布')
  const start=dateValue(b.startOn), end=dateValue(b.endOn)
  if (start && end && end<start) throw new CommercialError('期限无效')
  // Validate everything before creating any company, navigation or account.
  const contactName=optionalText(b.contactName),contactMethod=optionalText(b.contactMethod),source=optionalText(b.source)
  const input={name,slug,email,templateId,locales,existingTenantId,plan:b.plan,tier:b.tier,deal:money(b.dealFen),renewal:b.renewalFen,start,end}
  const legacyDigest=createHash('sha256').update(JSON.stringify(input)).digest('hex')
  const digest=createHash('sha256').update(JSON.stringify({...input,contactName,contactMethod,source})).digest('hex')
  const conn=await pool.connect()
  try {
    // Session lock serializes retries while each completed stage remains durable.
    await conn.query('SELECT pg_advisory_lock(hashtext($1))',[b.requestId])
    const prior=await conn.query('SELECT * FROM platform_commercial.provision WHERE request_id=$1',[b.requestId])
    if (prior.rows[0] && prior.rows[0].digest!==digest && prior.rows[0].digest!==legacyDigest) throw new CommercialError('请求编号已用于其他内容',409)
    let tenant=prior.rows[0]?.tenant_id as number | undefined
    if (tenant && prior.rows[0].stage === 'complete') return {tenantId:tenant,replayed:true}
    if (!tenant) {
      // Reject invalid quotes before creating a tenant. The final insert rechecks capacity.
      await conn.query('BEGIN')
      try {
        await quoteOffer(conn,plan,tier,undefined,price,b.renewalFen)
        await conn.query('COMMIT')
      } catch (e) { await conn.query('ROLLBACK'); throw e }
      const account=await payload.find({collection:'users',where:{email:{equals:email}},limit:1,depth:0,overrideAccess:true})
      if (account.docs.length) throw new CommercialError('该邮箱已用于其他账号，请换用客户邮箱',409)
      if (existingTenantId) {
        const preview = await payload.findByID({collection:'tenants',id:existingTenantId,depth:0,overrideAccess:true})
        if (!['building','draft'].includes(String(preview.status))) throw new CommercialError('只能关联仍处于搭建中或草稿状态的预览企业',409)
        if (preview.slug !== slug || preview.name !== name) throw new CommercialError('企业名称或站点标识与预览企业不一致',409)
        if (Number(preview.selectedTemplate) !== templateId) throw new CommercialError('所选模板与预览企业不一致',409)
        const previewLocales = [...new Set((preview.enabledLocales || []).map(String))].sort()
        const requestedLocales = [...new Set(locales)].sort()
        if (preview.defaultLocale !== (b.defaultLocale || preview.defaultLocale) ||
          previewLocales.length !== requestedLocales.length || previewLocales.some((locale, index) => locale !== requestedLocales[index]))
          throw new CommercialError('预览企业的默认语言或公开语言与本次套餐配置不一致',409)
        const existingClient = await conn.query(`SELECT plan,deal_fen,offer_snapshot FROM platform_commercial.clients WHERE tenant_id=$1`,[existingTenantId])
        if (existingClient.rowCount) {
          const order = existingClient.rows[0]
          const snapshot = order.offer_snapshot as { offerId?: unknown; tier?: unknown; priceFen?: unknown; renewalFen?: unknown } | null
          const matches = order.plan === plan && order.deal_fen === price && snapshot?.offerId === plan &&
            snapshot.tier === tier && snapshot.priceFen === price && snapshot.renewalFen === money(b.renewalFen)
          if (!matches) throw new CommercialError('该预览企业已关联不同商业订单，不能覆盖原有成交记录',409)
        }
        tenant = existingTenantId
      } else {
        // New commercial sites use reviewed, deliverable templates only.
        const eligible=await pool.query(`SELECT c.locale FROM platform_commercial.catalog c
          JOIN platform_commercial.assets a ON a.id=c.cover_id AND a.approved
          WHERE c.template_id=$1 AND c.visible AND c.reviewed_at IS NOT NULL`,[templateId])
        if (!eligible.rowCount) throw new CommercialError('请先审核并上架可交付模板',409)

        const response=await createCompany(new Request('http://localhost/api/workspace/companies',{method:'POST',headers:{'content-type':'application/json'},
          body:JSON.stringify({name,slug,selectedTemplate:templateId,enabledLocales:locales})}))
        const result=await response.json()
        if (!response.ok || !result.company?.id) throw new CommercialError(result.message || '创建公司失败',response.status>=400?response.status:503)
        tenant=result.company.id
      }
      await conn.query(`INSERT INTO platform_commercial.provision(request_id,digest,tenant_id,stage) VALUES($1,$2,$3,$4)
        ON CONFLICT(request_id) DO UPDATE SET tenant_id=excluded.tenant_id,stage=excluded.stage`,[b.requestId,digest,tenant,existingTenantId?'tenant-linked':'tenant-created'])
    }
    const navigation=await payload.find({collection:'site-navigation',where:{tenant:{equals:tenant}},limit:100,depth:0,overrideAccess:true})
    if (!locales.every(locale=>navigation.docs.some(doc=>doc.localeCode===locale))) {
      await conn.query("UPDATE platform_commercial.provision SET stage='navigation-pending' WHERE request_id=$1",[b.requestId])
      throw new CommercialError('公司已保留，但导航初始化未完成。请在公司工作台补齐所选语言导航，再使用同一表单重试；不会重复创建公司',409)
    }
    await conn.query('BEGIN')
    try {
      const existing = await conn.query('SELECT offer_snapshot FROM platform_commercial.clients WHERE tenant_id=$1 FOR UPDATE',[tenant])
      if (!existing.rowCount) {
        const snapshot = await quoteOffer(conn,b.plan,b.tier,tenant,money(b.dealFen),b.renewalFen)
        await conn.query(`INSERT INTO platform_commercial.clients(tenant_id,contact_name,contact_method,source,plan,deal_fen,start_on,end_on,lifecycle_enabled,modules,offer_snapshot)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,false,$9::jsonb,$10::jsonb)`,
          [tenant,contactName,contactMethod,source,b.plan,snapshot.priceFen,start,end,JSON.stringify(modules),JSON.stringify(snapshot)])
        await upsertTenantEntitlement(conn,tenant!,{enableGeo:false,enableVideo:false,enableSocial:false,maxLocales:snapshot.delivery.languages})
      }
      await conn.query('COMMIT')
    } catch (e) { await conn.query('ROLLBACK'); throw e }
    if (plan === 'landing') {
      await conn.query("UPDATE platform_commercial.provision SET stage='complete' WHERE request_id=$1",[b.requestId])
      return { tenantId:tenant }
    }
    if (customerAccount && customerPassword) {
      const credentials = await setCustomerCredentials(tenant!, customerAccount, customerPassword, rawEmail || undefined)
      await conn.query("UPDATE platform_commercial.provision SET stage='complete' WHERE request_id=$1",[b.requestId])
      return { tenantId: tenant, credentials }
    }
    // Account creation is independently recoverable by reissuing an invitation.
    const invitation=await issueInvite(tenant!,email)
    await conn.query("UPDATE platform_commercial.provision SET stage='complete' WHERE request_id=$1",[b.requestId])
    return {tenantId:tenant,invitation}
  } finally { await conn.query('SELECT pg_advisory_unlock(hashtext($1))',[b.requestId]).catch(()=>{}); conn.release() }
}
