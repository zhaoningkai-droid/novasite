export class CommercialError extends Error {
  constructor(message: string, public status = 422) { super(message) }
}
/** Cookie-authenticated mutations must come from the same browser authority. */
export function requireSameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  const host = request.headers.get('host')
  try {
    if (origin && host) {
      const url = new URL(origin)
      if (['http:', 'https:'].includes(url.protocol) && url.origin === origin &&
          url.host.toLowerCase() === host.toLowerCase()) return
    }
  } catch { /* Reject malformed origins with the same public error. */ }
  throw new CommercialError('请求来源无效，请从当前后台重新操作', 403)
}
export const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
export function requiredText(value: unknown, max = 250) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new CommercialError('请检查必填字段')
  return value.trim()
}
export function optionalText(value: unknown, max = 250) {
  if (value == null || value === '') return ''
  if (typeof value !== 'string' || value.length > max) throw new CommercialError('字段长度无效')
  return value.trim()
}
export function dateValue(value: unknown): string | null {
  if (!value) return null
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10) !== value) throw new CommercialError('日期无效')
  return value
}
export function money(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 2147483647) throw new CommercialError('金额必须为有效的分数')
  return value
}
