import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { socialTitle } from './caption'
import { SocialError } from './plans'

const execute = promisify(execFile)
type Probe = {
  format?:{format_name?:string;duration?:string;size?:string;bit_rate?:string}
  streams?:Array<{codec_type?:string;codec_name?:string;width?:number;height?:number;
    avg_frame_rate?:string;sample_rate?:string;bit_rate?:string;disposition?:{attached_pic?:number}}>
}
const videoStream = (probe:Probe) => probe.streams?.find(s => s.codec_type === 'video' && !s.disposition?.attached_pic)
export async function probeSocialVideo(file:string):Promise<Probe> {
  try {
    const {stdout} = await execute('ffprobe',['-v','error','-show_format','-show_streams','-of','json',file],
      {timeout:30000,maxBuffer:2*1024*1024})
    const result = JSON.parse(stdout) as Probe
    if (!videoStream(result)) throw new Error('No video')
    return result
  } catch { throw new SocialError('无法读取视频参数，请检查视频文件和本地 ffprobe。',422) }
}
/** Keep platform-specific errors separate so one target cannot block the others. */
export function socialVideoIssue(probe:Probe,platform:string,caption:string,aiGenerated=false) {
  try { validateSocialVideo(probe,[platform],caption,aiGenerated); return undefined }
  catch (error) {
    if (error instanceof SocialError) return error.message
    throw error
  }
}
/** Platform limits are conservative preflight checks. The platform remains authoritative. */
export function validateSocialVideo(probe:Probe,platforms:string[],caption:string,aiGenerated=false) {
  const video = videoStream(probe)
  const audio = probe.streams?.find(s => s.codec_type === 'audio')
  if (!video) throw new SocialError('文件没有视频轨道。')
  if (!video.width || !video.height || video.width < 1 || video.height < 1 ||
    !Number.isFinite(Number(probe.format?.duration)) || Number(probe.format?.duration) <= 0)
    throw new SocialError('无法确认视频尺寸或时长，请检查原视频。')
  if (!caption.trim()) throw new SocialError('请填写发布文案。')
  const issues:string[] = []
  for (const platform of platforms) {
    const error = socialTitle(platform,caption)?.error
    if (error) issues.push(error)
  }
  // Creator web upload limits: https://www.kuaishou.com/help/feedback/4000?categoryId=hot
  if (platforms.includes('kuaishou')) {
    const duration = Number(probe.format?.duration), bytes = Number(probe.format?.size)
    const problems:string[] = []
    if (duration > 900) problems.push('视频时长不能超过 15 分钟')
    if (!Number.isFinite(bytes) || bytes <= 0) problems.push('无法确认视频大小')
    else if (bytes > 4_000_000_000) problems.push('视频大小不能超过 4 GB')
    if (problems.length) issues.push('快手 · ' + problems.join('；'))
  }
  if (platforms.includes('xiaohongshu')) {
    const duration = Number(probe.format?.duration), bytes = Number(probe.format?.size)
    const topics = (caption.match(/#(?=[^\s#])/gu) || []).length
    const problems:string[] = []
    if (duration >= 14400) problems.push('视频时长需小于 4 小时')
    if (!Number.isFinite(bytes) || bytes <= 0) problems.push('无法确认视频大小')
    else if (bytes > 20_000_000_000) problems.push('视频大小不能超过 20 GB')
    if ([...caption].length > 1000) problems.push('正文不能超过 1000 字')
    if (topics > 10) problems.push('话题不能超过 10 个')
    if (problems.length) issues.push('小红书 · ' + problems.join('；'))
  }
  if (platforms.includes('instagram')) {
    const duration = Number(probe.format?.duration), bytes = Number(probe.format?.size)
    const [n,d] = (video.avg_frame_rate || '0/1').split('/').map(Number)
    const fps = n/d
    const problems:string[] = []
    if (!/mov|mp4/.test(probe.format?.format_name || '')) problems.push('请使用 MOV 或 MP4')
    if (!['h264','hevc'].includes(video.codec_name || '')) problems.push('视频编码需为 H.264 或 HEVC')
    if (!Number.isFinite(duration) || duration < 3 || duration > 900) problems.push('时长需在 3 秒至 15 分钟之间')
    if (!Number.isFinite(bytes) || bytes <= 0 || bytes > 1024**3) problems.push('文件不能超过 1 GB')
    if (!video.width || video.width > 1920) problems.push('宽度不能超过 1920 像素')
    if (!Number.isFinite(fps) || fps < 23 || fps > 60) problems.push('帧率需在 23 至 60 FPS 之间')
    if (audio && (audio.codec_name !== 'aac' || Number(audio.sample_rate) !== 48000)) problems.push('音频需为 48 kHz AAC')
    if ([...caption].length > 2200) problems.push('文案过长，请缩短后重试')
    if (problems.length) issues.push('Instagram · ' + problems.join('；'))
  }
  if (platforms.includes('facebook') && !/mov|mp4/.test(probe.format?.format_name || ''))
    issues.push('Facebook · 本地连接器目前仅接受 MOV 或 MP4。')
  if (platforms.includes('facebook') && aiGenerated) {
    const [n,d] = (video.avg_frame_rate || '0/1').split('/').map(Number)
    const duration = Number(probe.format?.duration), fps = n/d
    if (!video.width || !video.height || video.width < 540 || video.height < 960 ||
      Math.abs(video.width/video.height - 9/16) > 0.002 || !Number.isFinite(duration) || duration < 4 || duration > 60 ||
      !Number.isFinite(fps) || fps < 23)
      issues.push('Facebook AI 视频将以 Reels 发布，需至少 540×960、9:16、4 至 60 秒和至少 23 帧。')
  }
  if (issues.length) throw new SocialError(issues.join('；'))
}
