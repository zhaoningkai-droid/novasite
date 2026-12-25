import type { Payload } from 'payload'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { createGeoPublishAuthorization } from '../geo/publish-authorization'
import { resolveSocialVideo, stageSocialVideo } from './media-file'
import { readMetaSecret, sealMetaContext } from './meta-vault'
import { publishMetaVideo, type MetaCredential } from './meta-client'
import type { SocialPublisher, SocialResult } from './scheduler'
import { approvalRoundSQL, matchesSocialApproval } from './approval'
import { runSauBridge, domesticConfirmedSubmitAllowed, domesticWorkbenchSubmitAllowed } from './sau-bridge'
import { hasManualDouyinRequest } from './manual-douyin'
import { hasManualPlatformRequest, manualSocialConfirmationActor, hasDomesticAutoSubmitConfirmation } from './manual-platform'
import { refreshYoutubeToken, verifyYoutubeChannel, uploadYoutubeVideo } from './youtube-client'
import { readYoutubeSecret } from './youtube-vault'
import type { YoutubeCredential } from './youtube-client'
import { channelsSendingEnabled, douyinSendingEnabled, domesticSendingEnabled, youtubeSendingEnabled } from './worker-status'
import { domesticHandoffFinishRequested } from './domestic-handoff'
import { isDomesticPlatform, type DomesticPlatform } from './domestic-account'
import { metaMediaConfigured, probeMetaMediaURL } from './meta-media-config'
import { probeSocialVideo, socialVideoIssue } from './video-preflight'
import { socialAccountSnapshot } from './plans'

