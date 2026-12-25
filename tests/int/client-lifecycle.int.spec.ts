// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { lifecycleState } from '@/platform/commercial/rules'
describe('service expiry boundaries',()=>{
  it.each([[-30,'remind30'],[-7,'remind7'],[0,'expired'],[1,'grace'],[7,'grace'],[8,'pause']])(
    'handles day %i after expiry', (offset,state)=>{
      const today=new Date(Date.UTC(2026,11,1+offset)).toISOString().slice(0,10)
      expect(lifecycleState('2026-12-01',today,true)).toBe(state)
    })
  it('never expires unmanaged historical customers',()=>{
    expect(lifecycleState(null,'2026-12-01',true)).toBe('unmanaged')
    expect(lifecycleState('2020-01-01','2026-12-01',false)).toBe('unmanaged')
  })
})
