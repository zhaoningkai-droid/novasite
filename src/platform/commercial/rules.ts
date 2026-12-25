export const commercialEnabled = () => process.env.NOVASITE_COMMERCIAL_V1 === 'true'
export const isCustomer = (user: { roles?: string[] | null } | null | undefined) => Boolean(user?.roles?.includes('customer'))
export const isSuper = (user: { roles?: string[] | null } | null | undefined) => Boolean(user?.roles?.includes('super-admin') && !isCustomer(user))
export function businessDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}
export function dayDifference(a: string, b: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b)) throw new Error('日期格式无效')
  return Math.round((Date.parse(a) - Date.parse(b)) / 86400000)
}
export function lifecycleState(end: string | null, today: string, enabled: boolean) {
  if (!end || !enabled) return 'unmanaged'
  const remaining = dayDifference(end, today)
  if (remaining < -7) return 'pause'
  if (remaining < 0) return 'grace'
  if (remaining === 0) return 'expired'
  if (remaining === 7) return 'remind7'
  if (remaining === 30) return 'remind30'
  return 'active'
}
export function normalizeDomain(value: string) {
  const host = value.trim().toLowerCase().replace(/^https:\/\//, '').replace(/\/$/, '').replace(/\.$/, '')
  if (host.length > 253 || !host.includes('.') || /^[\d.]+$/.test(host) || host.split('.').some(p => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p)) || /(?:^|\.)(localhost|local|test|invalid)$/.test(host)) throw new Error('请输入有效域名')
  return host
}
export const validCode = (code: string) => /^\d{3}$/.test(code)
export const safeNext = (value: string) => value.startsWith('/') && !value.startsWith('//') && !/[\\\u0000-\u0020\u007f]/.test(value) ? value : '/workspace/companies'
