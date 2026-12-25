import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { SocialError, socialAccountSnapshot } from './plans'
import { readYoutubeSecret } from './youtube-vault'
import { refreshYoutubeToken, verifyYoutubeChannel, inspectYoutubeVideo, finishYoutubeCover, type YoutubeCredential } from './youtube-client'
import { verifyAssetVersion } from './asset-version'
import { stageSocialVideo } from './media-file'
import { youtubeSendingEnabled } from './worker-status'
import { readMetaSecret } from './meta-vault'
import { inspectInstagramContainer, instagramContainerPending, verifyMetaPublication, type MetaCredential } from './meta-client'

/** Canonical creator work links may include platform query parameters. */
export function domesticWorkURL(platform:'kuaishou'|'xiaohongshu', value:string):string | null {
  if (value.length > 2048) return null
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return null
    const valid = platform === 'kuaishou'
      ? parsed.hostname === 'www.kuaishou.com' && /^\/short-video\/[A-Za-z0-9_-]+\/?$/.test(parsed.pathname)
      : parsed.hostname === 'www.xiaohongshu.com' && /^\/(?:explore|discovery\/item)\/[A-Za-z0-9_-]+\/?$/.test(parsed.pathname)
    if (!valid) return null
    parsed.hash = ''
    return parsed.toString()
  } catch { return null }
}

/** Record an administrator's explicit review of the Douyin works page. */
export async function resolveManualPublication(pool:PostgresAdapter['pool'],tenant:number,id:string,actor:number,
  outcome:unknown,url:unknown,confirmed:unknown,platform:'douyin'|'wechat'|'facebook'|'instagram'|'kuaishou'|'xiaohongshu'|'youtube'='douyin') {
  if (confirmed !== true || !['published','not-published'].includes(String(outcome)))
    throw new SocialError('请先核对平台作品和审核状态。')
  let workUrl:string | null = null
  if (outcome === 'published' && url != null && url !== '') {
    if (typeof url !== 'string') throw new SocialError('请输入有效的作品链接。')
    let valid = platform === 'douyin' && /^https:\/\/www\.douyin\.com\/video\/\d+\/?$/.test(url)
    if (platform === 'kuaishou' || platform === 'xiaohongshu') valid = Boolean(domesticWorkURL(platform,url))
    if (platform === 'youtube') {
      try {
        const parsed = new URL(url)
        valid = parsed.protocol === 'https:' && !parsed.username && !parsed.password && !parsed.port &&
          parsed.hostname === 'www.youtube.com' && parsed.pathname === '/watch' &&
          /^[A-Za-z0-9_-]{11}$/.test(parsed.searchParams.get('v') || '')
      } catch { valid = false }
    }
    if (platform === 'wechat') {
      try {
        const parsed = new URL(url)
        valid = parsed.protocol === 'https:' && !parsed.username && !parsed.password && !parsed.port &&
          ['weixin.qq.com','channels.weixin.qq.com'].includes(parsed.hostname) && parsed.pathname !== '/'
      } catch { valid = false }
    }
    if (platform === 'facebook' || platform === 'instagram') {
      try {
        const parsed = new URL(url)
        const host = parsed.hostname
        const facebook = ['facebook.com','www.facebook.com','fb.watch'].includes(host) &&
          (/^\/(?:reel|videos|posts)\/[^/]+\/?$/.test(parsed.pathname) ||
            /^\/[^/]+\/(?:videos|posts)\/[^/]+\/?$/.test(parsed.pathname) ||
            (parsed.pathname === '/watch/' && /^\d+$/.test(parsed.searchParams.get('v') || '')) ||
            (host === 'fb.watch' && /^\/[^/]+\/?$/.test(parsed.pathname)))
        const instagram = ['instagram.com','www.instagram.com'].includes(host) &&
          /^\/(?:reel|p)\/[A-Za-z0-9_-]+\/?$/.test(parsed.pathname)
        valid = parsed.protocol === 'https:' && !parsed.username && !parsed.password && !parsed.port &&
          (platform === 'facebook' ? facebook : instagram)
      } catch { valid = false }
    }
    if (!valid) throw new SocialError('请输入对应平台作品的完整链接。')
    workUrl = platform === 'kuaishou' || platform === 'xiaohongshu' ? domesticWorkURL(platform,url) : url
  }
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const locked = await client.query(`SELECT t.plan_id FROM platform_social.targets t
      JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
      JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
      WHERE t.tenant_id=$1 AND t.id=$2 AND t.state='unknown' AND a.platform=$3
      FOR UPDATE OF p,t`,[tenant,id,platform])
    if (!locked.rowCount) throw new SocialError('记录已变更或无法人工核实。',409)
    await client.query(`UPDATE platform_social.targets SET state=$3,work_url=$4,error=$5,updated_at=now()
      WHERE tenant_id=$1 AND id=$2`,[tenant,id,outcome === 'published' ? 'published' : 'failed',
      workUrl,outcome === 'published' ? null : '人工核实未发布，可手动补发'])
    await client.query('INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,$4)',
      [tenant,id,actor,outcome === 'published' ? 'manual_verified_published' : 'manual_verified_not_published'])
    await client.query(`UPDATE platform_social.plans p SET state='completed' WHERE p.tenant_id=$1 AND p.id=$2
      AND p.state='enabled' AND NOT EXISTS(SELECT 1 FROM platform_social.targets t
      WHERE t.tenant_id=p.tenant_id AND t.plan_id=p.id AND t.state IN ('waiting','running','unknown'))`,
      [tenant,locked.rows[0].plan_id])
    await client.query('COMMIT')
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}

