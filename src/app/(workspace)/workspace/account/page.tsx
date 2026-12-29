import Link from 'next/link'
import { getPayload } from 'payload'
import config from '@payload-config'
import { userHasRole } from '@/access/roles'
import { commercialEnabled, planLabel } from '@/platform/commercial/rules'
import { PasswordForm } from '@/platform/components/Commercial/PasswordForm'
import { getAccessibleWorkspaceCompanies } from '@/platform/workspace'
import { getMeUser } from '@/utilities/getMeUser'

export default async function Page() {
  const { user } = await getMeUser({ nullUserRedirect: '/login' })
  const isCustomer = userHasRole(user, ['customer'])

  if (!isCustomer) {
    return <PasswordForm />
  }

  const companies = await getAccessibleWorkspaceCompanies(user)
  const company = companies[0]
  let clientInfo: {
    plan?: string
    offer_snapshot?: {offerId?:string} | null
    start_on?: string | null
    end_on?: string | null
    delivered_on?: string | null
  } | null = null

  if (company && commercialEnabled()) {
    try {
      const payload = await getPayload({ config })
      const pool = (payload.db as unknown as {
        pool?: { query: (sql: string, params: unknown[]) => Promise<{ rows: Array<typeof clientInfo> }> }
      }).pool
      const res = pool
        ? await pool.query(
            'SELECT plan, offer_snapshot, start_on::text, end_on::text, delivered_on::text FROM platform_commercial.clients WHERE tenant_id = $1',
            [company.id],
          )
        : null
      clientInfo = res?.rows[0] || null
    } catch {
      clientInfo = null
    }
  }

  const siteUrl = company?.primaryDomain
    ? `https://${company.primaryDomain}`
    : company
      ? `/s/${company.slug}/${company.defaultLocale || 'zh'}`
      : '/workspace/companies'

  return (
    <div style={{ maxWidth: 960, margin: '0 auto', padding: '28px 20px 60px' }}>
      <header style={{ marginBottom: 24, display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <p style={{ margin: '0 0 4px', fontSize: 12, color: '#6558e8', fontWeight: 600 }}>客户服务中心</p>
          <h1 style={{ margin: 0, fontSize: 24 }}>{company?.name || '我的企业工作台'}</h1>
        </div>
        {company ? (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link
              href={`/workspace/${company.slug}/website/analytics`}
              style={{ padding: '8px 14px', borderRadius: 8, background: '#6558e8', color: '#fff', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}
            >
              返回网站管理后台
            </Link>
            <a
              href={siteUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #d1d5db', color: '#1f2937', textDecoration: 'none', fontSize: 13 }}
            >
              访问我的网站
            </a>
          </div>
        ) : null}
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20, alignItems: 'start' }}>
        <section style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 14, padding: 22 }}>
          <h2 style={{ margin: '0 0 14px', fontSize: 17 }}>我的网站与服务档案</h2>
          <dl style={{ display: 'grid', gridTemplateColumns: '96px 1fr', gap: '10px 12px', margin: 0, fontSize: 14 }}>
            <dt style={{ color: '#6b7280' }}>当前套餐</dt>
            <dd style={{ margin: 0, fontWeight: 600 }}>{clientInfo?.plan ? planLabel(clientInfo.plan,clientInfo.offer_snapshot) : '标准商业版'}</dd>
            <dt style={{ color: '#6b7280' }}>网站状态</dt>
            <dd style={{ margin: 0 }}>
              {company?.status === 'published' ? '已发布上线' : company?.status === 'suspended' ? '已暂停（请联系续费）' : '搭建中'}
            </dd>
            <dt style={{ color: '#6b7280' }}>服务期限</dt>
            <dd style={{ margin: 0 }}>
              {clientInfo?.start_on || '—'} 至 {clientInfo?.end_on || '长期有效'}
            </dd>
            <dt style={{ color: '#6b7280' }}>登录账号</dt>
            <dd style={{ margin: 0 }}>{user.email}</dd>
          </dl>
          {company ? (
            <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid #f1f5f9', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <Link href={`/workspace/${company.slug}/website/content`} style={{ fontSize: 13, color: '#6558e8', textDecoration: 'none', padding: '6px 10px', background: '#f5f3ff', borderRadius: 6 }}>管理产品</Link>
              <Link href={`/workspace/${company.slug}/website/inquiries`} style={{ fontSize: 13, color: '#6558e8', textDecoration: 'none', padding: '6px 10px', background: '#f5f3ff', borderRadius: 6 }}>查看询盘</Link>
              <Link href={`/workspace/${company.slug}/website/contact`} style={{ fontSize: 13, color: '#6558e8', textDecoration: 'none', padding: '6px 10px', background: '#f5f3ff', borderRadius: 6 }}>修改联系方式</Link>
            </div>
          ) : null}
        </section>

        <div>
          <PasswordForm />
        </div>
      </div>
    </div>
  )
}
