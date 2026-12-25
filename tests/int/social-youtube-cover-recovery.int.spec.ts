import {afterEach, describe, expect, it, vi} from 'vitest'
import {reconcileSocialTarget} from '../../src/platform/social/reconcile'

const mocks=vi.hoisted(() => ({
  secret:vi.fn(), token:vi.fn(), channel:vi.fn(), inspect:vi.fn(), cover:vi.fn(),
  verify:vi.fn(), stage:vi.fn(), cleanup:vi.fn(),
}))
vi.mock('../../src/platform/social/youtube-vault',()=>({readYoutubeSecret:mocks.secret}))
vi.mock('../../src/platform/social/youtube-client',()=>({refreshYoutubeToken:mocks.token,
  verifyYoutubeChannel:mocks.channel,inspectYoutubeVideo:mocks.inspect,finishYoutubeCover:mocks.cover}))
vi.mock('../../src/platform/social/asset-version',()=>({verifyAssetVersion:mocks.verify}))
vi.mock('../../src/platform/social/media-file',()=>({stageSocialVideo:mocks.stage}))
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs() })

function fixture() {
  vi.stubEnv('SOCIAL_YOUTUBE_PUBLISH_ENABLED','true')
  const row={platform:'youtube',external_job:'abcdefghijk',account_id:'account',external_id:'channel',
    credential_ref:'secret',account_snapshot:'account_snapshot:youtube:channel',media_id:4,file_bytes:5,file_sha256:'hash'}
  const query=vi.fn(async () => ({rows:[row]}))
  const transaction=vi.fn(async () => ({rowCount:1,rows:[{plan_id:'plan'}]}))
  const pool={query,connect:async()=>({query:transaction,release:vi.fn()})}
  mocks.secret.mockResolvedValue({tenantId:7,channelId:'channel',refreshToken:'refresh'})
  mocks.token.mockResolvedValue('token')
  mocks.inspect.mockResolvedValue({privacy:'public',upload:'processed',processing:'succeeded'})
  mocks.verify.mockResolvedValue({file:'/original',bytes:5})
  mocks.stage.mockResolvedValue({file:'/staged',cleanup:mocks.cleanup})
  mocks.cover.mockResolvedValue({state:'published',url:'https://www.youtube.com/watch?v=abcdefghijk'})
  const filename=vi.fn(async()=> 'video.mp4')
  return {row,pool,transaction,filename}
}

describe('已有 YouTube 作品的封面恢复',()=>{
  it('明确确认后核对原账号、公开处理状态和原视频版本，设置封面并保存回执',async()=>{
    const {pool,transaction,filename}=fixture()
    await reconcileSocialTarget(pool as never,7,'target',2,{confirmed:true,filename})
    expect(filename).toHaveBeenCalledWith(4)
    expect(mocks.verify).toHaveBeenCalledWith('video.mp4',expect.objectContaining({file_sha256:'hash'}))
    expect(mocks.stage).toHaveBeenCalledWith('/original',5,'hash')
    expect(mocks.cover).toHaveBeenCalledWith({accessToken:'token',channelId:'channel',videoId:'abcdefghijk',file:'/staged'})
    expect(mocks.cleanup).toHaveBeenCalledOnce()
    expect(transaction.mock.calls.some(([sql])=>String(sql).includes('UPDATE platform_social.targets'))).toBe(true)
  })
  it.each(['unconfirmed','wrong-account','processing','changed-file','cover-failed'])(
    '阻止不安全的恢复 %s',async scenario=>{
      const {row,pool,transaction,filename}=fixture()
      if (scenario === 'wrong-account') row.account_snapshot='account_snapshot:youtube:other'
      if (scenario === 'processing') mocks.inspect.mockResolvedValue({privacy:'public',upload:'uploaded',processing:'processing'})
      if (scenario === 'changed-file') mocks.verify.mockRejectedValue(new Error('changed'))
      if (scenario === 'cover-failed') mocks.cover.mockRejectedValue(new Error('failed'))
      await expect(reconcileSocialTarget(pool as never,7,'target',2,
        scenario === 'unconfirmed' ? undefined : {confirmed:true,filename})).rejects.toThrow()
      expect(transaction).not.toHaveBeenCalled()
      if (scenario !== 'cover-failed') expect(mocks.cover).not.toHaveBeenCalled()
      if (scenario === 'cover-failed') expect(mocks.cleanup).toHaveBeenCalledOnce()
    })
})