export const resolveManualDouyin = resolveManualPublication

export async function reconcileSocialTarget(pool:PostgresAdapter['pool'],tenant:number,id:string,actor:number,
  cover?:{confirmed:true; filename:(mediaId:number)=>Promise<string>}) {
  const r = await pool.query(`SELECT t.external_job,t.error,t.account_id,a.platform,a.external_id,a.credential_ref,
    s.media_id,s.file_bytes,s.file_sha256,
    (SELECT e.event FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
      AND e.event LIKE 'account_snapshot:%' ORDER BY e.id LIMIT 1) AS account_snapshot
    FROM platform_social.targets t JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
    JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
    JOIN platform_social.assets s ON s.tenant_id=p.tenant_id AND s.id=p.asset_id
    WHERE t.tenant_id=$1 AND t.id=$2 AND t.state='unknown' AND a.state='connected'`,[tenant,id])
  const row = r.rows[0]
  if (cover && (!cover.confirmed || row?.platform !== 'youtube' || !youtubeSendingEnabled()))
    throw new SocialError('此记录不能设置 YouTube 封面，请检查发布设置和记录状态。',409)
  if (!row?.external_job || !['facebook','instagram','youtube'].includes(row.platform))
    throw new SocialError('缺少平台任务编号，请到平台作品管理页人工核实。',409)
  if (row.account_snapshot !== socialAccountSnapshot(row.platform,row.external_id))
    throw new SocialError('原账号身份无法核实，请到原账号作品管理页人工核实。',409)
  let result:{state:string;url?:string}
  if (row.platform === 'youtube') {
    if (!cover)
      throw new SocialError('请使用「核实并设置首帧封面」完成原作品，勿重复上传。',409)
    const secret = await readYoutubeSecret<YoutubeCredential>(row.credential_ref)
    if (secret.tenantId !== tenant || secret.channelId !== row.external_id) throw new SocialError('频道身份不匹配。',409)
    try {
      const token = await refreshYoutubeToken(secret.refreshToken)
      await verifyYoutubeChannel(token,secret.channelId)
      const status = await inspectYoutubeVideo(token,row.external_job,secret.channelId)
      if (status?.privacy !== 'public' || status.upload !== 'processed' || status.processing !== 'succeeded')
        throw new SocialError('YouTube 尚未确认公开且处理完成，请稍后核实，勿重复上传。',409)
      if (cover) {
        const filename = await cover.filename(Number(row.media_id))
        const source = await verifyAssetVersion(filename,row)
        const staged = await stageSocialVideo(source.file,source.bytes,row.file_sha256)
        try {
          result = await finishYoutubeCover({accessToken:token,channelId:secret.channelId,videoId:row.external_job,file:staged.file})
        } finally { await staged.cleanup() }
      } else result = {state:'published',url:'https://www.youtube.com/watch?v='+row.external_job}
    } catch (error) {
      if (error instanceof SocialError) throw error
      throw new SocialError(cover ? '无法核实作品或设置首帧封面，请检查频道授权和原视频，勿重复上传。'
        : '无法核实 YouTube 作品，请到频道核实，勿重复上传。',409)
    }
  } else {
    const credential = await readMetaSecret<MetaCredential>(row.credential_ref)
    if (credential.tenantId !== tenant || credential.platform !== row.platform || credential.externalId !== row.external_id)
      throw new SocialError('账号身份不匹配。',409)
    if (row.platform === 'instagram' && row.error === instagramContainerPending) {
      let status:string
      try { status = await inspectInstagramContainer(credential,row.external_job) }
      catch { throw new SocialError('无法读取 Instagram 视频容器状态，请检查授权并到平台核实。',409) }
      const message = status === 'FINISHED'
        ? '视频容器已处理完成，尚无发表回执。请先到 Instagram 核实，勿重复发布。'
        : status === 'IN_PROGRESS' ? 'Instagram 仍在处理视频，请稍后核实。'
        : status === 'ERROR' || status === 'EXPIRED' ? 'Instagram 视频容器处理失败或已过期，请先到平台核实。'
        : 'Instagram 容器状态无法确认作品是否发表，请到平台核实。'
      throw new SocialError(message,409)
    }
    result = await verifyMetaPublication(credential,row.external_job)
    if (result.state !== 'published') throw new SocialError('平台尚未确认作品状态，请稍后核实。',409)
  }
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(`SELECT p.id FROM platform_social.plans p JOIN platform_social.targets t
      ON t.tenant_id=p.tenant_id AND t.plan_id=p.id WHERE t.tenant_id=$1 AND t.id=$2 FOR UPDATE OF p`,[tenant,id])
    const changed = await client.query(`UPDATE platform_social.targets SET state='published',work_url=$3,error=NULL,updated_at=now()
      WHERE tenant_id=$1 AND id=$2 AND state='unknown' AND external_job=$4 AND account_id=$5 RETURNING plan_id`,
      [tenant,id,result.url || null,row.external_job,row.account_id])
    if (!changed.rowCount) throw new SocialError('记录已变更，请刷新。',409)
    await client.query("INSERT INTO platform_social.events(tenant_id,target_id,actor_id,event) VALUES($1,$2,$3,'verified')",[tenant,id,actor])
    await client.query(`UPDATE platform_social.plans p SET state='completed' WHERE p.tenant_id=$1 AND p.id=$2
      AND p.state='enabled' AND NOT EXISTS(SELECT 1 FROM platform_social.targets t WHERE t.tenant_id=p.tenant_id
      AND t.plan_id=p.id AND t.state IN ('waiting','running','unknown'))`,[tenant,changed.rows[0].plan_id])
    await client.query('COMMIT')
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}
