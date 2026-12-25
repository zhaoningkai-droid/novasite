import { getPayload } from 'payload'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import config from '@payload-config'
import { getMeUser } from '@/utilities/getMeUser'
import { commercialEnabled, isSuper } from './rules'

import { CommercialError } from './validation'
export { CommercialError, uuid, requiredText, optionalText, dateValue, money } from './validation'
export async function commercialAdmin() {
  const { user } = await getMeUser()
  if (!user) throw new CommercialError('请先登录', 401)
  if (!isSuper(user)) throw new CommercialError('仅超级管理员可操作', 403)
  if (!commercialEnabled()) throw new CommercialError('商业版尚未启用', 503)
  const payload = await getPayload({ config })
  const pool = (payload.db as unknown as PostgresAdapter).pool
  const exists = await pool.query("SELECT to_regclass('platform_commercial.clients') AS name")
  if (!exists.rows[0]?.name) throw new CommercialError('请先在隔离环境审核并执行商业版迁移', 503)
  return { user, payload, pool }
}
export function commercialResponse(error: unknown) {
  if (error instanceof CommercialError) return Response.json({ message: error.message }, { status: error.status })
  const code = (error as { code?: string })?.code
  if (code === '23505') return Response.json({ message: '编号或记录已存在，请刷新后检查' }, { status: 409 })
  console.error('[commercial] operation failed', code || 'internal')
  return Response.json({ message: '操作失败，请检查配置后重试' }, { status: 500 })
}
