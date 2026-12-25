import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'

const execute = promisify(execFile)
async function firstFrame(file:string) {
  const {stdout} = await execute('ffmpeg',['-v','error','-nostdin','-i',file,'-map','0:V:0','-frames:v','1',
    '-vf',"scale='min(1280,iw)':-2",'-q:v','3','-f','image2pipe','-vcodec','mjpeg','pipe:1'],
    {encoding:'buffer',timeout:30000,maxBuffer:2*1024*1024})
  if (stdout.length < 4 || stdout.length > 2*1024*1024) throw new Error('首帧封面不可用。')
  return stdout
}
async function setYoutubeThumbnail(token:string,id:string,image:Buffer,fetcher:typeof fetch) {
  const url = new URL('https://youtube.googleapis.com/upload/youtube/v3/thumbnails/set')
  url.searchParams.set('videoId',id)
  const response = await fetcher(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),
    headers:{authorization:'Bearer '+token,'content-type':'image/jpeg'},body:image as unknown as BodyInit})
  if (!response.ok) throw new Error('封面设置失败。')
  const data = await response.json() as {items?:unknown[]}
  if (!data.items?.length) throw new Error('封面回执缺失。')
}

export type YoutubeCredential = {tenantId:number; channelId:string; nickname:string; refreshToken:string}
export type YoutubeChannel = {channelId:string; nickname:string}
const channelId = (value:unknown):value is string => typeof value === 'string' && /^UC[A-Za-z0-9_-]{22}$/.test(value)
export const youtubeVideoId = (value:unknown):value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{11}$/.test(value)
const tokenURL = 'https://oauth2.googleapis.com/token'
function clientConfig() {
  const clientId = process.env.SOCIAL_YOUTUBE_CLIENT_ID, secret = process.env.SOCIAL_YOUTUBE_CLIENT_SECRET
  if (!clientId || !secret) throw new Error('YouTube OAuth 尚未配置。')
  return {clientId,secret}
}
async function tokenRequest(params:Record<string,string>, fetcher:typeof fetch) {
  const {clientId,secret} = clientConfig()
  const response = await fetcher(tokenURL,{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
    headers:{'content-type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({...params,client_id:clientId,client_secret:secret})})
  if (!response.ok) throw new Error('YouTube 授权已失效，请重新授权。')
  const data = await response.json() as {access_token?:unknown;refresh_token?:unknown}
  if (typeof data.access_token !== 'string' || !data.access_token) throw new Error('YouTube 授权响应无效。')
  return {accessToken:data.access_token,refreshToken:typeof data.refresh_token === 'string' ? data.refresh_token : undefined}
}
export async function exchangeYoutubeCode(code:string,redirectUri:string,fetcher:typeof fetch=fetch) {
  return tokenRequest({code,redirect_uri:redirectUri,grant_type:'authorization_code'},fetcher)
}
export async function refreshYoutubeToken(refreshToken:string,fetcher:typeof fetch=fetch) {
  return (await tokenRequest({refresh_token:refreshToken,grant_type:'refresh_token'},fetcher)).accessToken
}
export async function youtubeChannels(accessToken:string,fetcher:typeof fetch=fetch):Promise<YoutubeChannel[]> {
  const url = new URL('https://youtube.googleapis.com/youtube/v3/channels')
  url.search = new URLSearchParams({part:'snippet',mine:'true',maxResults:'50'}).toString()
  const response = await fetcher(url,{headers:{authorization:'Bearer '+accessToken},redirect:'error',signal:AbortSignal.timeout(30000)})
  if (!response.ok) throw new Error('无法读取 YouTube 频道。')
  const data = await response.json() as {items?:Array<{id?:unknown;snippet?:{title?:unknown}}> ;nextPageToken?:unknown}
  if (data.nextPageToken || !Array.isArray(data.items)) throw new Error('YouTube 频道列表不完整。')
  return data.items.flatMap(item => channelId(item.id) && typeof item.snippet?.title === 'string' && item.snippet.title.trim()
    ? [{channelId:item.id,nickname:item.snippet.title.slice(0,100)}] : [])
}
export async function verifyYoutubeChannel(accessToken:string,expected:string,fetcher:typeof fetch=fetch) {
  if (!channelId(expected)) throw new Error('YouTube 频道编号无效。')
  const channels = await youtubeChannels(accessToken,fetcher)
  const match = channels.find(c => c.channelId === expected)
  if (!match) throw new Error('YouTube 授权频道与计划不一致。')
  return match
}
export function youtubeUploadURL(value:string|null) {
  if (!value) throw new Error('YouTube 上传会话地址缺失。')
  const url = new URL(value)
  if (url.protocol !== 'https:' || !['www.googleapis.com','youtube.googleapis.com'].includes(url.hostname) ||
    url.port || url.username || url.password || url.pathname !== '/upload/youtube/v3/videos')
    throw new Error('YouTube 上传会话地址无效。')
  return url.toString()
}
export async function inspectYoutubeVideo(accessToken:string,videoId:string,expectedChannel:string,fetcher:typeof fetch=fetch) {
  if (!youtubeVideoId(videoId) || !channelId(expectedChannel)) throw new Error('YouTube 作品编号无效。')
  const url = new URL('https://youtube.googleapis.com/youtube/v3/videos')
  url.search = new URLSearchParams({part:'snippet,status,processingDetails',id:videoId}).toString()
  const response = await fetcher(url,{headers:{authorization:'Bearer '+accessToken},redirect:'error',signal:AbortSignal.timeout(30000)})
  if (!response.ok) throw new Error('无法读取 YouTube 作品状态。')
  const data = await response.json() as {items?:Array<{id?:string;snippet?:{channelId?:string};status?:{privacyStatus?:string;uploadStatus?:string};processingDetails?:{processingStatus?:string}}>}
  const item = data.items?.find(i => i.id === videoId && i.snippet?.channelId === expectedChannel)
  return item?.status ? {privacy:item.status.privacyStatus,upload:item.status.uploadStatus,processing:item.processingDetails?.processingStatus} : null
}

/** Complete the original cover operation without creating another upload. */
export async function finishYoutubeCover(input:{accessToken:string;channelId:string;videoId:string;file:string},
  fetcher:typeof fetch=fetch) {
  await verifyYoutubeChannel(input.accessToken,input.channelId,fetcher)
  const status = await inspectYoutubeVideo(input.accessToken,input.videoId,input.channelId,fetcher)
  if (status?.privacy !== 'public' || status.upload !== 'processed' || status.processing !== 'succeeded')
    throw new Error('YouTube 作品尚未确认公开且处理完成。')
  const image = await firstFrame(input.file)
  await setYoutubeThumbnail(input.accessToken,input.videoId,image,fetcher)
  return {state:'published' as const,url:'https://www.youtube.com/watch?v='+input.videoId}
}
export type YoutubePublishResult = {state:'published';url:string;externalJob:string} |
  {state:'unknown';reason:string;externalJob?:string} |
  {state:'failed';reason:string;definitelyNotSubmitted:true;retryable:false}
/** Called only after NovaSite records submit intent. No second upload session is created on ambiguity. */
export async function uploadYoutubeVideo(input:{accessToken:string;channelId:string;file:string;caption:string;madeForKids:boolean;aiGenerated:boolean},
  fetcher:typeof fetch=fetch, processingWaitMs=120000):Promise<YoutubePublishResult> {
  let videoId:string|undefined, thumbnail:Buffer
  const mime = ({'.mp4':'video/mp4','.mov':'video/quicktime','.webm':'video/webm'} as Record<string,string>)[path.extname(input.file).toLowerCase()]
  try {
    const title = input.caption.trim().split(/\r?\n/)[0].trim()
    if (!mime || !channelId(input.channelId) || !title || [...title].length > 100 || Buffer.byteLength(input.caption,'utf8') > 5000 ||
      /[<>]/.test(input.caption) || typeof input.madeForKids !== 'boolean')
      return {state:'failed',reason:'YouTube 标题、文案或儿童受众设置无效。',definitelyNotSubmitted:true,retryable:false}
    const file = await stat(input.file)
    if (!file.isFile() || file.size < 1 || file.size > 256 * 1024 ** 3) return {state:'failed',reason:'视频文件不可用。',definitelyNotSubmitted:true,retryable:false}
    await verifyYoutubeChannel(input.accessToken,input.channelId,fetcher)
    thumbnail = await firstFrame(input.file)
  } catch { return {state:'failed',reason:'YouTube 频道授权或视频文件无法核实。',definitelyNotSubmitted:true,retryable:false} }
  try {
    const url = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status&notifySubscribers=false'
    const metadata = JSON.stringify({snippet:{title:input.caption.trim().split(/\r?\n/)[0].trim(),description:input.caption,categoryId:'22'},
      status:{privacyStatus:'public',selfDeclaredMadeForKids:input.madeForKids,containsSyntheticMedia:input.aiGenerated}})
    const size = (await stat(input.file)).size
    const init = await fetcher(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),
      headers:{authorization:'Bearer '+input.accessToken,'content-type':'application/json; charset=UTF-8',
        'x-upload-content-length':String(size),'x-upload-content-type':mime},body:metadata})
    if (!init.ok) throw new Error('Upload session unavailable')
    const session = youtubeUploadURL(init.headers.get('location'))
    const stream = createReadStream(input.file)
    let uploaded:Response
    try {
      uploaded = await fetcher(session,{method:'PUT',redirect:'error',signal:AbortSignal.timeout(1800000),
        headers:{authorization:'Bearer '+input.accessToken,'content-type':mime,'content-length':String(size)},
        body:stream as unknown as BodyInit,duplex:'half'} as RequestInit)
    } finally { stream.destroy() }
    if (!uploaded.ok) throw new Error('Upload outcome unknown')
    const body = await uploaded.json() as {id?:unknown}
    if (!youtubeVideoId(body.id)) throw new Error('Missing video ID')
    videoId = body.id
    let status = await inspectYoutubeVideo(input.accessToken,videoId,input.channelId,fetcher)
    const deadline = Date.now() + Math.max(0,Math.min(processingWaitMs,120000))
    while (Date.now() < deadline && (!status || status.upload === 'uploaded' || status.processing === 'processing')) {
      await delay(Math.min(5000,Math.max(1,deadline-Date.now())))
      status = await inspectYoutubeVideo(input.accessToken,videoId,input.channelId,fetcher)
    }
    if (status?.privacy === 'public' && status.upload === 'processed' && status.processing === 'succeeded') {
      try { await setYoutubeThumbnail(input.accessToken,videoId,thumbnail,fetcher) }
      catch { return {state:'unknown',externalJob:videoId,reason:'YouTube 封面待核实，请在频道检查首帧封面和公开状态，勿重复上传。'} }
      return {state:'published',url:'https://www.youtube.com/watch?v='+videoId,externalJob:videoId}
    }
    return {state:'unknown',externalJob:videoId,reason:'YouTube 封面待核实，视频尚未确认公开且处理完成，请稍后检查首帧封面，勿重复上传。'}
  } catch {
    return {state:'unknown',...(videoId ? {externalJob:videoId} : {}),reason:'YouTube 提交结果不明确，请核实频道作品，勿重复发布。'}
  }
}
