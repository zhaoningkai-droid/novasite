import { describe, expect, it } from 'vitest'
import { socialWorkerScope, scopedSocialTargets } from '../../src/platform/social/worker-scope'

const a='11111111-1111-1111-1111-111111111111', b='22222222-2222-2222-2222-222222222222'
describe('单次手动服务范围', () => {
  it('只保留指定目标，空结果不会扩大范围', () => {
    const scope= socialWorkerScope(a,'manual')
    expect(scopedSocialTargets([a,b],scope)).toEqual([a])
    expect(scopedSocialTargets([b],scope)).toEqual([])
    expect(scopedSocialTargets([a,b],undefined)).toEqual([a,b])
  })
  it('拒绝空值、无效编号及非手动模式', () => {
    expect(() => socialWorkerScope('','manual')).toThrow()
    expect(() => socialWorkerScope(a+',bad','manual')).toThrow()
    expect(() => socialWorkerScope(a,'scheduled')).toThrow()
  })
})
