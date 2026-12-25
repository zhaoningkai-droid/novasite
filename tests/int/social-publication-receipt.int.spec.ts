import { describe, expect, it, vi } from 'vitest'
import { finishSocialTarget } from '../../src/platform/social/scheduler'

describe('平台编号写入发布记录', () => {
  it.each([
    [{ state:'published' as const, externalJob:'789', url:'https://www.instagram.com/reel/test/' },
      'published', 'https://www.instagram.com/reel/test/', '789'],
    [{ state:'unknown' as const, externalJob:'456', reason:'待核实' }, 'unknown', null, '456'],
    [{ state:'published' as const }, 'published', null, null],
  ])('保留平台返回的编号并兼容无编号回执', async (result, state, url, externalJob) => {
    const query = vi.fn(async (sql:string, _params?:unknown[]) => {
      if (sql.includes('UPDATE platform_social.targets'))
        return { rowCount:1, rows:[{tenant_id:1,plan_id:'plan',state}] }
      return { rowCount:0, rows:[] }
    })
    const release = vi.fn()
    const pool = { connect:async () => ({query,release}) } as unknown as Parameters<typeof finishSocialTarget>[0]
    expect(await finishSocialTarget(pool,'target','worker',result)).toBe(true)
    const update = query.mock.calls.find(([sql]) => sql.includes('UPDATE platform_social.targets'))
    expect(update?.[1]?.slice(0,3)).toEqual(['target','worker',state])
    expect(update?.[1]?.slice(4)).toEqual([url,externalJob])
    expect(query).toHaveBeenCalledWith('COMMIT')
    expect(release).toHaveBeenCalledOnce()
  })
})
