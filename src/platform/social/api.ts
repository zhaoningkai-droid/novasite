import { socialRecordsPageSQL } from './records-query'
import { socialHistory } from './history'
import { NextResponse } from 'next/server'
import { manageDouyinAccount } from './douyin-account'
import { requestManualPlatform } from './manual-platform'
import { manageChannelsAccount } from './channels-account'
import { isDomesticPlatform, manageDomesticAccount } from './domestic-account'
import { metaMediaConfigured } from './meta-media-config'
import { canReadSocialSection } from './read-access'
import { runSauBridge } from './sau-bridge'
import { connectSauAccount } from './sau-connect'
import { sauSetupIssues } from './sau-setup'
import { startMetaAuthorization, metaOptions, bindMetaAccount } from './meta-oauth'
import { metaConfigured, metaSetupIssues, readMetaSecret } from './meta-vault'
import { checkMetaIdentity, MetaAPIError, type MetaCredential } from './meta-client'
import { reconcileSocialTarget, resolveManualPublication } from './reconcile'
import { resumeInstagramContainer } from './instagram-resume'
import { youtubeSetupIssues, readYoutubeSecret } from './youtube-vault'
import { startYoutubeAuthorization, youtubeOptions, bindYoutubeAccount } from './youtube-oauth'
import { refreshYoutubeToken, verifyYoutubeChannel, type YoutubeCredential } from './youtube-client'
import { finishDomesticHandoff } from './domestic-handoff'
import { inspectChannelsResult, inspectDomesticResult, inspectDomesticResultDetails } from './domestic-reconcile'
import { registerSocialAsset, verifyAssetVersion } from './asset-version'
import { resolveSocialVideo, socialFileHash } from './media-file'
import { probeSocialVideo, socialVideoIssue, validateSocialVideo } from './video-preflight'
import { requestManualDouyin } from './manual-douyin'
import { socialWorkerStatus, douyinManualReady, metaManualReady, channelsManualReady, domesticManualReady, domesticAutoSubmitReady, youtubeManualReady, scopedChannelsReadyTargets, domesticServiceGuidance } from './worker-status'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { workspaceSettingsScope } from '../workspace-settings-api'
import { assertGeoWriteRequest, readGeoBody } from '../geo/keyword-api'
import { SocialError, createSocialPlan, listSocialPlans, setSocialPlanEnabled, deleteSocialAsset, cancelSocialPlan } from './plans'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const reply = (data: unknown, status = 200) => NextResponse.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
})
function pageCursor(raw:string|null) {
  if (raw === null) return undefined
  try {
    if (!raw || raw.length > 200 || !/^[A-Za-z0-9_-]+$/.test(raw)) throw new Error()
    const value = JSON.parse(Buffer.from(raw,'base64url').toString('utf8'))
    if (!Array.isArray(value) || value.length !== 2 || typeof value[0] !== 'string' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(value[0]) ||
      !Number.isFinite(Date.parse(value[0])) || typeof value[1] !== 'string' || !uuid.test(value[1])) throw new Error()
    return {at:value[0] as string,id:value[1] as string}
  } catch { throw new SocialError('翻页编号无效，请返回第一页。') }
}
const nextPageCursor = (row:{cursor_at:string;id:string}) => Buffer.from(JSON.stringify([row.cursor_at,row.id])).toString('base64url')
const hasAIShots = (manifest:unknown) => {
  const shots = (manifest as {shots?:unknown} | null)?.shots
  return Array.isArray(shots) && shots.some(shot => Boolean(shot?.aiImage))
}
async function projectHasAI(pool:PostgresAdapter['pool'],tenant:number,id:unknown) {
  if (!id) return false
  const result = await pool.query('SELECT manifest FROM platform_video.projects WHERE tenant_id=$1 AND id=$2',[tenant,id])
  return hasAIShots(result.rows[0]?.manifest)
}

