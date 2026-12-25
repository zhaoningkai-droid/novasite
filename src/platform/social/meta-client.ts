import { openAsBlob } from 'node:fs'
import { stat } from 'node:fs/promises'
import type { SocialResult } from './scheduler'
import { probeSocialVideo, validateSocialVideo } from './video-preflight'

type Fetch = typeof fetch
export const instagramContainerPending = '视频容器尚未处理完成，请核实后继续'
export class MetaAPIError extends Error {
  constructor(public code?:number) { super('Meta 请求失败，请检查授权和平台状态。') }
}
export type MetaChoice = { platform:'facebook'|'instagram'; externalId:string; pageId:string; nickname:string; token:string }
export type MetaCredential = MetaChoice & { tenantId:number }

function id(value:unknown): string {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) throw new Error('Meta 返回的账号编号无效。')
  return value
}
function version() {
  const value = process.env.SOCIAL_META_API_VERSION || ''
  if (!/^v\d+\.\d+$/.test(value)) throw new Error('Meta API 版本未配置。')
  return value
}
async function graph(path:string, token:string, options:RequestInit = {}, fetcher:Fetch = fetch) {
  const headers = new Headers(options.headers)
  headers.set('Authorization','Bearer ' + token)
  const response = await fetcher('https://graph.facebook.com/' + version() + '/' + path,{
    ...options,headers,redirect:'error',signal:AbortSignal.timeout(120000),cache:'no-store',
  })
  const body = await response.json() as Record<string,unknown>
  if (!response.ok || body.error) {
    const error = body.error as {code?:number} | undefined
    throw new MetaAPIError(error?.code)
  }
  return body
}
export async function exchangeMetaCode(code:string, redirect:string, fetcher:Fetch = fetch) {
  const params = new URLSearchParams({client_id:process.env.SOCIAL_META_APP_ID || '',
    client_secret:process.env.SOCIAL_META_APP_SECRET || '',redirect_uri:redirect,code})
  const response = await fetcher('https://graph.facebook.com/' + version() + '/oauth/access_token',{
    method:'POST',body:params,redirect:'error',signal:AbortSignal.timeout(30000),
  })
  const body = await response.json() as {access_token?:string; error?:unknown}
  if (!response.ok || body.error || !body.access_token) throw new Error('Meta 授权兑换失败。')
  return body.access_token
}
/** Obtain page credentials from a long-lived user token during server-side login. */
export async function exchangeMetaLongLivedToken(userToken:string, fetcher:Fetch = fetch) {
  if (!userToken || !process.env.SOCIAL_META_APP_ID || !process.env.SOCIAL_META_APP_SECRET)
    throw new Error('Meta 长期授权配置不完整。')
  const query = new URLSearchParams({grant_type:'fb_exchange_token',client_id:process.env.SOCIAL_META_APP_ID,
    client_secret:process.env.SOCIAL_META_APP_SECRET,fb_exchange_token:userToken})
  try {
    const response = await fetcher('https://graph.facebook.com/' + version() + '/oauth/access_token?' + query,{
      method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000),
    })
    const body = await response.json() as {access_token?:string;error?:unknown}
    if (!response.ok || body.error || typeof body.access_token !== 'string' || !body.access_token)
      throw new Error('exchange failed')
    return body.access_token
  } catch { throw new Error('Meta 长期授权兑换失败，请重新授权。') }
}
/** Only pages with content creation permission are offered. Never follow a URL supplied by the API. */
export async function listMetaChoices(token:string, fetcher:Fetch = fetch, platform?:'facebook'|'instagram'): Promise<MetaChoice[]> {
  const choices:MetaChoice[] = []
  let cursor = ''
  for (let page = 0; page < 20; page++) {
    const fields = 'id,name,access_token,tasks' + (platform === 'facebook' ? '' : ',instagram_business_account{id,username}')
    const query = new URLSearchParams({fields,limit:'100'})
    if (cursor) query.set('after',cursor)
    const body = await graph('me/accounts?' + query,token,{},fetcher)
    if (!Array.isArray(body.data)) throw new Error('Meta 账号列表无效。')
    for (const p of body.data as Array<{id:string;name:string;access_token:string;tasks?:string[];instagram_business_account?:{id:string;username?:string}}>) {
      if (!p.access_token || !p.tasks?.some(task => ['CREATE_CONTENT','PROFILE_PLUS_CREATE_CONTENT'].includes(task))) continue
      const pageId = id(p.id)
      choices.push({platform:'facebook',externalId:pageId,pageId,nickname:p.name,token:p.access_token})
      if (p.instagram_business_account?.id) {
        const externalId = id(p.instagram_business_account.id)
        const username = p.instagram_business_account.username
        choices.push({platform:'instagram',externalId,pageId,
          nickname:typeof username === 'string' && /^[a-zA-Z0-9._]{1,30}$/.test(username) ? '@' + username : 'Instagram · ' + externalId,
          token:p.access_token})
      }
    }
    const paging = body.paging as {next?:string; cursors?:{after?:string}} | undefined
    if (!paging?.next || !paging.cursors?.after || paging.cursors.after === cursor) return choices
    cursor = paging.cursors.after
  }
  throw new Error('Meta 账号数量超出本次读取限制。')
}
export async function checkMetaIdentity(credential:MetaCredential, fetcher:Fetch = fetch) {
  const pageId = id(credential.pageId), externalId = id(credential.externalId)
  const fields = credential.platform === 'facebook' ? 'id' : 'id,instagram_business_account'
  const body = await graph(pageId + '?fields=' + fields,credential.token,{},fetcher)
  const ig = body.instagram_business_account as {id?:string} | undefined
  if (body.id !== pageId || (credential.platform === 'facebook' ? externalId !== pageId : ig?.id !== externalId))
    throw new Error('Meta 账号身份已变更。')
}
export async function publishMetaVideo(input:{
  credential:MetaCredential; file:string; caption:string; publicVideoUrl?:string; aiGenerated?:boolean
}, fetcher:Fetch = fetch): Promise<SocialResult> {
  // No network request is made unless the deployment explicitly enables sending.
  if (process.env.SOCIAL_META_ALLOW_PUBLISH !== 'true')
    return {state:'failed',reason:'真实发布尚未启用',definitelyNotSubmitted:true,retryable:false}
  const c = input.credential
  if (c.platform === 'facebook' && input.aiGenerated) {
    try { validateSocialVideo(await probeSocialVideo(input.file),['facebook'],input.caption,true) }
    catch (error) { return {state:'failed',reason:error instanceof Error ? error.message : 'Facebook 视频预检失败',
      definitelyNotSubmitted:true,retryable:false} }
  }
  try { await checkMetaIdentity(c,fetcher) }
  catch { return {state:'failed',reason:'账号身份或授权检查失败',definitelyNotSubmitted:true,retryable:false} }
  let externalJob:string | undefined
  try {
    if (c.platform === 'facebook' && input.aiGenerated) {
      const start = await graph(id(c.externalId) + '/video_reels',c.token,{method:'POST',
        body:new URLSearchParams({upload_phase:'start'})},fetcher)
      externalJob = id(start.video_id)
      const file = await stat(input.file)
      const upload = await fetcher('https://rupload.facebook.com/video-upload/' + version() + '/' + externalJob,{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(300000),
        headers:{Authorization:'OAuth ' + c.token,offset:'0',file_size:String(file.size),'Content-Type':'application/octet-stream',
          'User-Agent':'NovaSite/1.0'},
        body:await openAsBlob(input.file),
      })
      const uploaded = await upload.json() as {success?:boolean}
      if (!upload.ok || uploaded.success !== true) throw new Error('视频上传结果不明确')
      const finished = await graph(id(c.externalId) + '/video_reels',c.token,{method:'POST',body:new URLSearchParams({
        upload_phase:'finish',video_id:externalJob,video_state:'PUBLISHED',description:input.caption,is_ai_generated:'true',
      })},fetcher)
      if (finished.success !== true && !finished.post_id) throw new Error('发表结果不明确')
    } else if (c.platform === 'facebook') {
      const form = new FormData()
      form.set('source',await openAsBlob(input.file),'video.mp4')
      form.set('description',input.caption)
      form.set('published','true')
      form.set('secret','false')
      form.set('reference_only','false')
      const response = await graph(id(c.externalId) + '/videos',c.token,{method:'POST',body:form},fetcher)
      externalJob = id(response.id)
    } else {
      const url = new URL(input.publicVideoUrl || '')
      if (url.protocol !== 'https:') return {state:'failed',reason:'Instagram 需要可访问的 HTTPS 视频地址',definitelyNotSubmitted:true,retryable:false}
      // Ask Instagram to generate the thumbnail from the start of the video.
      const form = new URLSearchParams({media_type:'REELS',video_url:url.toString(),caption:input.caption,thumb_offset:'0'})
      if (input.aiGenerated) form.set('is_ai_generated','true')
      const created = await graph(id(c.externalId) + '/media',c.token,{method:'POST',body:form},fetcher)
      externalJob = id(created.id)
      let status:Record<string,unknown> = {}
      for (let attempt = 0; attempt < 5; attempt++) {
        status = await graph(externalJob + '?fields=status_code',c.token,{},fetcher)
        if (status.status_code === 'FINISHED' || status.status_code === 'ERROR' || status.status_code === 'EXPIRED') break
        if (status.status_code === 'PUBLISHED') break
        if (attempt < 4) await new Promise(resolve => setTimeout(resolve,60000))
      }
      if (status.status_code === 'ERROR' || status.status_code === 'EXPIRED')
        return {state:'failed',reason:'Instagram 视频处理失败或已过期，尚未请求发布，请检查视频后重新确认',definitelyNotSubmitted:true,retryable:false}
      if (status.status_code !== 'FINISHED') return {state:'unknown',externalJob,reason:instagramContainerPending}
      const published = await graph(id(c.externalId) + '/media_publish',c.token,{method:'POST',
        body:new URLSearchParams({creation_id:externalJob})},fetcher)
      externalJob = id(published.id)
    }
    // An upload ID alone does not prove public visibility or completed processing.
    let result = await verifyMetaPublication(c,externalJob,fetcher)
    // Poll only an explicitly processing Facebook video. Never repeat the upload or publish.
    if (c.platform === 'facebook') {
      for (let attempt = 0; attempt < 8 && result.state === 'unknown' && result.reason === 'Facebook 视频仍在处理或发布'; attempt++) {
        await new Promise(resolve => setTimeout(resolve,15000))
        result = await verifyMetaPublication(c,externalJob,fetcher)
      }
    }
    return result
  } catch {
    return {state:'unknown',externalJob,reason:'平台请求结果不确定，请先核实作品'}
  }
}

