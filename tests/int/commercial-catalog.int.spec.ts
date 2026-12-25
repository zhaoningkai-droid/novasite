// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { demoLocales } from '@/platform/commercial/demo-capabilities'
import { validCode } from '@/platform/commercial/rules'
describe('public demo eligibility',()=>{
  it('only exposes supported standalone languages',()=>{
    expect(demoLocales('power-705-v1')).toContain('zh')
    expect(demoLocales('plush-607-v1')).toEqual(['zh'])
    expect(demoLocales('trinasolar-energy-v1')).toEqual(['zh'])
    expect(demoLocales('power-engineering-v1')).toEqual(['zh'])
    expect(demoLocales('unknown')).toEqual([])
  })
  it('requires stable three-digit catalog numbers',()=>{
    expect(validCode('001')).toBe(true)
    for (const code of ['1','0001','abc','001/../']) expect(validCode(code)).toBe(false)
  })
})
