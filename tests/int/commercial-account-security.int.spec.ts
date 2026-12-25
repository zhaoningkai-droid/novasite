// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const state=vi.hoisted(()=>({login:vi.fn(),update:vi.fn(),getMe:vi.fn()}))
vi.mock('payload',()=>({getPayload:async()=>({login:state.login,update:state.update})}))
vi.mock('@payload-config',()=>({default:{}}))
vi.mock('@/utilities/getMeUser',()=>({getMeUser:state.getMe}))
import { POST } from '@/app/(workspace)/api/account/password/route'
const request=(origin='http://localhost:3100')=>new Request('http://localhost:3100/api/account/password',{method:'POST',headers:{host:'localhost:3100',origin,'content-type':'application/json'},body:JSON.stringify({current:'synthetic-old-password',password:'synthetic-new-password'})})
beforeEach(()=>{vi.resetAllMocks();state.getMe.mockResolvedValue({user:{id:41,email:'synthetic@example.test'}});state.login.mockResolvedValue({user:{id:41}});state.update.mockResolvedValue({id:41})})
afterEach(()=>vi.unstubAllEnvs())
describe('password changes follow the V1 session invalidation requirement',()=>{
 it('revokes all sessions in the same password update and clears the browser cookie',async()=>{
  const response=await POST(request())
  expect(response.status).toBe(200)
  expect(state.update).toHaveBeenCalledWith(expect.objectContaining({id:41,data:{password:'synthetic-new-password',sessions:[]}}))
  expect(response.headers.get('set-cookie')).toContain('payload-token=; Path=/; Max-Age=0; HttpOnly')
 })
 it('cannot update a password using a wrong current password',async()=>{
  state.login.mockRejectedValue(new Error('invalid'))
  expect((await POST(request())).status).toBe(403)
  expect(state.update).not.toHaveBeenCalled()
 })
 it('does not change an account for a cross-origin request',async()=>{
  expect((await POST(request('https://other.example'))).status).toBe(403)
  expect(state.login).not.toHaveBeenCalled();expect(state.update).not.toHaveBeenCalled()
 })
})
