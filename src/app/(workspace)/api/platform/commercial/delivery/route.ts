import { commercialAdminOrigin } from '@/platform/commercial/release-readiness'
import { planLabel, planWarrantyDays } from '@/platform/commercial/rules'
import { commercialAdmin, commercialResponse, CommercialError } from '@/platform/commercial/server'
import { configuredCustomerOrigin } from '@/platform/platform-hosts'
export async function GET(request: Request) {
  try {
    const {pool,payload}=await commercialAdmin()
    const tenant=Number(new URL(request.url).searchParams.get('tenant'))
    if (!Number.isSafeInteger(tenant)||tenant<1) throw new CommercialError('公司编号无效')
    const result=await pool.query(`SELECT t.name,t.slug,t.primary_domain,t.status,c.plan,c.offer_snapshot,c.deal_fen,c.start_on::text,c.end_on::text,
      c.delivered_on::text,c.project_stage,to_jsonb(c)->>'notification_confirmed_at' AS recipient_confirmed,
      (SELECT hostname FROM platform_commercial.domains WHERE tenant_id=c.tenant_id AND kind='primary' AND state='active') AS active_domain,
      (SELECT EXISTS(SELECT 1 FROM platform_commercial.invites used WHERE used.user_id=i.user_id AND used.tenant_id=c.tenant_id AND used.used_at IS NOT NULL)
        FROM platform_commercial.invites i WHERE i.tenant_id=c.tenant_id ORDER BY i.expires_at DESC LIMIT 1) AS account_activated,
      (SELECT u.email FROM platform_commercial.invites i JOIN public.users u ON u.id=i.user_id
      WHERE i.tenant_id=c.tenant_id ORDER BY i.expires_at DESC LIMIT 1) AS email
      FROM platform_commercial.clients c JOIN public.tenants t ON t.id=c.tenant_id WHERE c.tenant_id=$1`,[tenant])
    const c=result.rows[0]
    if (!c) throw new CommercialError('客户不存在',404)
    const published=Boolean(c.primary_domain && c.status==='published' &&
      (c.active_domain===c.primary_domain || configuredCustomerOrigin(c.slug)==='https://'+c.primary_domain))
    const adminOrigin=commercialAdminOrigin()
    const landing = c.offer_snapshot?.offerId === 'landing'
    if (!c.email && !landing) {
      const users = await payload.find({collection:'users',overrideAccess:true,depth:0,limit:10,
        where:{and:[{roles:{contains:'customer'}},{'tenants.tenant':{equals:tenant}}]}})
      const user = users.docs.find(u => u.roles?.length === 1 && u.tenants?.length === 1)
      if (user) { c.email=user.email; c.account_activated=true }
    }
    const missing=[!published && '正式域名尚未核验发布',!landing && !c.email && '客户账号尚未创建',!landing && c.email && !c.account_activated && '客户尚未首次设密',
      !c.start_on && '服务开通日待确认',!c.end_on && '服务到期日待确认',!c.delivered_on && '交付日期待确认',
      c.project_stage!=='delivered' && '项目尚未标记交付',!adminOrigin && '统一后台地址待配置',
      !c.recipient_confirmed && '询盘收件邮箱待超管确认',
      !process.env.COMMERCIAL_SUPPORT_CONTACT?.trim() && '售后联系方式待配置'].filter(Boolean)
    const warrantyDays = planWarrantyDays(c.plan)
    const warranty=c.offer_snapshot ? (c.end_on || '待确认') : c.delivered_on ? new Date(Date.parse(c.delivered_on)+(warrantyDays-1)*86400000).toISOString().slice(0,10) : '待确认'
    const text=[c.name,'网站：'+(published?'https://'+c.primary_domain:'待正式发布'),
      '后台：'+(adminOrigin || '待配置统一后台地址'),
      '账号：'+(c.email || '待创建'), '首次登录：使用管理员单独提供的一次性设密链接',
      '套餐：'+planLabel(c.plan,c.offer_snapshot),'服务期限：'+(c.start_on || '待确认')+' 至 '+(c.end_on || '待确认'),
      ...(c.offer_snapshot ? ['成交金额：¥'+c.deal_fen/100,'约定续费：¥'+c.offer_snapshot.renewalFen/100+'/年',
        '首次交付：代传 '+c.offer_snapshot.delivery.products+' 款，英文 GEO '+c.offer_snapshot.delivery.geo+' 篇'] : []),
      '售后截至：'+warranty, '支持方式：'+(process.env.COMMERCIAL_SUPPORT_CONTACT?.trim() || '待补充'),
      ...(missing.length?['','交付待办：'+missing.join('；')]:[])].join('\n')
    return Response.json({text,missing,ready:missing.length===0},{headers:{'Cache-Control':'no-store'}})
  } catch(e) {return commercialResponse(e)}
}
