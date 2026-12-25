import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { socialWorkerStatus, writeSocialHeartbeat, scopedChannelsReadyTargets, domesticServiceGuidance,
  douyinManualReady, channelsManualReady, domesticManualReady, domesticAutoSubmitReady, metaManualReady, youtubeManualReady } from '../../src/platform/social/worker-status'
let dir:string | undefined
afterEach(async () => { vi.unstubAllEnvs(); if (dir) await rm(dir,{recursive:true,force:true}); dir=undefined })
describe('执行服务心跳',() => {
  it('国内自动提交要求后台和执行服务均单独启用',async () => {
    dir=await mkdtemp(path.join(tmpdir(),'social-worker-test-'))
    vi.stubEnv('SOCIAL_WORKER_STATE_DIRECTORY',dir)
    vi.stubEnv('SOCIAL_SAU_ALLOW_PUBLISH','true')
    vi.stubEnv('SOCIAL_DOMESTIC_PUBLISH_ENABLED','true')
    vi.stubEnv('SOCIAL_DOMESTIC_AUTO_SUBMIT_ENABLED','false')
    await writeSocialHeartbeat('worker','manual')
    vi.stubEnv('SOCIAL_DOMESTIC_AUTO_SUBMIT_ENABLED','true')
    expect(await domesticAutoSubmitReady()).toBe(false)
    await writeSocialHeartbeat('worker','manual')
    expect(await domesticAutoSubmitReady()).toBe(true)
    vi.stubEnv('SOCIAL_DOMESTIC_AUTO_SUBMIT_ENABLED','false')
    expect(await domesticAutoSubmitReady()).toBe(false)
  })
  it('分别说明服务离线、平台发送关闭及连接器缺失',() => {
    vi.stubEnv('SOCIAL_SAU_ALLOW_PUBLISH','false')
    const guidance=domesticServiceGuidance('offline',['连接器未配置'])
    expect(guidance.join(' ')).toContain('未在线')
    expect(guidance.join(' ')).toContain('抖音、视频号、快手、小红书')
    expect(guidance.join(' ')).toContain('连接器尚未就绪')
  })
  it('服务和四平台都就绪时不显示阻碍',() => {
    for (const key of ['SOCIAL_SAU_ALLOW_PUBLISH','SOCIAL_DOUYIN_PUBLISH_ENABLED','SOCIAL_CHANNELS_PUBLISH_ENABLED','SOCIAL_DOMESTIC_PUBLISH_ENABLED'])
      vi.stubEnv(key,'true')
    expect(domesticServiceGuidance('manual',[])).toEqual([])
    expect(domesticServiceGuidance('scheduled',[]).join(' ')).toContain('抖音手动发布')
  })
  it('区分联调、定时服务和过期心跳',async () => {
    dir=await mkdtemp(path.join(tmpdir(),'social-worker-test-'))
    vi.stubEnv('SOCIAL_WORKER_STATE_DIRECTORY',dir)
    expect(await socialWorkerStatus()).toBe('offline')
    await writeSocialHeartbeat('fixture','approved')
    expect(await socialWorkerStatus()).toBe('approved')
    await writeSocialHeartbeat('fixture','scheduled')
    expect(await socialWorkerStatus()).toBe('scheduled')
    expect(await socialWorkerStatus(Date.now()+31000)).toBe('offline')
  })
  it('未配置私有目录时显示离线',async () => {
    vi.stubEnv('SOCIAL_WORKER_STATE_DIRECTORY','')
    expect(await socialWorkerStatus()).toBe('offline')
  })
  it('限定任务的执行器不宣告全局在线，也不覆盖正常服务',async () => {
    dir=await mkdtemp(path.join(tmpdir(),'social-worker-test-'))
    vi.stubEnv('SOCIAL_WORKER_STATE_DIRECTORY',dir)
    vi.stubEnv('SOCIAL_CHANNELS_PUBLISH_ENABLED','true')
    vi.stubEnv('SOCIAL_SAU_ALLOW_PUBLISH','true')
    await writeSocialHeartbeat('scoped','manual',['11111111-1111-1111-1111-111111111111'])
    expect(await socialWorkerStatus()).toBe('offline')
    expect(await scopedChannelsReadyTargets()).toEqual(['11111111-1111-1111-1111-111111111111'])
    expect(await scopedChannelsReadyTargets(Date.now()+31000)).toEqual([])
    vi.stubEnv('SOCIAL_SAU_ALLOW_PUBLISH','false')
    expect(await scopedChannelsReadyTargets()).toEqual([])
    await writeSocialHeartbeat('normal','scheduled')
    await writeSocialHeartbeat('scoped','manual',[])
    expect(await socialWorkerStatus()).toBe('scheduled')
  })
  it('后台和执行器均开启对应平台才显示就绪，旧心跳不能证明能力',async () => {
    dir=await mkdtemp(path.join(tmpdir(),'social-worker-test-'))
    vi.stubEnv('SOCIAL_WORKER_STATE_DIRECTORY',dir)
    for (const key of ['SOCIAL_SAU_ALLOW_PUBLISH','SOCIAL_DOUYIN_PUBLISH_ENABLED','SOCIAL_CHANNELS_PUBLISH_ENABLED',
      'SOCIAL_DOMESTIC_PUBLISH_ENABLED','SOCIAL_META_ALLOW_PUBLISH','SOCIAL_YOUTUBE_PUBLISH_ENABLED']) vi.stubEnv(key,'true')
    await writeFile(path.join(dir,'heartbeat.json'),JSON.stringify({mode:'manual',at:Date.now()}))
    const ready=()=>Promise.all([douyinManualReady(),channelsManualReady(),domesticManualReady(),metaManualReady(),youtubeManualReady()])
    expect(await ready()).toEqual([false,false,false,false,false])
    vi.stubEnv('SOCIAL_DOMESTIC_PUBLISH_ENABLED','false')
    await writeSocialHeartbeat('worker','manual')
    vi.stubEnv('SOCIAL_DOMESTIC_PUBLISH_ENABLED','true')
    expect(await ready()).toEqual([true,true,false,true,true])
    expect(domesticServiceGuidance('manual',[],{douyin:true,channels:true,domestic:false}).join(' ')).toContain('快手、小红书的后台与执行服务设置不一致')
    await writeSocialHeartbeat('worker','scheduled')
    expect(await ready()).toEqual([false,true,true,true,true])
    vi.stubEnv('SOCIAL_META_ALLOW_PUBLISH','false')
    expect(await metaManualReady()).toBe(false)
  })
})