export async function handleSocialRequest(request: Request, company: string) {
  try {
    const read = request.method === 'GET'
    const scope = await workspaceSettingsScope(company, read
      ? ['super-admin','site-admin','editor','viewer'] : ['super-admin','site-admin','editor'])
    if (scope.error) return scope.error
    const { payload, user } = scope
    const tenant = scope.company.id
    const pool = (payload.db as unknown as PostgresAdapter).pool
    const exists = await pool.query("SELECT to_regclass('platform_social.plans') AS table_name")
    if (!exists.rows[0]?.table_name) return reply({ message: '社媒数据尚未初始化，请先完成隔离迁移验收。' },503)
    if (read) {
      const section = new URL(request.url).searchParams.get('section')
      if (section === 'submission-status') {
        if (!user.roles?.some(r => ['super-admin','site-admin','editor'].includes(r)))
          throw new SocialError('需要发布权限。',403)
        const key = new URL(request.url).searchParams.get('key') || ''
        if (!uuid.test(key)) throw new SocialError('提交编号无效。')
        const result = await pool.query(`SELECT id,name,state FROM platform_social.plans
          WHERE tenant_id=$1 AND request_key=$2 AND actor_id=$3`,[tenant,key,user.id])
        return reply({plan:result.rows[0] || null})
      }
      if (section === 'review') {
        if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin'))
          throw new SocialError('需要管理员权限。',403)
        const id = new URL(request.url).searchParams.get('target') || ''
        if (!uuid.test(id)) throw new SocialError('记录编号无效。')
        const result = await pool.query(`SELECT p.caption,s.media_id,s.file_bytes,s.file_sha256,
          (SELECT max(e.created_at) FROM platform_social.events e WHERE e.tenant_id=t.tenant_id
            AND e.target_id=t.id AND e.event='submit_intent') AS submitted_at
          FROM platform_social.targets t JOIN platform_social.plans p
            ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
          JOIN platform_social.assets s ON s.tenant_id=p.tenant_id AND s.id=p.asset_id
          WHERE t.tenant_id=$1 AND t.id=$2 AND t.state='unknown'`,[tenant,id])
        const row = result.rows[0]
        if (!row) throw new SocialError('记录不存在或已变更。',404)
        const media = await payload.find({collection:'media',depth:0,overrideAccess:false,user,limit:1,
          where:{and:[{id:{equals:Number(row.media_id)}},{tenant:{equals:tenant}}]}})
        let url:string | null = null
        if (media.docs[0]?.url) {
          try {
            await verifyAssetVersion(String(media.docs[0].filename || ''),row)
            url = media.docs[0].url
          } catch { /* A changed or unavailable file cannot represent the original video. */ }
        }
        return reply({caption:row.caption,submittedAt:row.submitted_at,url})
      }
      const canEditSocial = user.roles?.some(r => ['super-admin','site-admin','editor'].includes(r))
      if (!canReadSocialSection(user.roles,section))
        throw new SocialError('只读账号仅可查看发布记录。',403)
      if (section === 'record-plans') {
        const params = new URL(request.url).searchParams
        const cursor = pageCursor(params.get('cursor')), selected = params.get('selected')
        if (selected && !uuid.test(selected)) throw new SocialError('计划编号无效。')
        const eligible = `p.tenant_id=$1 AND p.state<>'draft' AND EXISTS (
          SELECT 1 FROM platform_social.targets t WHERE t.tenant_id=p.tenant_id AND t.plan_id=p.id AND (t.state<>'waiting' OR t.next_at<=now()))`
        const result = await pool.query(`SELECT p.id,p.name,
          to_char(p.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_at
          FROM platform_social.plans p WHERE ${eligible}
          AND ($2::timestamptz IS NULL OR (p.created_at,p.id)<($2::timestamptz,$3::uuid))
          ORDER BY p.created_at DESC,p.id DESC LIMIT 501`,[tenant,cursor?.at ?? null,cursor?.id ?? null])
        const nextCursor = result.rows.length > 500 ? nextPageCursor(result.rows[499]) : null
        const items = result.rows.slice(0,500)
        if (selected && !items.some(row => row.id === selected)) {
          const current = await pool.query(`SELECT p.id,p.name FROM platform_social.plans p WHERE ${eligible} AND p.id=$2`,[tenant,selected])
          if (current.rows[0]) items.unshift(current.rows[0])
        }
        return reply({items:items.map(({cursor_at:_,...row}) => row),nextCursor})
      }
      if (section === 'youtube-options') {
        if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin')) throw new SocialError('需要管理员权限。',403)
        return reply({items:await youtubeOptions(tenant,user.id)})
      }
      if (section === 'meta-options') {
        if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin')) throw new SocialError('需要管理员权限。',403)
        return reply({items:await metaOptions(tenant,user.id)})
      }
      if (section === 'accounts') {
        const r = await pool.query(`SELECT id,platform,nickname,external_id,state,updated_at,(external_id LIKE 'pending:%') AS identity_pending
          FROM platform_social.accounts WHERE tenant_id=$1 AND state<>'disabled' ORDER BY platform`,[tenant])
        const integrity = await pool.query("SELECT count(*)=2 AS ready FROM information_schema.columns WHERE table_schema='platform_social' AND table_name='assets' AND column_name IN ('file_sha256','file_bytes')")
        const admin = user.roles?.some(r => r === 'super-admin' || r === 'site-admin')
        const worker = await socialWorkerStatus(), connectorIssues = await sauSetupIssues()
        const [douyinReady,channelsReady,domesticReady,metaReady,youtubeReady] = await Promise.all([
          douyinManualReady(),channelsManualReady(),domesticManualReady(),metaManualReady(),youtubeManualReady(),
        ])
        return reply({ items: r.rows, metaConfigured:metaConfigured(), instagramMediaConfigured:metaMediaConfigured(),
          metaSetupIssues:admin ? metaSetupIssues() : [], youtubeSetupIssues:admin ? youtubeSetupIssues() : [], youtubeConfigured:youtubeSetupIssues().length === 0, sauSetupIssues:admin ? connectorIssues : [],
          domesticServiceGuidance:domesticServiceGuidance(worker,connectorIssues,{douyin:douyinReady,channels:channelsReady,domestic:domesticReady}),
          integrityReady:integrity.rows[0]?.ready === true, worker,
          douyinManualReady:!connectorIssues.length && douyinReady, metaManualReady:metaReady, channelsManualReady:!connectorIssues.length && channelsReady, domesticManualReady:!connectorIssues.length && domesticReady, domesticAutoSubmitReady:!connectorIssues.length && await domesticAutoSubmitReady(), youtubeManualReady:youtubeReady })
      }
      if (section === 'clips') {
        const project = new URL(request.url).searchParams.get('project')
        if (project !== null && !uuid.test(project)) throw new SocialError('云剪项目编号无效。')
        const r = await pool.query(`SELECT id,title,short_title,approved_revision,manifest,
          (deliverables->>'videoMediaId')::text AS media_id FROM platform_video.projects
          WHERE tenant_id=$1 AND status='approved' AND approved_revision=revision
          AND (deliverables->>'videoMediaId') ~ '^[0-9]+$'
          ${project ? 'AND id=$2' : ''} ORDER BY updated_at DESC LIMIT 200`,project ? [tenant,project] : [tenant])
        const mediaIds = r.rows.map(row => Number(row.media_id)).filter(id => Number.isSafeInteger(id) && id > 0)
        const media = mediaIds.length ? await payload.find({collection:'media',depth:0,overrideAccess:false,user,
          limit:mediaIds.length,where:{and:[{id:{in:mediaIds}},{tenant:{equals:tenant}}]}}) : {docs:[]}
        const byId = new Map(media.docs.map(m => [m.id,m]))
        return reply({items:r.rows.filter(row => byId.has(Number(row.media_id))).map(({manifest,...row}) => ({
          ...row,ai_generated:hasAIShots(manifest),url:byId.get(Number(row.media_id))?.url,
        }))})
      }
      if (section === 'assets') {
        const r = await pool.query(`SELECT s.id,s.media_id,s.video_project_id,s.approved_revision,s.created_at,p.manifest
          FROM platform_social.assets s LEFT JOIN platform_video.projects p ON p.tenant_id=s.tenant_id AND p.id=s.video_project_id
          WHERE s.tenant_id=$1 AND s.deleted_at IS NULL ORDER BY s.created_at DESC`,[tenant])
        const ids = r.rows.map(row => Number(row.media_id))
        const media = ids.length ? await payload.find({ collection:'media', depth:0, overrideAccess:false, user,
          limit:ids.length, where:{ and:[{id:{in:ids}},{tenant:{equals:tenant}}] } }) : {docs:[]}
        const byId = new Map(media.docs.map(m => [m.id,m]))
        return reply({ items:r.rows.filter(row => byId.has(Number(row.media_id))).map(({manifest,...row}) => ({
          ...row, ai_generated:hasAIShots(manifest), filename:byId.get(Number(row.media_id))?.filename,
          url:byId.get(Number(row.media_id))?.url,
        })) })
      }
      if (section === 'plans') {
        const params = new URL(request.url).searchParams
        const cursor = pageCursor(params.get('cursor')), plan = params.get('plan')
        if (plan !== null && !uuid.test(plan)) throw new SocialError('计划编号无效。')
        const rows = await listSocialPlans(pool,tenant,cursor,201,plan ?? undefined)
        const last = rows[199]
        const nextCursor = rows.length > 200 && last ? nextPageCursor(last) : null
        return reply({ items:rows.slice(0,200).map(({cursor_at:_,...row}) => row),nextCursor })
      }
      if (section === 'history') {
        const target = new URL(request.url).searchParams.get('target')
        if (!target || !uuid.test(target)) throw new SocialError('记录编号无效。')
        return reply({items:await socialHistory(pool,tenant,target,!canEditSocial)})
      }
      if (section === 'records') {
        const params = new URL(request.url).searchParams
        const plan = params.get('plan'), platform = params.get('platform'), state = params.get('state')
        const from = params.get('from'), until = params.get('until')
        if ((plan && !uuid.test(plan)) || (platform && !['douyin','kuaishou','xiaohongshu','wechat','facebook','instagram','tiktok','youtube'].includes(platform)) ||
          (state && !['waiting','running','unknown','published','failed','cancelled'].includes(state)) ||
          (from && !Number.isFinite(Date.parse(from))) || (until && !Number.isFinite(Date.parse(until))))
          throw new SocialError('筛选条件无效。')
        const cursor = pageCursor(params.get('cursor'))
        const r = await pool.query(socialRecordsPageSQL,[tenant,plan,platform,state,from,until,Boolean(canEditSocial),cursor?.at ?? null,cursor?.id ?? null])
        const scopedReady = new Set(await scopedChannelsReadyTargets())
        const nextCursor = r.rows.length > 500 ? nextPageCursor(r.rows[499]) : null
        return reply({ items: r.rows.slice(0,500).map(({cursor_at:_,updated_at:__,...row}) => ({...row,scoped_channels_ready:row.platform === 'wechat' && scopedReady.has(row.id)})),nextCursor })
      }
      return reply({ message: '未知的社媒页面。' },400)
    }
    assertGeoWriteRequest(request)
    const body = await readGeoBody(request)
    if (body.action === 'start-youtube' || body.action === 'bind-youtube') {
      if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin')) throw new SocialError('需要管理员权限。',403)
      if (body.action === 'bind-youtube') {
        await bindYoutubeAccount(pool,tenant,user.id,String(body.channelId || ''))
        return reply({ok:true})
      }
      const origin = request.headers.get('origin') || new URL(request.url).origin
      return reply({url:await startYoutubeAuthorization(tenant,user.id,company,origin)})
    }
    if (body.action === 'start-meta' || body.action === 'bind-meta') {
      if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin')) throw new SocialError('需要管理员权限。',403)
      if (body.action === 'bind-meta') {
        await bindMetaAccount(pool,tenant,user.id,String(body.externalId || ''))
        return reply({ok:true})
      }
      if (body.platform !== 'facebook' && body.platform !== 'instagram') throw new SocialError('平台无效。')
      const origin = request.headers.get('origin') || process.env.NEXT_PUBLIC_SERVER_URL || new URL(request.url).origin
      return reply({url:await startMetaAuthorization(tenant,user.id,company,body.platform,origin)})
    }
    if (body.action === 'connect-sau') {
      if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin')) throw new SocialError('需要管理员权限。',403)
      const platform = body.platform
      if (platform !== 'douyin' && platform !== 'wechat' && !isDomesticPlatform(platform)) throw new SocialError('此平台尚未开放本地授权。')
      const setupIssues = await sauSetupIssues()
      if (setupIssues.length) throw new SocialError(setupIssues.join('；'),503)
      if (body.id) {
        const id = String(body.id)
        if (!uuid.test(id)) throw new SocialError('账号编号无效。')
        if (isDomesticPlatform(platform)) return reply(await manageDomesticAccount(pool,tenant,id,platform,'renew'))
        return reply(await (platform === 'douyin' ? manageDouyinAccount : manageChannelsAccount)(pool,tenant,id,'renew'))
      }
      const platformLabel = {douyin:'抖音',wechat:'视频号',kuaishou:'快手',xiaohongshu:'小红书'}[platform]
      const nickname = String(body.nickname || '').trim() || platformLabel + '待核实'
      if (nickname.length > 100) throw new SocialError('账号名称过长。')
      if (!process.env.SOCIAL_SAU_ROOT || !process.env.SOCIAL_SAU_STATE_ROOT)
        throw new SocialError('本地连接器尚未配置。',503)
      return reply(await connectSauAccount(pool,tenant,platform,nickname))
    }
    if (body.action === 'check-channels-draft') {
      if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin')) throw new SocialError('需要管理员权限。',403)
      const id = String(body.id || '')
      if (!uuid.test(id)) throw new SocialError('账号编号无效。')
      const account = await pool.query("SELECT credential_ref FROM platform_social.accounts WHERE tenant_id=$1 AND id=$2 AND platform='wechat' AND state<>'disabled'",[tenant,id])
      const ref = account.rows[0]?.credential_ref
      if (typeof ref !== 'string' || !uuid.test(ref)) throw new SocialError('视频号账号不可用。',409)
      const result = await runSauBridge({tenantId:tenant,accountId:ref,platform:'wechat',action:'draft-check'})
      return reply(result)
    }
    if (body.action === 'confirm-channels-identity') {
      if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin')) throw new SocialError('需要管理员权限。',403)
      const id = String(body.id || ''), externalId = String(body.externalId || '')
      if (!uuid.test(id) || !/^[A-Za-z0-9_.-]{1,100}$/.test(externalId)) throw new SocialError('账号身份无效。')
      return reply(await manageChannelsAccount(pool,tenant,id,'confirm',undefined,externalId))
    }
    if (body.action === 'confirm-domestic-identity') {
      if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin')) throw new SocialError('需要管理员权限。',403)
      const id = String(body.id || ''), externalId = String(body.externalId || ''), platform = body.platform
      if (!uuid.test(id) || !isDomesticPlatform(platform) || !/^[A-Za-z0-9_.-]{1,100}$/.test(externalId))
        throw new SocialError('账号身份无效。')
      return reply(await manageDomesticAccount(pool,tenant,id,platform,'confirm',undefined,externalId))
    }
    if (body.action === 'check-account') {
      if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin')) throw new SocialError('需要管理员权限。',403)
      const id = String(body.id || '')
      if (!uuid.test(id)) throw new SocialError('账号编号无效。')
      const result = await pool.query("SELECT platform,external_id,credential_ref FROM platform_social.accounts WHERE tenant_id=$1 AND id=$2 AND state<>'disabled'",[tenant,id])
      const account = result.rows[0]
      if (account?.platform === 'youtube') {
        const credential = await readYoutubeSecret<YoutubeCredential>(account.credential_ref)
        if (credential.tenantId !== tenant || credential.channelId !== account.external_id) throw new SocialError('频道身份不匹配。',409)
        try {
          const token = await refreshYoutubeToken(credential.refreshToken)
          const channel = await verifyYoutubeChannel(token,credential.channelId)
          await pool.query("UPDATE platform_social.accounts SET nickname=$4,state='connected',updated_at=now() WHERE tenant_id=$1 AND id=$2 AND credential_ref=$3",
            [tenant,id,account.credential_ref,channel.nickname])
          return reply({ok:true})
        } catch { throw new SocialError('YouTube 授权或频道身份无法核实，请重新授权。',409) }
      }
      if (account?.platform === 'wechat') return reply(await manageChannelsAccount(pool,tenant,id,'check'))
      if (account?.platform === 'douyin') return reply(await manageDouyinAccount(pool,tenant,id,'check'))
      if (isDomesticPlatform(account?.platform)) return reply(await manageDomesticAccount(pool,tenant,id,account.platform,'check'))
      if (!account || !['facebook','instagram'].includes(account.platform))
        throw new SocialError('此账号需要人工核实身份。',409)
      const credential = await readMetaSecret<MetaCredential>(account.credential_ref)
      if (credential.tenantId !== tenant || credential.platform !== account.platform || credential.externalId !== account.external_id)
        throw new SocialError('账号身份不匹配。',409)
      try { await checkMetaIdentity(credential) } catch (error) {
        if (error instanceof MetaAPIError && error.code === 190)
          await pool.query("UPDATE platform_social.accounts SET state='expired',updated_at=now() WHERE tenant_id=$1 AND id=$2 AND credential_ref=$3 AND state<>'disabled'",[tenant,id,account.credential_ref])
        throw new SocialError('账号授权或身份检查未通过，请重新授权或稍后重试。',409)
      }
      await pool.query("UPDATE platform_social.accounts SET state='connected',updated_at=now() WHERE tenant_id=$1 AND id=$2 AND credential_ref=$3 AND state<>'disabled'",[tenant,id,account.credential_ref])
      return reply({ok:true})
    }
    if (body.action === 'disconnect-account') {
      if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin')) throw new SocialError('需要管理员权限。',403)
      const id = String(body.id || '')
      if (!uuid.test(id)) throw new SocialError('账号编号无效。')
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const account = await client.query("SELECT id FROM platform_social.accounts WHERE tenant_id=$1 AND id=$2 AND state<>'disabled' FOR UPDATE",[tenant,id])
        if (!account.rowCount) throw new SocialError('账号不存在。',404)
        const active = await client.query(`SELECT t.id FROM platform_social.targets t
          JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
          WHERE t.tenant_id=$1 AND t.account_id=$2 AND
          (t.state IN ('running','unknown') OR (t.state='waiting' AND p.state IN ('draft','enabled','closed'))) LIMIT 1`,[tenant,id])
        if (active.rowCount) throw new SocialError('账号仍有未结束计划或待核实记录，请先处理。',409)
        await client.query("UPDATE platform_social.accounts SET state='disabled',updated_at=now() WHERE tenant_id=$1 AND id=$2",[tenant,id])
        await client.query('COMMIT')
      } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
      return reply({ ok:true })
    }
    if (body.action === 'register-asset') {
      const integrity = await pool.query("SELECT count(*)=2 AS ready FROM information_schema.columns WHERE table_schema='platform_social' AND table_name='assets' AND column_name IN ('file_sha256','file_bytes')")
      if (!integrity.rows[0]?.ready) throw new SocialError('视频版本校验尚未初始化，请联系管理员。',503)
      const mediaId = Number(body.mediaId)
      if (!Number.isSafeInteger(mediaId) || mediaId < 1) throw new SocialError('媒体编号无效。')
      const media = await payload.find({ collection:'media', depth:0, limit:1, overrideAccess:false, user,
        where:{ and:[{id:{equals:mediaId}},{tenant:{equals:tenant}}] } })
      if (!media.docs[0]?.mimeType?.startsWith('video/')) throw new SocialError('请选择当前公司的视频。',404)
      let projectId: string | null = null, revision: number | null = null
      if (body.projectId) {
        if (typeof body.projectId !== 'string' || !uuid.test(body.projectId)) throw new SocialError('云剪项目编号无效。')
        if (typeof body.approvedRevision !== 'number' || !Number.isSafeInteger(body.approvedRevision))
          throw new SocialError('请刷新后重新选择已审核的云剪成片。',409)
        projectId = body.projectId; revision = body.approvedRevision
      }
      const file = await resolveSocialVideo(String(media.docs[0].filename || '')).catch(() => {
        throw new SocialError('当前存储无法校验视频版本，请联系管理员。',503)
      })
      const digest = await socialFileHash(file.file)
      const id = await registerSocialAsset(pool,tenant,mediaId,projectId,revision,digest,file.bytes)
      return reply({ id },201)
    }
    if (body.action === 'check-domestic-video' || body.action === 'check-platform-video') {
      const accountIds = Array.isArray(body.accountIds) ? body.accountIds.map(String) : []
      const allPlatforms = body.action === 'check-platform-video'
      if (!accountIds.length || accountIds.length > (allPlatforms ? 7 : 4) || accountIds.some(id => !uuid.test(id)) ||
        new Set(accountIds).size !== accountIds.length) throw new SocialError('请选择有效的平台账号。')
      const accounts = await pool.query(`SELECT id,platform FROM platform_social.accounts
        WHERE tenant_id=$1 AND id=ANY($2::uuid[]) AND state='connected'
        AND platform IN (${allPlatforms ? "'douyin','wechat','kuaishou','xiaohongshu','facebook','instagram','youtube'" :
          "'douyin','wechat','kuaishou','xiaohongshu'"})`,[tenant,accountIds])
      if (accounts.rowCount !== accountIds.length) throw new SocialError('所选账号已变更，请刷新。',409)
      let mediaId:number
      const assetId = String(body.assetId || '')
      let asset:{media_id:number;file_bytes:string | number | null;file_sha256:string | null;video_project_id?:string | null} | undefined
      let projectAI = false
      if (assetId) {
        if (!uuid.test(assetId)) throw new SocialError('视频编号无效。')
        const result = await pool.query(`SELECT media_id,file_bytes,file_sha256,video_project_id FROM platform_social.assets
          WHERE tenant_id=$1 AND id=$2 AND deleted_at IS NULL`,[tenant,assetId])
        asset = result.rows[0]
        if (!asset) throw new SocialError('视频素材已不可用。',404)
        mediaId = Number(asset.media_id)
        projectAI = await projectHasAI(pool,tenant,asset.video_project_id)
      } else {
        const projectId = String(body.projectId || '')
        if (!uuid.test(projectId) || !Number.isSafeInteger(body.approvedRevision))
          throw new SocialError('请选择有效的已终审视频。')
        const project = await pool.query(`SELECT deliverables->>'videoMediaId' AS media_id,manifest
          FROM platform_video.projects WHERE tenant_id=$1 AND id=$2 AND status='approved'
          AND revision=approved_revision AND approved_revision=$3`,[tenant,projectId,body.approvedRevision])
        mediaId = Number(project.rows[0]?.media_id)
        projectAI = hasAIShots(project.rows[0]?.manifest)
      }
      if (!Number.isSafeInteger(mediaId) || mediaId < 1) throw new SocialError('视频已不可用，请重新选择。',409)
      const media = await payload.find({collection:'media',depth:0,overrideAccess:false,user,limit:1,
        where:{and:[{id:{equals:mediaId}},{tenant:{equals:tenant}}]}})
      if (!media.docs[0]?.mimeType?.startsWith('video/')) throw new SocialError('原视频已不可用。',404)
      const filename = String(media.docs[0].filename || '')
      const resolved = asset ? await verifyAssetVersion(filename,asset) : await resolveSocialVideo(filename)
      const probe = await probeSocialVideo(resolved.file)
      const caption = String(body.caption || '')
      validateSocialVideo(probe,[],caption)
      return reply({items:accounts.rows.map(a => ({id:a.id,platform:a.platform,
        issue:a.platform === 'instagram' && !metaMediaConfigured() ? 'Instagram 视频传输尚未配置，请联系管理员。'
          : socialVideoIssue(probe,a.platform,caption,body.aiGenerated === true || projectAI) || null}))})
    }
    if (body.action === 'create-plan') {
      const assetId = String(body.assetId || '')
      const accountIds = Array.isArray(body.accountIds) ? body.accountIds.map(String) : []
      if (!uuid.test(assetId) || !accountIds.length || accountIds.length > 8 || accountIds.some(id => !uuid.test(id)))
        throw new SocialError('请选择有效的视频和账号。')
      const asset = await pool.query('SELECT media_id,file_bytes,file_sha256,video_project_id FROM platform_social.assets WHERE tenant_id=$1 AND id=$2 AND deleted_at IS NULL',[tenant,assetId])
      const accounts = await pool.query("SELECT platform FROM platform_social.accounts WHERE tenant_id=$1 AND id=ANY($2::uuid[]) AND state='connected'",[tenant,accountIds])
      if (!asset.rowCount || accounts.rowCount !== accountIds.length) throw new SocialError('视频或账号已不可用。',409)
      const media = await payload.find({collection:'media',depth:0,overrideAccess:false,user,limit:1,
        where:{and:[{id:{equals:Number(asset.rows[0].media_id)}},{tenant:{equals:tenant}}]}})
      if (!media.docs[0]?.mimeType?.startsWith('video/')) throw new SocialError('原视频已不可用，请重新选择。',409)
      const resolved = await verifyAssetVersion(String(media.docs[0].filename || ''),asset.rows[0])
      const aiGenerated = body.aiGenerated === true || await projectHasAI(pool,tenant,asset.rows[0].video_project_id)
      const probe = await probeSocialVideo(resolved.file)
      const caption = String(body.caption || '')
      validateSocialVideo(probe,[],caption)
      const issues = accounts.rows.map(a => a.platform === 'instagram' && !metaMediaConfigured()
        ? 'Instagram 视频传输尚未配置，请联系管理员。'
        : socialVideoIssue(probe,a.platform,caption,aiGenerated))
      if (issues.every(Boolean)) throw new SocialError(issues.join('；'))
      if (body.confirmedDomesticSubmit === true && (body.confirmedDomestic !== true || !await domesticAutoSubmitReady()))
        throw new SocialError('快手和小红书自动提交服务未就绪，请刷新后重新确认。',409)
      const id = await createSocialPlan(pool, { tenantId:tenant,actorId:user.id,
        requestKey:String(body.requestKey || ''),name:String(body.name || ''),caption:String(body.caption || ''),
        assetId:String(body.assetId || ''),accountIds:Array.isArray(body.accountIds) ? body.accountIds.map(String) : [],
        publishAt:new Date(String(body.publishAt || '')),enabled:body.enabled === true,immediate:body.immediate === true,
        approveDouyin:body.confirmedDouyin === true && await douyinManualReady(),
        approveMeta:body.confirmedMeta === true && await metaManualReady(),
        approveChannels:body.confirmedChannels === true && await channelsManualReady(),
        approveDomestic:body.confirmedDomestic === true && await domesticManualReady(),
        approveDomesticSubmit:body.confirmedDomesticSubmit === true,
        approveYoutube:body.confirmedYoutube === true && await youtubeManualReady(),
        youtubeMadeForKids:typeof body.youtubeMadeForKids === 'boolean' ? body.youtubeMadeForKids : undefined,
        aiGenerated })
      return reply({ id },201)
    }
    const id = String(body.id || '')
    if (!uuid.test(id)) throw new SocialError('编号无效。')
    if (body.action === 'start-youtube-plan' || body.action === 'retry-youtube') {
      if (body.confirmed !== true || !await youtubeManualReady())
        throw new SocialError('请确认本次 YouTube 发布，并启用执行服务。',409)
      const result = await requestManualPlatform(pool,tenant,user.id,body.action === 'start-youtube-plan'
        ? {kind:'draft',planId:id} : {kind:'retry',targetId:id},'youtube')
      return reply({ok:true,...result})
    }
    if (body.action === 'start-domestic-target') {
      if (body.confirmed !== true || !await domesticManualReady())
        throw new SocialError('请确认本次辅助发布，并启用本地执行服务。',409)
      if (body.autoSubmit === true && !await domesticAutoSubmitReady()) throw new SocialError('自动提交服务未就绪，请刷新后重新确认。',409)
      const result = await requestManualPlatform(pool,tenant,user.id,{kind:'target',targetId:id,autoSubmit:body.autoSubmit === true},'domestic')
      return reply({ok:true,...result})
    }
    if (body.action === 'start-meta-target') {
      if (body.confirmed !== true || !await metaManualReady())
        throw new SocialError('请确认本次发布，并启用 Meta 执行服务。',409)
      const result = await requestManualPlatform(pool,tenant,user.id,{kind:'target',targetId:id},'meta')
      return reply({ok:true,...result})
    }
    if (body.action === 'start-domestic-plan' || body.action === 'retry-domestic') {
      if (body.confirmed !== true || !await domesticManualReady())
        throw new SocialError('请确认本次辅助发布，并启用本地执行服务。',409)
      if (body.autoSubmit === true && !await domesticAutoSubmitReady()) throw new SocialError('自动提交服务未就绪，请刷新后重新确认。',409)
      const result = await requestManualPlatform(pool,tenant,user.id,body.action === 'start-domestic-plan'
        ? {kind:'draft',planId:id,autoSubmit:body.autoSubmit === true} : {kind:'retry',targetId:id,autoSubmit:body.autoSubmit === true},'domestic')
      return reply({ok:true,...result})
    }
    if (body.action === 'start-channels-plan' || body.action === 'retry-channels') {
      const ready = await channelsManualReady() || (body.action === 'retry-channels' && (await scopedChannelsReadyTargets()).includes(id.toLowerCase()))
      if (body.confirmed !== true || !ready)
        throw new SocialError('请确认本次发布，并先启用本地视频号手动执行服务。',409)
      const result = await requestManualPlatform(pool,tenant,user.id,body.action === 'start-channels-plan'
        ? {kind:'draft',planId:id} : {kind:'retry',targetId:id,skipOptionalAiDeclaration:body.skipOptionalAiDeclaration === true},'channels')
      return reply({ok:true,...result})
    }
    if (body.action === 'start-meta-plan' || body.action === 'retry-meta') {
      if (body.confirmed !== true || !await metaManualReady())
        throw new SocialError('请确认本次发布，并先启用本地 Meta 手动执行服务。',409)
      const result = await requestManualPlatform(pool,tenant,user.id,body.action === 'start-meta-plan'
        ? {kind:'draft',planId:id} : {kind:'retry',targetId:id})
      return reply({ok:true,...result})
    }
    if (body.action === 'start-douyin-plan' || body.action === 'retry-douyin') {
      if (body.confirmed !== true || !await douyinManualReady())
        throw new SocialError('请确认本次发布，并先启用本地抖音手动执行服务。',409)
      const result = await requestManualDouyin(pool,tenant,user.id,body.action === 'start-douyin-plan'
        ? {kind:'draft',planId:id} : {kind:'retry',targetId:id})
      return reply({ok:true,...result})
    }
    if (body.action === 'enable' || body.action === 'close') {
      if (body.action === 'enable') {
        const manual = await pool.query(`SELECT 1 FROM platform_social.plans p
          JOIN platform_social.targets t ON t.tenant_id=p.tenant_id AND t.plan_id=p.id
          JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
          JOIN platform_social.events e ON e.tenant_id=t.tenant_id AND e.target_id=t.id
          WHERE p.tenant_id=$1 AND p.id=$2 AND p.state='draft' AND a.platform='douyin'
            AND (e.event='created_immediate' OR (e.event='created' AND p.publish_at<=now())) LIMIT 1`,[tenant,id])
        if (manual.rowCount) throw new SocialError('请在发布计划中确认抖音手动发布。',409)
      }
      const result = await setSocialPlanEnabled(pool,tenant,id,body.action === 'enable'); return reply({ ok:true,...result })
    }
    if (body.action === 'cancel-plan') {
      await cancelSocialPlan(pool,tenant,id); return reply({ ok:true })
    }
    if (body.action === 'reconcile') {
      await reconcileSocialTarget(pool,tenant,id,user.id); return reply({ok:true})
    }
    if (body.action === 'resume-instagram-container') {
      if (body.confirmed !== true || !await metaManualReady())
        throw new SocialError('请确认原作品，并先启用 Meta 手动执行服务。',409)
      return reply({ok:true,...await resumeInstagramContainer(pool,tenant,id,user.id)})
    }
    if (body.action === 'finish-youtube-cover') {
      if (body.confirmed !== true) throw new SocialError('请确认设置原作品的首帧封面。')
      await reconcileSocialTarget(pool,tenant,id,user.id,{confirmed:true,filename:async mediaId => {
        const media = await payload.find({collection:'media',depth:0,overrideAccess:false,user,limit:1,
          where:{and:[{id:{equals:mediaId}},{tenant:{equals:tenant}}]}})
        const filename = media.docs[0]?.filename
        if (!filename || !media.docs[0]?.mimeType?.startsWith('video/'))
          throw new SocialError('原视频不可访问，无法设置封面。',409)
        return filename
      }})
      return reply({ok:true})
    }
    if (body.action === 'finish-domestic-handoff') {
      if (body.confirmed !== true) throw new SocialError('请确认结束辅助窗口。')
      await finishDomesticHandoff(pool,tenant,id,user.id)
      return reply({ok:true})
    }
    if (body.action === 'inspect-douyin-result') {
      if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin'))
        throw new SocialError('需要管理员权限。',403)
      return reply({ok:true,message:await inspectDomesticResult(pool,tenant,id,'douyin')})
    }
    if (body.action === 'inspect-channels-result') {
      if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin'))
        throw new SocialError('需要管理员权限。',403)
      return reply({ok:true,message:await inspectChannelsResult(pool,tenant,id)})
    }
    if (body.action === 'inspect-xiaohongshu-result') {
      if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin'))
        throw new SocialError('需要管理员权限。',403)
      return reply({ok:true,...await inspectDomesticResultDetails(pool,tenant,id,'xiaohongshu')})
    }
    if (body.action === 'inspect-kuaishou-result') {
      if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin'))
        throw new SocialError('需要管理员权限。',403)
      return reply({ok:true,...await inspectDomesticResultDetails(pool,tenant,id,'kuaishou')})
    }
    if (body.action === 'resolve-douyin' || body.action === 'resolve-channels' || body.action === 'resolve-meta' || body.action === 'resolve-domestic' || body.action === 'resolve-youtube') {
      if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin'))
        throw new SocialError('需要管理员权限。',403)
      let platform:'douyin'|'wechat'|'facebook'|'instagram'|'kuaishou'|'xiaohongshu'|'youtube' = body.action === 'resolve-channels' ? 'wechat' : 'douyin'
      if (body.action === 'resolve-domestic') {
        const result = await pool.query(`SELECT a.platform FROM platform_social.targets t
          JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
          WHERE t.tenant_id=$1 AND t.id=$2 AND a.platform IN ('kuaishou','xiaohongshu')`,[tenant,id])
        if (!isDomesticPlatform(result.rows[0]?.platform)) throw new SocialError('记录不存在。',404)
        platform = result.rows[0].platform
      }
      if (body.action === 'resolve-youtube') platform = 'youtube'
      if (body.action === 'resolve-meta') {
        const result = await pool.query(`SELECT a.platform FROM platform_social.targets t
          JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
          WHERE t.tenant_id=$1 AND t.id=$2 AND a.platform IN ('facebook','instagram')`,[tenant,id])
        if (!result.rowCount) throw new SocialError('记录不存在。',404)
        platform = result.rows[0].platform
      }
      await resolveManualPublication(pool,tenant,id,user.id,body.outcome,body.url,body.confirmed,platform)
      return reply({ok:true})
    }
    if (body.action === 'retry') {
      throw new SocialError('请在发布记录中使用对应平台的单条补发确认。',409)
    }
    if (body.action === 'delete-asset') {
      if (!user.roles?.some(r => r === 'super-admin' || r === 'site-admin')) throw new SocialError('没有删除权限。',403)
      await deleteSocialAsset(pool,tenant,id); return reply({ ok:true })
    }
    return reply({ message:'未知操作。' },400)
  } catch (error) {
    if (error instanceof SocialError) return reply({ message:error.message },error.status)
    // Origin/body validators carry their own HTTP status. Never expose database or credential details.
    if (error && typeof error === 'object' && 'status' in error && typeof error.status === 'number' && error.status >= 400 && error.status < 500)
      return reply({ message:'请求未通过校验。' },error.status)
    return reply({ message:'社媒服务暂不可用，请检查数据初始化和服务状态。' },503)
  }
}
