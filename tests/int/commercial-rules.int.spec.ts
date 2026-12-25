import { describe, expect, it } from 'vitest'
import { businessDate, dayDifference, lifecycleState, normalizeDomain, safeNext, validCode } from '@/platform/commercial/rules'
import { dateValue, money } from '@/platform/commercial/validation'
describe('commercial service boundaries',()=>{
  it.each([
    ['2026-11-01','2026-12-01','pause'],
    ['2026-11-24','2026-12-01','grace'],
    ['2026-11-25','2026-12-01','grace'],
    ['2026-12-01','2026-12-01','expired'],
    ['2026-12-08','2026-12-01','remind7'],
    ['2026-12-31','2026-12-01','remind30'],
  ])('%s on %s => %s',(end,today,state)=>expect(lifecycleState(end,today,true)).toBe(state))
  it('leaves historical and unmanaged sites alone',()=>{
    expect(lifecycleState(null,'2026-12-01',true)).toBe('unmanaged')
    expect(lifecycleState('2020-01-01','2026-12-01',false)).toBe('unmanaged')
  })
  it('uses natural days across months and business timezone',()=>{
    expect(dayDifference('2027-01-01','2026-12-31')).toBe(1)
    expect(businessDate(new Date('2026-12-01T17:00:00Z'))).toBe('2026-12-02')
  })
  it('validates public names and redirect input',()=>{
    expect(normalizeDomain('https://Example.com/')).toBe('example.com')
    for (const bad of ['localhost','127.0.0.1','example.com/path','user@example.com']) expect(()=>normalizeDomain(bad)).toThrow()
    expect(validCode('001')).toBe(true); expect(validCode('1')).toBe(false)
    expect(safeNext('//evil.example')).toBe('/workspace/companies')
    expect(safeNext('/\\\\evil.example')).toBe('/workspace/companies')
  })
  it('rejects invalid dates and money',()=>{
    expect(()=>dateValue('2026-02-30')).toThrow()
    expect(()=>money(1.5)).toThrow()
    expect(()=>money(-1)).toThrow()
  })
})
