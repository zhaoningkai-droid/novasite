import { isIP } from 'node:net'

/** Format checks only. No DNS, SMTP, Google, database or filesystem operations. */
const value = (env: NodeJS.ProcessEnv, name: string) => env[name]?.trim() || ''
const placeholder = /(?:YOUR_SECRET|YOUR_.*_HERE|REPLACE|changeme|your-platform-domain)/i
const present = (env: NodeJS.ProcessEnv, name: string) => Boolean(value(env, name)) && !placeholder.test(value(env, name))
const hostname = (host: string) => !isIP(host) && host.length <= 253 &&
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(host) &&
  !/(?:^|\.)(?:localhost|local|test|invalid|example)$|(?:^|\.)example\.(?:com|org|net)$/i.test(host)

function httpsURL(input: string) {
  try {
    const url = new URL(input)
    return url.protocol === 'https:' && hostname(url.hostname) && !url.username && !url.password &&
      !url.port && !url.search && !url.hash ? url : null
  } catch { return null }
}

/** Only a canonical, credential-free management origin may appear in delivery text. */
export function commercialAdminOrigin(env: NodeJS.ProcessEnv = process.env) {
  const url = httpsURL(value(env, 'COMMERCIAL_ADMIN_URL'))
  const admin = value(env, 'PLATFORM_ADMIN_HOST').toLowerCase()
  return url && url.pathname === '/' && hostname(admin) && url.hostname === admin ? url.origin : null
}

function publicIPv4(ip: string) {
  if (isIP(ip) !== 4) return false
  const [a, b] = ip.split('.').map(Number)
  return a > 0 && a < 224 && a !== 10 && a !== 127 && !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && (b === 168 || b === 0)) &&
    !(a === 100 && b >= 64 && b <= 127) && !(a === 198 && (b === 18 || b === 19)) &&
    !ip.startsWith('198.51.100.') && !ip.startsWith('203.0.113.')
}

export function releaseReadiness(env: NodeJS.ProcessEnv = process.env) {
  const root = value(env, 'PLATFORM_ROOT_DOMAIN').toLowerCase()
  const admin = value(env, 'PLATFORM_ADMIN_HOST').toLowerCase()
  const ingress = value(env, 'COMMERCIAL_INGRESS_IPV4').split(',').map(s => s.trim()).filter(Boolean)
  const callback = httpsURL(value(env, 'COMMERCIAL_GSC_CALLBACK_URL'))
  const key = value(env, 'COMMERCIAL_GSC_ENCRYPTION_KEY')
  const server = httpsURL(value(env, 'NEXT_PUBLIC_SERVER_URL'))
  const issue = (condition: boolean, message: string) => condition ? [] : [message]
  const backup = value(env, 'BACKUP_JOB_DIRECTORY')
  const checks = [
    {
      id: 'domains', label: '正式域名与 HTTPS',
      issues: [
        ...issue(env.PLATFORM_DOMAINS_ENABLED === 'true', '尚未启用正式域名路由。'),
        ...issue(hostname(root) && hostname(admin) && admin !== root && admin.endsWith('.' + root), '需要有效的平台主域及其后台子域。'),
        ...issue(Boolean(server && server.pathname === '/' && server.hostname === admin), '系统公开地址应为后台域名的 HTTPS 根地址。'),
        ...issue(ingress.length > 0 && ingress.every(publicIPv4), '需要真实公网 IPv4 入口，不接受内网或示例地址。'),
      ],
      detail: '在服务器配置入口后，逐站验证 Cloudflare 解析、证书与正式网址。',
    },
    {
      id: 'google', label: 'Google 站点地图提交',
      issues: [
        ...issue(present(env, 'COMMERCIAL_GSC_CLIENT_ID') && present(env, 'COMMERCIAL_GSC_CLIENT_SECRET'), 'Google 应用的客户端编号和密钥待配置。'),
        ...issue(Boolean(callback && hostname(admin) && callback.hostname === admin && callback.pathname === '/api/platform/search/callback'), 'Google 回调需使用后台 HTTPS 地址及指定回调路径。'),
        ...issue(/^[A-Za-z0-9+/]{43}=$/.test(key) && Buffer.from(key, 'base64').length === 32, 'Google 授权存储需要有效的 32 字节 Base64 密钥。'),
      ],
      detail: '配置 Google 授权后，由客户验证资源并授权；提交成功不代表已收录。',
    },
    {
      id: 'notifications', label: '询盘邮件通知',
      issues: [
        ...issue(env.INQUIRY_PERSISTENCE_ENABLED === 'true', '需先启用询盘持久保存。'),
        ...issue(env.INQUIRY_NOTIFICATIONS_ENABLED === 'true', '邮件通知尚未启用。'),
        ...issue(hostname(value(env, 'SMTP_HOST')) && ['465', '587'].includes(value(env, 'SMTP_PORT') || '465'), '需填写正式邮件服务器和 465 或 587 端口。'),
        ...issue(present(env, 'SMTP_USER') && present(env, 'SMTP_PASSWORD'), '邮件发信账号及凭证待配置。'),
        ...issue(/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(value(env, 'SMTP_FROM_ADDRESS')), '需填写有效的发信邮箱。'),
      ],
      detail: '确认数据库迁移、每站收件地址、通知任务及真实收件结果；通知关闭不影响已保存询盘。',
    },
    {
      id: 'delivery', label: '统一交付信息',
      issues: [
        ...issue(Boolean(commercialAdminOrigin(env)), '交付后台地址应与平台后台域名一致，使用 HTTPS 根地址。'),
        ...issue(present(env, 'COMMERCIAL_SUPPORT_CONTACT'), '售后联系方式待填写。'),
      ],
      detail: '设置客户后台的正式 HTTPS 地址及售后联系方式。',
    },
    {
      id: 'lifecycle', label: '到期管理任务',
      issues: issue(env.COMMERCIAL_LIFECYCLE_ENABLED === 'true', '自动期限管理尚未启用。'),
      detail: '先检查期限只读试算，再经确认配置服务器定时任务；配置开关不代表任务已运行。',
    },
    {
      id: 'backup', label: '数据库与图片备份',
      issues: [
        ...issue(env.BACKUP_AUTOMATION_ENABLED === 'true', '备份任务尚未启用。'),
        ...issue(backup.startsWith('/') && backup.length > 1 && !backup.split('/').some(part => ['public', '..', '.'].includes(part)) && !/[\x00-\x1f\x7f]/.test(backup), '需要 public 之外的私有备份目录绝对路径。'),
      ],
      detail: '核对近期备份结果和异地副本，并在独立环境实际恢复数据库及关联图片。',
    },
  ]
  return checks.map(check => ({ ...check, configured: check.issues.length === 0 }))
}
import type { Pool } from 'pg'

export async function recipientFieldsReady(pool: Pick<Pool, 'query'>) {
  const result = await pool.query(`SELECT count(*) = 2 AS ready FROM information_schema.columns
    WHERE table_schema='platform_commercial' AND table_name='clients'
    AND ((column_name='notification_email' AND udt_name='text')
      OR (column_name='notification_confirmed_at' AND udt_name='timestamptz'))`)
  return result.rows[0]?.ready === true
}
