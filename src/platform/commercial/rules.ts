export const COMMERCIAL_PLANS = ['basic', 'standard', 'export', 'growth', 'custom', 'pro', 'landing'] as const
export type CommercialPlan = (typeof COMMERCIAL_PLANS)[number]
export const isCommercialPlan = (value: unknown): value is CommercialPlan =>
  typeof value === 'string' && COMMERCIAL_PLANS.includes(value as CommercialPlan)

const PLAN_LABELS: Record<CommercialPlan, string> = {
  basic:'启航双语版', standard:'智贸多语版', export:'全域 GEO 旗舰版', growth:'全案尊享定制版',
  custom:'参考站定制版', pro:'全域 GEO 旗舰版', landing:'产品展示单页',
}
export const planLabel = (plan: string | null | undefined, snapshot?: {offerId?: string} | null) => {
  if (snapshot) {
    const labels: Record<string,string> = {landing:'产品展示单页',basic:'基础版',standard:'标准版',pro:'专业版',export:'旗舰版',custom:'品牌定制版'}
    if (snapshot.offerId && labels[snapshot.offerId]) return labels[snapshot.offerId]
  }
  return PLAN_LABELS[plan as CommercialPlan] || '历史套餐'
}
// Warranty is a legacy operational field. Commercial delivery rights are stored separately.
const legacyWarranty: Record<string,number> = {basic:15,standard:30,export:60,growth:90,custom:60,pro:30}
export const planWarrantyDays = (plan: string | null | undefined) => legacyWarranty[plan || ''] || 30

export const COMMERCIAL_RECEIPT_KINDS = ['build', 'renewal', 'addon', 'reversal'] as const
export type CommercialReceiptKind = (typeof COMMERCIAL_RECEIPT_KINDS)[number]
export const isReceiptKind = (value: unknown): value is CommercialReceiptKind =>
  typeof value === 'string' && COMMERCIAL_RECEIPT_KINDS.includes(value as CommercialReceiptKind)

export const receiptKindLabel = (kind: string | null | undefined) =>
  ({ build: '建站款', renewal: '续费款', addon: '加项款', reversal: '冲正' } as Record<string, string>)[kind || ''] || '其他'

export const COMMERCIAL_CLIENT_MODULES = ['website', 'geo', 'knowledge', 'video'] as const
export type CommercialClientModule = (typeof COMMERCIAL_CLIENT_MODULES)[number]

export const CLIENT_MODULE_PRESETS = {
  basic_site: ['website'],
  site_geo: ['website', 'geo', 'knowledge'],
  site_video: ['website', 'video'],
} as const satisfies Record<string, readonly CommercialClientModule[]>

export type ClientModulePreset = keyof typeof CLIENT_MODULE_PRESETS

export function normalizeClientModules(input: unknown): CommercialClientModule[] {
  const list = Array.isArray(input) ? input : []
  const set = new Set<CommercialClientModule>(['website'])
  for (const item of list) {
    if (typeof item === 'string' && (COMMERCIAL_CLIENT_MODULES as readonly string[]).includes(item)) {
      set.add(item as CommercialClientModule)
    }
  }
  return Array.from(set)
}

export function modulePresetFromModules(modules: readonly string[]): ClientModulePreset {
  if (modules.includes('video')) return 'site_video'
  if (modules.includes('geo') || modules.includes('knowledge')) return 'site_geo'
  return 'basic_site'
}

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
