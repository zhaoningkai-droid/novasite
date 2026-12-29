import { getAiBuildSession, updateAiBuildSession } from '@/platform/ai-builder/store'
import { commercialPool } from '@/platform/commercial/catalog-public'
import { commercialAdmin, commercialResponse, CommercialError } from '@/platform/commercial/server'
import { requireSameOrigin } from '@/platform/commercial/validation'
import { isSiteLocale } from '@/platform/site-locales'

async function tenantWriteLocale(payload: Awaited<ReturnType<typeof commercialAdmin>>['payload'], tenantId: number) {
  const tenant = await payload.findByID({ collection: 'tenants', id: tenantId, depth: 0, overrideAccess: true })
  const preferred = tenant.defaultLocale
  return isSiteLocale(preferred) && Array.isArray(tenant.enabledLocales) && tenant.enabledLocales.includes(preferred)
    ? preferred
    : 'zh'
}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request)
    const { payload } = await commercialAdmin()
    const body = (await request.json()) as {
      action?: string
      sessionId?: string
      templateKey?: string
      status?: 'preview' | 'confirmed' | 'delivered'
    }
    if (!body.sessionId) throw new CommercialError('缺少建站任务 ID')
    const session = await getAiBuildSession(body.sessionId)
    if (!session) throw new CommercialError('未找到该建站任务', 404)

    if (body.action === 'switch-template') {
      if (!session.tenantId) throw new CommercialError('请先生成预览站点后再切换模板')
      if (!body.templateKey) throw new CommercialError('请选择要切换的模板')
      const tplRes = await payload.find({
        collection: 'templates',
        depth: 0,
        limit: 1,
        overrideAccess: true,
        where: { and: [{ key: { equals: body.templateKey } }, { status: { equals: 'published' } }] },
      })
      const tpl = tplRes.docs[0]
      if (!tpl) throw new CommercialError('未找到指定模板或该模板未发布', 404)
      const locale = await tenantWriteLocale(payload, session.tenantId)

      await payload.update({
        collection: 'tenants',
        id: session.tenantId,
        locale,
        overrideAccess: true,
        context: { templateChangeService: true },
        data: {
          selectedTemplate: tpl.id,
          templateVersion: tpl.version || '1.0.0',
          templateAppliedAt: new Date().toISOString(),
        },
      })
      const updated = await updateAiBuildSession(session.id, {
        selectedTemplateKey: tpl.key,
      })
      return Response.json({ session: updated, templateName: tpl.name })
    }

    if (body.action === 'publish') {
      if (session.status !== 'confirmed')
        throw new CommercialError('请先完成预览检查并记录客户确认，再执行正式发布。', 409)
      if (!session.tenantId) throw new CommercialError('请先生成预览站点后再发布上线')
      const locale = await tenantWriteLocale(payload, session.tenantId)
      await payload.update({
        collection: 'tenants',
        id: session.tenantId,
        locale,
        overrideAccess: true,
        data: { status: 'published' },
      })
      // Publishing proves that the website is live. It does not prove that
      // the package's manual delivery items (for example GEO articles) are done.
      // Keep the commercial project stage controlled by the delivery checklist.
      const updated = await updateAiBuildSession(session.id, { status: 'delivered' })
      return Response.json({ session: updated })
    }

    if (body.action === 'set-status') {
      if (!body.status) throw new CommercialError('缺少目标状态')
      if (body.status === 'delivered') throw new CommercialError('交付状态只能通过正式发布操作设置。')
      if (!session.tenantId && body.status === 'confirmed')
        throw new CommercialError('尚未生成网站预览，不能确认交付。')
      const updated = await updateAiBuildSession(session.id, { status: body.status })
      return Response.json({ session: updated })
    }

    if (body.action === 'translation-progress') {
      if (!session.tenantId) {
        return Response.json({ total: 0, completed: 0, running: 0, queued: 0, failed: 0 })
      }
      const pool = await commercialPool()
      if (!pool) {
        return Response.json({ total: 0, completed: 0, running: 0, queued: 0, failed: 0 })
      }
      const res = await pool.query(
        `SELECT status, COUNT(*)::int AS cnt
         FROM platform_jobs.product_translation
         WHERE tenant_id = $1
         GROUP BY status`,
        [session.tenantId],
      )
      const counts: Record<string, number> = {}
      for (const r of res.rows) counts[String(r.status)] = Number(r.cnt) || 0
      const completed = counts.completed || 0
      const running = counts.running || 0
      const queued = counts.queued || 0
      const failed = (counts.failed || 0) + (counts.partial || 0)
      const total = completed + running + queued + failed
      return Response.json({ total, completed, running, queued, failed })
    }

    throw new CommercialError('不支持的操作类型')
  } catch (error) {
    console.error('[ai-builder/action]', error)
    if (error instanceof CommercialError) {
      return commercialResponse(error)
    }
    const msg = error instanceof Error && error.message ? error.message : '操作失败，请检查配置后重试'
    return commercialResponse(new CommercialError(msg, 400))
  }
}