/** Read a known Instagram container without publishing it. Container IDs and
 * published media IDs are different, so this cannot prove a work was posted. */
export async function inspectInstagramContainer(credential:MetaCredential,container:string,fetcher:Fetch = fetch) {
  if (credential.platform !== 'instagram') throw new Error('账号类型不匹配。')
  await checkMetaIdentity(credential,fetcher)
  const body = await graph(id(container) + '?fields=status_code',credential.token,{},fetcher)
  return typeof body.status_code === 'string' ? body.status_code : 'UNKNOWN'
}

/** Finalize an existing, verified container. The caller must persist a single-use intent first. */
export async function publishInstagramContainer(credential:MetaCredential,container:string,fetcher:Fetch = fetch) {
  if (process.env.SOCIAL_META_ALLOW_PUBLISH !== 'true' || credential.platform !== 'instagram')
    throw new Error('Instagram 发表未启用。')
  if (await inspectInstagramContainer(credential,container,fetcher) !== 'FINISHED')
    throw new Error('Instagram 容器尚未就绪。')
  const result = await graph(id(credential.externalId) + '/media_publish',credential.token,{method:'POST',
    body:new URLSearchParams({creation_id:id(container)})},fetcher)
  return id(result.id)
}

/** Read-only reconciliation. An ID or upload receipt alone is never success. */
export async function verifyMetaPublication(credential:MetaCredential,job:string,fetcher:Fetch = fetch):Promise<SocialResult> {
  try {
    await checkMetaIdentity(credential,fetcher)
    const mediaId = id(job)
    if (credential.platform === 'instagram') {
      // Membership in the selected account's media edge establishes ownership even when owner is omitted.
      let cursor = ''
      for (let page = 0; page < 20; page++) {
        const query = new URLSearchParams({fields:'id,permalink,media_type',limit:'100'})
        if (cursor) query.set('after',cursor)
        const body = await graph(id(credential.externalId) + '/media?' + query,credential.token,{},fetcher)
        if (!Array.isArray(body.data)) break
        const media = (body.data as Array<{id?:string;permalink?:string;media_type?:string}>).find(m => m.id === mediaId)
        if (media && ['VIDEO','REELS'].includes(String(media.media_type)) && typeof media.permalink === 'string') {
          const link = new URL(media.permalink)
          if (link.protocol === 'https:' && ['instagram.com','www.instagram.com'].includes(link.hostname))
            return {state:'published',url:media.permalink,externalJob:mediaId}
        }
        const paging = body.paging as {next?:string;cursors?:{after?:string}} | undefined
        if (!paging?.next || !paging.cursors?.after || paging.cursors.after === cursor) break
        cursor = paging.cursors.after
      }
      return {state:'unknown',externalJob:job,reason:'平台尚未确认作品状态或账号归属'}
    }
    // Reels are absent from Page Post results. The video status endpoint exposes
    // the actual publishing phase; also require the creator to match this Page.
    try {
      const video = await graph(mediaId + '?fields=id,from,status',credential.token,{},fetcher)
      const status = video.status as {video_status?:string;publishing_phase?:{status?:string;publish_status?:string}} | undefined
      const from = video.from as {id?:string} | undefined
      if (video.id === mediaId && from?.id === credential.externalId &&
        (status?.video_status === 'processing' || status?.publishing_phase?.status === 'in_progress'))
        return {state:'unknown',externalJob:job,reason:'Facebook 视频仍在处理或发布'}
      if (video.id === mediaId && from?.id === credential.externalId && status?.video_status === 'ready' &&
        status.publishing_phase?.status === 'complete' && status.publishing_phase.publish_status === 'published') {
        // Some Graph versions do not expose a permalink on Video.
        try {
          const details = await graph(mediaId + '?fields=permalink_url',credential.token,{},fetcher)
          if (typeof details.permalink_url === 'string') {
            const link = new URL(details.permalink_url,'https://www.facebook.com')
            if (link.protocol === 'https:' && ['facebook.com','www.facebook.com','fb.watch'].includes(link.hostname))
              return {state:'published',url:link.toString(),externalJob:mediaId}
          }
        } catch { /* Publication is confirmed even if the link is unavailable. */ }
        return {state:'published',externalJob:mediaId}
      }
    } catch { /* Fall back to the Page's published posts for regular videos. */ }
    // A video upload ID is not a Page post ID. Verify the matching attachment on the Page's published posts.
    let cursor = ''
    for (let page = 0; page < 20; page++) {
      const query = new URLSearchParams({fields:'id,from,is_published,is_hidden,permalink_url,attachments{type,target}',limit:'100'})
      if (cursor) query.set('after',cursor)
      const body = await graph(id(credential.pageId) + '/published_posts?' + query,credential.token,{},fetcher)
      if (!Array.isArray(body.data)) break
      for (const post of body.data as Array<{from?:{id?:string};is_published?:boolean;is_hidden?:boolean;
        permalink_url?:string;attachments?:{data?:Array<{type?:string;target?:{id?:string}}>}}>) {
        const attached = post.attachments?.data?.some(a => ['video','video_autoplay'].includes(String(a.type)) && a.target?.id === mediaId)
        if (post.from?.id === credential.externalId && post.is_published === true && post.is_hidden === false && attached &&
          typeof post.permalink_url === 'string') {
          const link = new URL(post.permalink_url)
          if (link.protocol === 'https:' && ['facebook.com','www.facebook.com','fb.watch'].includes(link.hostname))
            return {state:'published',url:post.permalink_url,externalJob:mediaId}
        }
      }
      const paging = body.paging as {next?:string;cursors?:{after?:string}} | undefined
      if (!paging?.next || !paging.cursors?.after || paging.cursors.after === cursor) break
      cursor = paging.cursors.after
    }
  } catch { /* Missing permission or an unverified response leaves the target quarantined. */ }
  return {state:'unknown',externalJob:job,reason:'平台尚未确认作品状态或账号归属'}
}
