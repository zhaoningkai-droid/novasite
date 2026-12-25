import { describe, expect, it } from 'vitest'
import { socialVideoIssue, validateSocialVideo } from '../../src/platform/social/video-preflight'
const video = {format:{format_name:'mov,mp4',duration:'12',size:'10000'},
  streams:[{codec_type:'video',codec_name:'h264',width:1080,height:1920,avg_frame_rate:'30000/1001'},
    {codec_type:'audio',codec_name:'aac',sample_rate:'48000'}]}
describe('平台视频预检',() => {
  it('快手按创作者帮助页检查时长和大小，边界可通过',() => {
    const boundary = {...video,format:{...video.format,duration:'900',size:'4000000000'}}
    expect(socialVideoIssue(boundary,'kuaishou','文案')).toBeUndefined()
    const oversized = {...video,format:{...video.format,duration:'901',size:'4000000001'}}
    expect(socialVideoIssue(oversized,'kuaishou','文案')).toMatch(/快手.*15 分钟.*4 GB/)
    expect(socialVideoIssue(oversized,'xiaohongshu','文案')).toBeUndefined()
    expect(socialVideoIssue({...video,format:{...video.format,size:undefined}},'kuaishou','文案')).toMatch(/无法确认视频大小/)
  })
  it('一个平台的规格错误不影响其他平台的预检',() => {
    expect(socialVideoIssue(video,'wechat','短')).toMatch(/视频号/)
    expect(socialVideoIssue(video,'facebook','短')).toBeUndefined()
    expect(socialVideoIssue({...video,format:{...video.format,duration:'65'}},'facebook','正文',true)).toMatch(/Reels/)
  })
  it('小红书分别检查时长、大小、正文和话题边界',()=>{
    const boundary={...video,format:{...video.format,duration:'14399',size:'20000000000'}}
    const ten=Array.from({length:10},(_,i)=>'#话题'+i).join(' ')
    expect(socialVideoIssue(boundary,'xiaohongshu',ten)).toBeUndefined()
    expect(socialVideoIssue(video,'xiaohongshu','字'.repeat(1000))).toBeUndefined()
    const invalid={...video,format:{...video.format,duration:'14400',size:'20000000001'}}
    expect(socialVideoIssue(invalid,'xiaohongshu','字'.repeat(1001)+ten+' #十一'))
      .toMatch(/小红书.*4 小时.*20 GB.*1000 字.*10 个/)
    expect(socialVideoIssue({...video,format:{...video.format,size:undefined}},'xiaohongshu','正文'))
      .toMatch(/无法确认视频大小/)
    expect(socialVideoIssue(invalid,'douyin','正文')).toBeUndefined()
  })
  it('接受符合当前 Instagram 连接器要求的视频',() => {
    expect(() => validateSocialVideo(video,['instagram','facebook'],'文案 #话题')).not.toThrow()
  })
  it('逐项报告格式、时长和帧率问题',() => {
    const bad = {format:{format_name:'webm',duration:'2',size:'10000'},
      streams:[{codec_type:'video',codec_name:'vp9',width:3840,height:2160,avg_frame_rate:'10/1'}]}
    expect(() => validateSocialVideo(bad,['instagram'],'文案')).toThrow(/MOV.*H.264.*时长.*宽度.*帧率/)
  })
  it('拒绝无视频轨道和过长文案',() => {
    expect(() => validateSocialVideo({streams:[]},['facebook'],'文案')).toThrow(/视频轨道/)
    expect(() => validateSocialVideo(video,['instagram'],'字'.repeat(2201))).toThrow(/文案过长/)
  })
  it('封面图片不能冒充视频，忽略封面后读取真实视频轨道',() => {
    const cover = {codec_type:'video',width:300,height:300,disposition:{attached_pic:1}}
    expect(() => validateSocialVideo({...video,streams:[cover]},['douyin'],'文案')).toThrow(/视频轨道/)
    expect(() => validateSocialVideo({...video,streams:[cover,...video.streams]},['instagram'],'文案')).not.toThrow()
  })
  it('同时列出多个平台的问题并拒绝缺失时长的文件',() => {
    const invalid = {...video,format:{...video.format,format_name:'webm',duration:'2'}}
    expect(() => validateSocialVideo(invalid,['wechat','instagram','facebook'],'短')).toThrow(/视频号.*Instagram.*Facebook/)
    expect(() => validateSocialVideo({...video,format:{...video.format,duration:'N/A'}},['douyin'],'文案')).toThrow(/时长/)
  })
})

import { socialTitle } from '../../src/platform/social/caption'
describe('单份文案的标题预检',() => {
  it('抖音按第一行的字符取标题，不拆开表情或改写正文',() => {
    const caption = '\n  '+ '字'.repeat(29)+'🌿多余文字\n第二行 #话题'
    expect(socialTitle('douyin',caption)?.title).toBe('字'.repeat(29)+'🌿')
    expect(caption).toContain('多余文字\n第二行 #话题')
  })
  it('视频号不使用上游自动补字，标题不合适时明确提示',() => {
    expect(() => validateSocialVideo(video,['wechat'],'标题\n#话题')).toThrow(/视频号/)
    expect(() => validateSocialVideo(video,['wechat'],'园林花窗 #话题')).toThrow(/短标题/)
    expect(() => validateSocialVideo(video,['wechat'],'白墙嵌青砖花窗造江南园林\n#园林')).not.toThrow()
    expect(socialTitle('wechat','字'.repeat(20))?.title).toHaveLength(15)
  })
})
