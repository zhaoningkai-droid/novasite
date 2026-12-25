import { describe, expect, it, vi } from 'vitest'
import { domesticWorkURL, resolveManualPublication } from '../../src/platform/social/reconcile'
import { inspectDomesticResult } from '../../src/platform/social/domestic-reconcile'

describe('国内作品链接核实',() => {
  it('保留小红书作品访问参数并记录人工核实',async () => {
    const url='https://www.xiaohongshu.com/explore/abc123?xsec_token=abc%2B123&xsec_source=pc_feed'
    expect(domesticWorkURL('xiaohongshu',url)).toBe(url)
    const query=vi.fn(async (sql:string,_params?:unknown[]) => sql.includes('SELECT t.plan_id')
      ? {rowCount:1,rows:[{plan_id:'plan'}]} : {rowCount:1,rows:[]})
    const release=vi.fn()
    const pool={connect:async()=>({query,release})} as unknown as Parameters<typeof resolveManualPublication>[0]
    await resolveManualPublication(pool,1,'target',2,'published',url,true,'xiaohongshu')
    const update=query.mock.calls.find(([sql])=>sql.includes('UPDATE platform_social.targets'))
    expect(update?.[1]).toEqual([1,'target','published',url,null])
    expect(query).toHaveBeenCalledWith('COMMIT')
    expect(release).toHaveBeenCalledOnce()
  })
  it('允许快手作品参数，拒绝伪造域名、账号信息和非作品路径',() => {
    expect(domesticWorkURL('kuaishou','https://www.kuaishou.com/short-video/abc123?shareToken=xyz'))
      .toBe('https://www.kuaishou.com/short-video/abc123?shareToken=xyz')
    for (const url of [
      'http://www.xiaohongshu.com/explore/abc',
      'https://www.xiaohongshu.com.evil.test/explore/abc',
      'https://user@www.xiaohongshu.com/explore/abc',
      'https://www.xiaohongshu.com:8443/explore/abc',
      'https://www.xiaohongshu.com/user/profile/abc',
      'https://www.kuaishou.com/short-video/abc',
    ]) expect(domesticWorkURL('xiaohongshu',url)).toBeNull()
  })
})

it.each(['xiaohongshu','kuaishou'] as const)('%s 只读查询核对原账号并保留待核实',async (platform) => {
  const row={caption:'测试文案',external_id:'xhs-1',credential_ref:'00000000-0000-4000-8000-000000000001',
    account_snapshot:'account_snapshot:' + platform + ':xhs-1',submitted_at:new Date('2026-12-18T01:00:00Z'),
    finished_at:new Date('2026-12-18T01:38:00Z')}
  const pool={query:vi.fn(async()=>({rows:[row]})),connect:vi.fn()}
  const bridge=vi.fn(async()=>({state:'matched'}))
  expect(await inspectDomesticResult(pool as never,7,'target',platform,bridge)).toContain('人工确认')
  expect(bridge).toHaveBeenCalledWith({tenantId:7,accountId:row.credential_ref,platform,
    action:'inspect-result',expectedExternalId:'xhs-1',caption:'测试文案',submittedAt:'2026-12-18T01:00:00.000Z',
    submittedUntil:'2026-12-18T01:38:00.000Z'})
  expect(pool.connect).not.toHaveBeenCalled()
  expect(pool.query).toHaveBeenCalledTimes(1)
})

it.each(['2026-12-18T00:59:00Z','2026-12-18T01:46:00Z',null])('拒绝异常辅助发布结束时间 %s',async finished_at => {
  const pool={query:vi.fn(async()=>({rows:[{caption:'测试',external_id:'id',credential_ref:'ref',
    account_snapshot:'account_snapshot:kuaishou:id',submitted_at:'2026-12-18T01:00:00Z',finished_at}]}))}
  const bridge=vi.fn()
  await expect(inspectDomesticResult(pool as never,7,'target','kuaishou',bridge)).rejects.toThrow('时间范围')
  expect(bridge).not.toHaveBeenCalled()
})
