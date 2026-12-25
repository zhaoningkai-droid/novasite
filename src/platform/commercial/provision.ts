import { createHash } from 'node:crypto'
import { commercialAdmin, CommercialError, requiredText, optionalText, money, uuid, dateValue } from './server'
import { isCommercialPlan, normalizeClientModules } from './rules'
import { isSiteLocale } from '@/platform/site-locales'
import { issueInvite, setCustomerCredentials } from './invites'
import { POST as createCompany } from '@/app/(workspace)/api/workspace/companies/route'

export async function provisionClient(b: any) {
  const { pool, payload } = await commercialAdmin()
  if (!uuid(b.requestId) || !isCommercialPlan(b.plan)) throw new CommercialError('请求信息无效')
  const name=requiredText(b.name), slug=requiredText(b.slug,56)
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new CommercialError('站点标识无效')
  const root=process.env.PLATFORM_ROOT_DOMAIN?.toLowerCase()
  const admin=process.env.PLATFORM_ADMIN_HOST?.toLowerCase()
  const reserved=['www','admin','demo','api','assets','cdn','mail','preview','localhost','app']
  if (root && admin?.endsWith('.'+root)) reserved.push(admin.slice(0,-root.length-1))
  if (reserved.includes(slug)) throw new CommercialError('此站点标识由平台保留，请换一个')
  const customerAccount = optionalText(b.customerAccount, 120)
  const customerPassword = optionalText(b.customerPassword, 120)
  const rawEmail = optionalText(b.email, 254).toLowerCase()
  if (!rawEmail && !(customerAccount && customerPassword)) {
    throw new CommercialError('请填写客户账号和密码（或客户邮箱）')
  }
  const email = rawEmail || `${(customerAccount || slug).toLowerCase().replace(/[^a-z0-9._-]/g, '') || slug}@client.novasite`
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new CommercialError('邮箱无效')
  const modules = normalizeClientModules(b.modules)
  const templateId=Number(b.templateId)
  if (b.locales !== undefined && (!Array.isArray(b.locales) || b.locales.some((v:unknown)=>typeof v!=='string' || !isSiteLocale(v))))
    throw new CommercialError('请选择支持的网站语言')
  const locales=Array.isArray(b.locales)?[...new Set<string>(b.locales)]:['zh']
  if (!Number.isSafeInteger(templateId) || templateId<1 || !locales.length) throw new CommercialError('模板或语言无效')
  const template=await payload.findByID({collection:'templates',id:templateId,depth:0})
  if (template.status!=='published') throw new CommercialError('模板未发布')
  const start=dateValue(b.startOn), end=dateValue(b.endOn)
  if (start && end && end<start) throw new CommercialError('期限无效')
  // Validate everything before creating any company, navigation or account.
  const contactName=optionalText(b.contactName),contactMethod=optionalText(b.contactMethod),source=optionalText(b.source)
  const input={name,slug,email,templateId,locales,plan:b.plan,deal:money(b.dealFen),start,end}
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
      const account=await payload.find({collection:'users',where:{email:{equals:email}},limit:1,depth:0,overrideAccess:true})
      if (account.docs.length) throw new CommercialError('该邮箱已用于其他账号，请换用客户邮箱',409)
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
      await conn.query(`INSERT INTO platform_commercial.provision(request_id,digest,tenant_id,stage) VALUES($1,$2,$3,'tenant-created')
        ON CONFLICT(request_id) DO UPDATE SET tenant_id=excluded.tenant_id,stage=excluded.stage`,[b.requestId,digest,tenant])
    }
    const navigation=await payload.find({collection:'site-navigation',where:{tenant:{equals:tenant}},limit:100,depth:0,overrideAccess:true})
    if (!locales.every(locale=>navigation.docs.some(doc=>doc.localeCode===locale))) {
      await conn.query("UPDATE platform_commercial.provision SET stage='navigation-pending' WHERE request_id=$1",[b.requestId])
      throw new CommercialError('公司已保留，但导航初始化未完成。请在公司工作台补齐所选语言导航，再使用同一表单重试；不会重复创建公司',409)
    }
    await conn.query(`INSERT INTO platform_commercial.clients(tenant_id,contact_name,contact_method,source,plan,deal_fen,start_on,end_on,lifecycle_enabled,modules)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,false,$9::jsonb) ON CONFLICT(tenant_id) DO NOTHING`,
      [tenant,contactName,contactMethod,source,b.plan,money(b.dealFen),start,end,JSON.stringify(modules)])
    if (customerAccount && customerPassword) {
      const credentials = await setCustomerCredentials(tenant!, customerAccount, customerPassword)
      await conn.query("UPDATE platform_commercial.provision SET stage='complete' WHERE request_id=$1",[b.requestId])
      return { tenantId: tenant, credentials }
    }
    // Account creation is independently recoverable by reissuing an invitation.
    const invitation=await issueInvite(tenant!,email)
    await conn.query("UPDATE platform_commercial.provision SET stage='complete' WHERE request_id=$1",[b.requestId])
    return {tenantId:tenant,invitation}
  } finally { await conn.query('SELECT pg_advisory_unlock(hashtext($1))',[b.requestId]).catch(()=>{}); conn.release() }
}