const rejected = (reason:string):SocialResult => ({state:'failed',reason,definitelyNotSubmitted:true,retryable:false})
export function metaMediaURL(tenant:number,target:string,asset:string) {
  if (!metaMediaConfigured()) throw new Error('Instagram 视频传输尚未启用。')
  const origin = new URL(process.env.SOCIAL_META_MEDIA_ORIGIN!)
  const token = sealMetaContext({purpose:'social-video',tenant,target,asset,expires:Date.now()+1800000})
  return new URL('/api/social/media/' + token,origin).toString()
}
export function createSocialPublisher(payload:Payload, approvals?:ReadonlyMap<string,string>,
  sau:typeof runSauBridge = runSauBridge, manualDouyin = false, manualMeta = false, manualChannels = false, manualDomestic = false, manualYoutube = false):SocialPublisher {
  const pool = (payload.db as unknown as PostgresAdapter).pool
  const authorize = createGeoPublishAuthorization(payload)
  const notifyVerification = async (input:{tenantId:number;targetId:string;leaseOwner:string}, required:boolean, platform='抖音') => {
    const message = '等待本人在' + platform + '窗口完成安全验证'
    if (!required) {
      await pool.query(`UPDATE platform_social.targets SET error=NULL,updated_at=now()
        WHERE tenant_id=$1 AND id=$2 AND lease_owner=$3 AND state='running'
        AND error=$4`,[input.tenantId,input.targetId,input.leaseOwner,message])
      return
    }
    await pool.query(`WITH pending AS (
      UPDATE platform_social.targets SET error=$4,updated_at=now()
      WHERE tenant_id=$1 AND id=$2 AND lease_owner=$3 AND lease_until>clock_timestamp()
      AND state='running' RETURNING tenant_id,id
    ) INSERT INTO platform_social.events(tenant_id,target_id,event)
      SELECT tenant_id,id,'awaiting_verification' FROM pending`,[input.tenantId,input.targetId,input.leaseOwner,message])
  }
  return { async publish(input) {
    let staged:Awaited<ReturnType<typeof stageSocialVideo>> | undefined
    try {
    // All checks below happen before any platform submission.
    let file:string, credential:MetaCredential | undefined, publicVideoUrl:string | undefined
    let youtube:{accessToken:string;channelId:string;madeForKids:boolean}|undefined
    let metaAiGenerated = false
    let skipChannelsAiDeclaration = false
    let douyin:{accountId:string; externalId:string; aiGenerated:boolean} | undefined
    let channels:typeof douyin
    let domestic:{platform:DomesticPlatform;accountId:string;externalId:string;aiGenerated:boolean}|undefined
    let domesticAutoSubmit = false
    try {
      const r = await pool.query(`SELECT ${approvalRoundSQL} AS approval_round,p.actor_id,p.state,p.asset_id,p.caption,p.publish_at,a.platform,a.external_id,
        a.credential_ref,a.state AS account_state,s.media_id,s.file_sha256,s.file_bytes,s.deleted_at,
        EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id AND e.event='ai_declaration_confirmed') AS ai_declared,
        EXISTS(SELECT 1 FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
          AND e.event='channels_optional_ai_label_skipped' AND e.id>COALESCE((SELECT max(r.id) FROM platform_social.events r
            WHERE r.tenant_id=t.tenant_id AND r.target_id=t.id AND r.event='retry_requested'),0)) AS skip_channels_ai,
        (SELECT e.event FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
          AND e.event LIKE 'account_snapshot:%' ORDER BY e.id LIMIT 1) AS account_snapshot,
        (SELECT e.event FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
          AND e.event IN ('youtube_audience:children','youtube_audience:general') ORDER BY e.id DESC LIMIT 1) AS youtube_audience,
        s.video_project_id,s.approved_revision
        FROM platform_social.targets t JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
        JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
        JOIN platform_social.assets s ON s.tenant_id=p.tenant_id AND s.id=p.asset_id
        WHERE t.tenant_id=$1 AND t.id=$2 AND t.account_id=$3 AND t.state='running'`,
        [input.tenantId,input.targetId,input.accountId])
      const row = r.rows[0]
      skipChannelsAiDeclaration = row?.skip_channels_ai === true
      if (!row || row.state !== 'enabled' || row.account_state !== 'connected' || row.deleted_at ||
        row.asset_id !== input.assetId || row.caption !== input.caption) return rejected('计划或账号已变更')
      if (!row.account_snapshot) return rejected('旧计划缺少账号身份快照，请重新创建计划')
      if (row.account_snapshot !== socialAccountSnapshot(row.platform,row.external_id))
        return rejected('账号身份与创建计划时不一致，请重新创建计划')
      if (approvals && !matchesSocialApproval({approvalRound:row.approval_round,tenantId:input.tenantId,targetId:input.targetId,
        accountId:input.accountId,externalId:row.external_id,platform:row.platform,assetId:row.asset_id,
        fileSha256:row.file_sha256 || '',caption:row.caption,publishAt:row.publish_at},approvals.get(input.targetId)))
        return rejected('任务内容与已确认的联调内容不一致')
      const actor = await authorize(row.actor_id,input.tenantId)
      if (!actor) return rejected('创建人已无当前公司发布权限')
      const access = await payload.find({collection:'tenants',overrideAccess:false,user:actor,depth:0,limit:1,
        where:{id:{equals:input.tenantId}}})
      if (!access.docs.length) return rejected('创建人已无当前公司访问权限')
      if (!['facebook','instagram','douyin','wechat','youtube'].includes(row.platform) && !isDomesticPlatform(row.platform)) return rejected('该平台尚未完成发布适配')
      if (row.platform === 'douyin' && (!douyinSendingEnabled() || (!approvals && !manualDouyin) ||
         !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.credential_ref) || !/^[A-Za-z0-9_.-]+$/.test(row.external_id)))
        return rejected('抖音发布需要单次确认并启用本地执行')
      if (row.platform === 'wechat' && (!channelsSendingEnabled() || (!approvals && !manualChannels) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.credential_ref) ||
        !/^[A-Za-z0-9_.-]+$/.test(row.external_id)))
        return rejected('视频号发布需要单次确认并启用本地执行')
      if (!row.file_sha256 || !row.file_bytes) return rejected('视频缺少版本校验，请重新选择素材')
      const media = await payload.find({collection:'media',depth:0,overrideAccess:false,user:actor,limit:1,
        where:{and:[{id:{equals:Number(row.media_id)}},{tenant:{equals:input.tenantId}}]}})
      if (!media.docs[0]?.mimeType?.startsWith('video/')) return rejected('视频不可用')
      let aiGenerated = row.ai_declared === true
      if (row.video_project_id) {
        const clip = await pool.query(`SELECT manifest FROM platform_video.projects WHERE tenant_id=$1 AND id=$2
          AND approved_revision=$3 AND revision=$3 AND status='approved' AND deliverables->>'videoMediaId'=$4`,
          [input.tenantId,row.video_project_id,row.approved_revision,String(row.media_id)])
        if (!clip.rowCount) return rejected('云剪审批版本已变更')
        const shots = clip.rows[0]?.manifest?.shots
        aiGenerated = aiGenerated || Array.isArray(shots) && shots.some((shot: {aiImage?:unknown}) => Boolean(shot?.aiImage))
      }
      const resolved = await resolveSocialVideo(String(media.docs[0].filename || ''))
      if (resolved.bytes !== Number(row.file_bytes))
        return rejected('视频内容已变更，请重新创建计划')
      try { staged = await stageSocialVideo(resolved.file,Number(row.file_bytes),row.file_sha256) }
      catch { return rejected('视频内容已变更或无法准备，请重新选择素材') }
      file = staged.file
      const issue = socialVideoIssue(await probeSocialVideo(file),row.platform,input.caption,aiGenerated)
      if (issue) return rejected(issue)
      if (isDomesticPlatform(row.platform) && (approvals || !manualDomestic || !domesticSendingEnabled()))
        return rejected('此平台仅支持已确认的人工辅助发布')
      if (row.platform === 'instagram' && !metaMediaConfigured())
        return rejected('Instagram 视频传输尚未配置，请联系管理员。')
      if (row.platform === 'instagram') {
        try { publicVideoUrl = metaMediaURL(input.tenantId,input.targetId,input.assetId) }
        catch { return rejected('Instagram 视频传输尚未配置') }
        if (!await probeMetaMediaURL(publicVideoUrl,Number(row.file_bytes)))
          return rejected('Instagram 视频地址无法读取，请管理员检查 HTTPS 传输和分段访问。')
      }
      if (row.platform === 'youtube') {
        if (approvals || !manualYoutube || !youtubeSendingEnabled() ||
          !['youtube_audience:children','youtube_audience:general'].includes(row.youtube_audience))
          return rejected('YouTube 需要单次确认和儿童受众声明')
        const secret = await readYoutubeSecret<YoutubeCredential>(row.credential_ref)
        if (secret.tenantId !== input.tenantId || secret.channelId !== row.external_id)
          return rejected('YouTube 频道身份不匹配')
        const accessToken = await refreshYoutubeToken(secret.refreshToken)
        await verifyYoutubeChannel(accessToken,secret.channelId)
        youtube = {accessToken,channelId:secret.channelId,madeForKids:row.youtube_audience === 'youtube_audience:children'}
        metaAiGenerated = aiGenerated
      } else if (row.platform === 'douyin') {
        const identity = await sau({tenantId:input.tenantId,accountId:row.credential_ref,platform:'douyin',action:'identity',assisted:manualDouyin},
          required => notifyVerification(input,required))
          .catch(() => null)
        if (identity?.state === 'expired') return rejected('抖音登录已失效，请重新授权')
        if (identity?.state !== 'connected' || !identity.externalId)
          return rejected('未能读取抖音账号身份，请检查登录状态')
        if (identity.externalId !== row.external_id)
          return rejected('抖音登录账号与计划不一致')
        douyin = {accountId:row.credential_ref,externalId:row.external_id,aiGenerated}
      } else if (row.platform === 'wechat') {
        const identity = await sau({tenantId:input.tenantId,accountId:row.credential_ref,platform:'wechat',action:'identity'}).catch(() => null)
        if (identity?.state !== 'connected' || identity.externalId !== row.external_id)
          return rejected('视频号身份无法核实或与计划不一致')
        channels = {accountId:row.credential_ref,externalId:row.external_id,aiGenerated}
      } else if (isDomesticPlatform(row.platform)) {
        const identity = await sau({tenantId:input.tenantId,accountId:row.credential_ref,platform:row.platform,action:'identity'}).catch(() => null)
        if (identity?.state !== 'connected' || identity.externalId !== row.external_id)
          return rejected('国内平台账号身份无法核实或与计划不一致')
        domestic = {platform:row.platform,accountId:row.credential_ref,externalId:row.external_id,aiGenerated}
      } else {
        metaAiGenerated = aiGenerated
        credential = await readMetaSecret<MetaCredential>(row.credential_ref)
        if (credential.tenantId !== input.tenantId || credential.platform !== row.platform ||
          credential.externalId !== row.external_id) return rejected('账号身份不匹配')
      }
      // Serialize competing calls on the target. Re-read the approval round
      // after acquiring the lock so a committed intent cannot be replayed.
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        // Match the plan-then-target lock order used by close/cancel. A close
        // committed before this point must prevent a new platform submission.
        const planLock = await client.query(`SELECT p.state FROM platform_social.plans p
          JOIN platform_social.targets t ON t.tenant_id=p.tenant_id AND t.plan_id=p.id
          WHERE t.tenant_id=$1 AND t.id=$2 FOR UPDATE OF p`,[input.tenantId,input.targetId])
        if (planLock.rows[0]?.state !== 'enabled') throw new Error('Plan no longer enabled')
        const lock = await client.query(`SELECT id FROM platform_social.targets
          WHERE tenant_id=$1 AND id=$2 AND state='running' AND lease_owner=$3
          AND lease_until>now() FOR UPDATE`,[input.tenantId,input.targetId,input.leaseOwner])
        if (!lock.rowCount) throw new Error('Expired worker lease')
        if (row.platform === 'douyin' && !approvals &&
          (!manualDouyin || !douyinSendingEnabled() || !await hasManualDouyinRequest(client,input.tenantId,input.targetId)))
          throw new Error('Manual request missing or expired')
        if (youtube && !await hasManualPlatformRequest(client,input.tenantId,input.targetId,'youtube'))
          throw new Error('YouTube manual confirmation missing or expired')
        if (channels && !approvals &&
          !await hasManualPlatformRequest(client,input.tenantId,input.targetId,'channels'))
          throw new Error('Channels manual confirmation missing or expired')
        if (domestic && !await hasManualPlatformRequest(client,input.tenantId,input.targetId,'domestic'))
          throw new Error('Domestic manual confirmation missing or expired')
        if (credential && !approvals && (!manualMeta || process.env.SOCIAL_META_ALLOW_PUBLISH !== 'true' ||
          !await hasManualPlatformRequest(client,input.tenantId,input.targetId)))
          throw new Error('Meta manual confirmation missing or expired')
        let intentActor = row.actor_id
        if (!approvals) {
          const confirmerId = await manualSocialConfirmationActor(client,input.tenantId,input.targetId,row.platform)
          const confirmer = confirmerId && (confirmerId === row.actor_id ? actor : await authorize(confirmerId,input.tenantId))
          if (!confirmer) throw new Error('Confirmation permission revoked')
          if (confirmerId !== row.actor_id) {
            const access = await payload.find({collection:'tenants',overrideAccess:false,user:confirmer,depth:0,limit:1,
              where:{id:{equals:input.tenantId}}})
            if (!access.docs.length) throw new Error('Confirmation permission revoked')
          }
          intentActor = confirmerId
          if (domestic && await hasDomesticAutoSubmitConfirmation(client,input.tenantId,input.targetId,intentActor)) {
            if (!domesticWorkbenchSubmitAllowed()) throw new Error('Domestic automatic submission disabled')
            domesticAutoSubmit = true
          }
        }
        const recorded = await client.query(`INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event)
          SELECT t.tenant_id,t.id,$3,'submit_intent' FROM platform_social.targets t
          WHERE t.tenant_id=$1 AND t.id=$2 AND t.lease_until>clock_timestamp()
          AND ${approvalRoundSQL}=$4`,[input.tenantId,input.targetId,intentActor,row.approval_round])
        if (!recorded.rowCount) throw new Error('Approval already consumed')
        await client.query('COMMIT')
      } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
    } catch (error) { return rejected(error instanceof Error && error.message === 'Confirmation permission revoked'
      ? '确认人已无当前公司发布权限，请重新确认' : error instanceof Error && error.message === 'Plan no longer enabled'
        ? '计划已关闭，本次尚未提交平台' : '发布前检查失败，请检查账号和视频配置') }
    if (youtube) {
      const result = await uploadYoutubeVideo({...youtube,file,caption:input.caption,aiGenerated:metaAiGenerated})
      if (result.state === 'failed') return rejected(result.reason)
      return result
    }
    if (domestic) {
      const label = domestic.platform === 'kuaishou' ? '快手' : '小红书'
      try {
        const result = await sau({tenantId:input.tenantId,accountId:domestic.accountId,platform:domestic.platform,
          action:'publish',file,caption:input.caption,expectedExternalId:domestic.externalId,assisted:true,aiGenerated:domestic.aiGenerated,
          ...(domesticAutoSubmit ? {workbenchConfirmedTargetId:input.targetId,publicVisibilityRequested:true} :
            domesticConfirmedSubmitAllowed(input.targetId) ? {confirmedTargetId:input.targetId,publicVisibilityRequested:true} : {})},
          required => notifyVerification(input,required,label), async stage => {
            await pool.query(`UPDATE platform_social.targets SET error=$4,updated_at=now()
              WHERE tenant_id=$1 AND id=$2 AND lease_owner=$3 AND state='running' AND lease_until>clock_timestamp()`,
              [input.tenantId,input.targetId,input.leaseOwner,stage])
          }, () => domesticHandoffFinishRequested(pool,input.tenantId,input.targetId,input.leaseOwner))
        if (result.state === 'failed' && result.definitelyNotSubmitted === true)
          return rejected(typeof result.reason === 'string' ? result.reason : '辅助发布准备失败')
        if (result.state === 'published' && result.platformAck === true && result.publicVisibilityConfirmed === true)
          return {state:'published'}
        if (result.state === 'unknown' && typeof result.reason === 'string')
          return {state:'unknown',reason:result.reason.slice(0,200)}
      } catch { /* The operator may already have submitted in the platform window. */ }
      return {state:'unknown',reason:label + '辅助发布结果待核实，请检查作品管理，勿重复发布'}
    }
    if (channels) {
      try {
        const result = await sau({tenantId:input.tenantId,accountId:channels.accountId,platform:'wechat',
          action:'publish',file,caption:input.caption,expectedExternalId:channels.externalId,aiGenerated:channels.aiGenerated,
          skipOptionalAiDeclaration:skipChannelsAiDeclaration,publicVisibilityRequested:true},
          required => notifyVerification(input,required,'视频号'), async stage => {
            await pool.query(`UPDATE platform_social.targets SET error=$4,updated_at=now()
              WHERE tenant_id=$1 AND id=$2 AND lease_owner=$3 AND state='running'
              AND lease_until>clock_timestamp()`,[input.tenantId,input.targetId,input.leaseOwner,stage])
          })
        if (result.state === 'failed' && result.definitelyNotSubmitted === true)
          return rejected(typeof result.reason === 'string' ? result.reason : '视频号提交前检查失败')
        if (result.state === 'published' && result.platformAck === true && result.visibilityVerified === true)
          return {state:'published'}
        if (result.state === 'unknown' && typeof result.reason === 'string')
          return {state:'unknown',reason:result.reason.slice(0,200)}
      } catch { /* A submit may have reached the platform. */ }
      return {state:'unknown',reason:'视频号提交结果待核实，请到作品管理确认，勿重复发布'}
    }
    if (douyin) {
      try {
        const result = await sau({tenantId:input.tenantId,accountId:douyin.accountId,platform:'douyin',
          action:'publish',file,caption:input.caption,expectedExternalId:douyin.externalId,aiGenerated:douyin.aiGenerated,assisted:manualDouyin}, required => notifyVerification(input,required), async stage => {
          await pool.query(`UPDATE platform_social.targets SET error=$4,updated_at=now()
            WHERE tenant_id=$1 AND id=$2 AND lease_owner=$3 AND state='running'
            AND lease_until>clock_timestamp()`,[input.tenantId,input.targetId,input.leaseOwner,stage])
        })
        if (result.state === 'failed' && result.definitelyNotSubmitted === true)
          return rejected(typeof result.reason === 'string' ? result.reason : '抖音提交前检查失败')
        if (result.state === 'unknown' && typeof result.reason === 'string')
          return {state:'unknown',reason:result.reason.slice(0,200)}
      } catch { /* Submission may have reached the platform. */ }
      return {state:'unknown',reason:'抖音提交结果待核实，请到作品管理确认，勿重复发布'}
    }
    if (!credential) return rejected('账号授权不可用')
    return await publishMetaVideo({credential,file,caption:input.caption,publicVideoUrl,aiGenerated:metaAiGenerated})
    } finally {
      if (staged) await staged.cleanup().catch(() => console.warn('无法清理社媒临时视频。'))
    }
  } }
}
