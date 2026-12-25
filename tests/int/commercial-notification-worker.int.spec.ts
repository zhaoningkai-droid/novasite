// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'

const mocks = vi.hoisted(() => ({
 query: vi.fn(), sendMail: vi.fn(), close: vi.fn(), createTransport: vi.fn(),
}))
vi.mock('@/platform/inquiry/persist', () => ({
 inquiryPersistenceEnabled: () => true,
 inquiryNotificationsEnabled: () => true,
 inquiryPool: () => ({query:mocks.query}),
}))
vi.mock('nodemailer', () => ({default:{createTransport:mocks.createTransport}}))
import { runOneInquiryNotification } from '@/platform/inquiry/notifications'

const payload = {
 findByID: async () => ({name:'Test tenant',contact:{email:'recipient@example.test'}}),
 find: async () => ({docs:[{id:7,name:'Visitor',email:'visitor@example.test',message:'Test'}]}),
} as unknown as Payload

describe('isolated notification worker', () => {
 beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('NOVASITE_COMMERCIAL_V1','false')
  vi.stubEnv('SMTP_HOST','smtp.example.test')
  vi.stubEnv('SMTP_PORT','465')
  vi.stubEnv('SMTP_FROM_ADDRESS','sender@example.test')
  vi.stubEnv('SMTP_USER','test')
  vi.stubEnv('SMTP_PASSWORD','test')
  mocks.createTransport.mockReturnValue({sendMail:mocks.sendMail,close:mocks.close})
  mocks.query.mockImplementation(async (sql:string) => sql.includes('WITH candidate')
   ? {rows:[{id:'job',tenant_id:1,lead_id:7,attempts:1}],rowCount:1} : {rows:[],rowCount:1})
 })
 afterEach(() => vi.unstubAllEnvs())
 function finish() {
  const call = mocks.query.mock.calls.find(([sql]) => String(sql).includes('SET status=$3'))
  expect(call).toBeTruthy()
  return call![1]
 }
 function commercialRecipient(email:string|null,confirmed:string|null) {
  vi.stubEnv('NOVASITE_COMMERCIAL_V1','true')
  const previous=mocks.query.getMockImplementation()!
  mocks.query.mockImplementation((sql:string,...args:any[])=>sql.includes('SELECT to_jsonb(c)')?Promise.resolve({rows:[{email,confirmed}],rowCount:1}):previous(sql,...args))
 }
 it('uses the confirmed commercial destination instead of the customer-editable public email',async()=>{
  commercialRecipient('confirmed@example.test','2026-12-01T00:00:00Z')
  mocks.sendMail.mockResolvedValue({accepted:['confirmed@example.test']})
  await runOneInquiryNotification(payload)
  expect(mocks.sendMail.mock.calls[0][0].to).toBe('confirmed@example.test')
 })
 it('retains the lead but sends no commercial notification until the recipient has been confirmed',async()=>{
  commercialRecipient(null,null)
  await runOneInquiryNotification(payload)
  expect(mocks.sendMail).not.toHaveBeenCalled()
  expect(finish().slice(2,4)).toEqual(['failed','RECIPIENT_NOT_CONFIRMED'])
 })
 it('records SMTP acceptance for the tenant recipient', async () => {
  mocks.sendMail.mockResolvedValue({accepted:['recipient@example.test']})
  expect(await runOneInquiryNotification(payload)).toBe(true)
  expect(mocks.sendMail).toHaveBeenCalledOnce()
  expect(mocks.sendMail.mock.calls[0][0].to).toBe('recipient@example.test')
  expect(finish().slice(2,4)).toEqual(['accepted',null])
 })
 it('schedules a temporary rejection for retry', async () => {
  mocks.sendMail.mockRejectedValue({responseCode:451})
  await runOneInquiryNotification(payload)
  expect(finish().slice(2)).toEqual(['retry','SMTP_451',60])
 })
 it('records permanent rejection without retry', async () => {
  mocks.sendMail.mockRejectedValue({responseCode:550})
  await runOneInquiryNotification(payload)
  expect(finish().slice(2)).toEqual(['failed','SMTP_550',0])
 })
 it('does not resubmit an unknown DATA acknowledgement', async () => {
  mocks.sendMail.mockRejectedValue({code:'ETIMEDOUT',command:'DATA'})
  await runOneInquiryNotification(payload)
  expect(finish().slice(2)).toEqual(['ambiguous','ETIMEDOUT',0])
  expect(mocks.sendMail).toHaveBeenCalledOnce()
 })
 it('does not claim or send when configuration is missing', async () => {
  vi.stubEnv('SMTP_HOST','')
  await expect(runOneInquiryNotification(payload)).rejects.toThrow('Missing notification setting')
  expect(mocks.query).not.toHaveBeenCalled()
  expect(mocks.sendMail).not.toHaveBeenCalled()
 })
})
