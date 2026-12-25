// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { failureDisposition } from '@/platform/inquiry/notifications'
describe('inquiry notification failure handling',()=>{
  it('retries temporary SMTP rejection and stops permanent rejection',()=>{
    expect(failureDisposition({responseCode:451})).toEqual({retry:true,ambiguous:false,code:'SMTP_451'})
    expect(failureDisposition({responseCode:550})).toEqual({retry:false,ambiguous:false,code:'SMTP_550'})
  })
  it('does not retry an unknown delivery after DATA',()=>{
    expect(failureDisposition({code:'ETIMEDOUT',command:'DATA'})).toEqual({retry:false,ambiguous:true,code:'ETIMEDOUT'})
  })
  it('retries connection errors and stops authentication errors',()=>{
    expect(failureDisposition({code:'EDNS'}).retry).toBe(true)
    expect(failureDisposition({code:'EAUTH'}).retry).toBe(false)
  })
})
