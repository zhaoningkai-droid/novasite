import { describe, expect, it } from 'vitest'
import { yuanToFen } from '@/platform/commercial/currency'
import { money } from '@/platform/commercial/validation'

describe('commercial client financial forms', () => {
  it.each([['1.15',115],['199',19900],['0.01',1],['0',0],['399.90',39990]])(
    'converts %s yuan to integer fen', (input,expected) => expect(money(yuanToFen(input))).toBe(expected),
  )
  it.each(['','-1','1.001','1e3','21474836.48'])('rejects %s', input => {
    expect(()=>money(yuanToFen(input))).toThrow()
  })
})
