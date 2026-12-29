// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
const state=vi.hoisted(()=>({create:vi.fn(),invite:vi.fn(),find:vi.fn(),findByID:vi.fn(),query:vi.fn(),connect:vi.fn(),release:vi.fn(),prior:null as any,navigation:true,emailTaken:false,clientExists:false,initialStage:''}))
vi.mock('@/platform/commercial/server',async()=>({
 ...(await import('@/platform/commercial/validation')),
 commercialAdmin:async()=>({pool:{query:state.query,connect:state.connect},payload:{findByID:state.findByID,find:state.find}}),
}))
vi.mock('@/app/(workspace)/api/workspace/companies/route',()=>({POST:state.create}))
vi.mock('@/platform/commercial/invites',()=>({issueInvite:state.invite}))
import { provisionClient } from '@/platform/commercial/provision'
const input=()=>({name:'Synthetic company',slug:'audit-company',email:'client@example.test',templateId:1,plan:'basic',tier:'activity',dealFen:49900,locales:['zh'],requestId:randomUUID()})
beforeEach(()=>{
 vi.resetAllMocks();state.prior=null;state.navigation=true;state.emailTaken=false;state.clientExists=false;state.initialStage=''
 state.query.mockImplementation(async(sql:string,values:any[]=[])=>{
  if(sql.includes('SELECT * FROM platform_commercial.provision')) return {rows:state.prior?[state.prior]:[]}
  if(sql.includes('SELECT count(*)::int')) return {rows:[{n:0}]}
  if(sql.includes('SELECT c.locale')) return {rows:[{locale:'zh'}],rowCount:1}
  if(sql.includes('FROM platform_commercial.clients WHERE tenant_id')) return {rows:state.clientExists?[{plan:'standard',deal_fen:89900,offer_snapshot:{}}]:[],rowCount:state.clientExists?1:0}
  if(sql.includes('INSERT INTO platform_commercial.provision')) { state.initialStage=values[3];state.prior={tenant_id:values[2],digest:values[1],stage:values[3]} }
  if(sql.includes("SET stage='navigation-pending'")) state.prior.stage='navigation-pending'
  if(sql.includes("SET stage='complete'")) state.prior.stage='complete'
  return {rows:[],rowCount:1}
 })
 state.connect.mockResolvedValue({query:state.query,release:state.release})
 state.find.mockImplementation(async({collection}:any)=>({docs:collection==='users'?(state.emailTaken?[{id:1}]:[]):(state.navigation?[{localeCode:'zh'}]:[])}))
 state.findByID.mockImplementation(async({collection}:any)=>collection==='templates'
  ? {id:1,status:'published'}
  : {id:43,status:'building',slug:'audit-company',name:'Synthetic company',selectedTemplate:1,defaultLocale:'zh',enabledLocales:['zh']})
 state.create.mockResolvedValue(Response.json({company:{id:42}},{status:201}))
 state.invite.mockResolvedValue({path:'/activate?token=synthetic-only',email:'client@example.test'})
})
describe('recoverable opening of a customer website',()=>{
 it.each([{contactName:'x'.repeat(251)},{contactMethod:'x'.repeat(251)},{source:'x'.repeat(251)},{slug:'demo'},{locales:['zh','unsupported']}])('rejects invalid input before creating any company: %j',async patch=>{
  await expect(provisionClient({...input(),...patch})).rejects.toThrow()
  expect(state.create).not.toHaveBeenCalled();expect(state.connect).not.toHaveBeenCalled()
 })
 it('rejects an already-used login email before creating an orphan company',async()=>{
  state.emailTaken=true
  await expect(provisionClient(input())).rejects.toThrow('邮箱已用于其他账号')
  expect(state.create).not.toHaveBeenCalled();expect(state.release).toHaveBeenCalled()
 })
 it('keeps the company and request after partial initialization and resumes without duplication',async()=>{
  const request=input();state.navigation=false
  await expect(provisionClient(request)).rejects.toThrow('导航初始化未完成')
  expect(state.prior.stage).toBe('navigation-pending');expect(state.invite).not.toHaveBeenCalled()
  state.navigation=true
  expect((await provisionClient(request)).tenantId).toBe(42)
  expect(state.create).toHaveBeenCalledOnce();expect(state.invite).toHaveBeenCalledOnce()
  expect((await provisionClient(request)).replayed).toBe(true)
  expect(state.create).toHaveBeenCalledOnce()
 })
 it('does not silently reuse the same request number with changed contact details',async()=>{
  const request=input();await provisionClient(request)
  await expect(provisionClient({...request,contactName:'different person'})).rejects.toThrow('请求编号已用于其他内容')
  expect(state.create).toHaveBeenCalledOnce()
 })
 it('links an existing AI preview tenant without creating a second company',async()=>{
  const request={...input(),existingTenantId:43}
  const result=await provisionClient(request)
  expect(result.tenantId).toBe(43)
  expect(state.create).not.toHaveBeenCalled()
  expect(state.initialStage).toBe('tenant-linked')
  expect(state.invite).toHaveBeenCalledOnce()
 })
 it('refuses to link a preview tenant already in the commercial client register',async()=>{
  state.clientExists=true
  await expect(provisionClient({...input(),existingTenantId:43})).rejects.toThrow('已关联不同商业订单')
  expect(state.create).not.toHaveBeenCalled()
  expect(state.invite).not.toHaveBeenCalled()
 })
})
