// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
const real=vi.hoisted(()=>({find:vi.fn(),get:vi.fn()}))
vi.mock('payload',()=>({getPayload:real.get}))
import { demoDataset, templatePayload, withDemoSource } from '@/platform/commercial/demo-data'
import { originalDemoPath } from '@/platform/commercial/original-preview'

describe('standalone rendering uses request scoped sample data',()=>{
 it('keeps concurrent templates separate and restores real Payload afterward',async()=>{
  real.get.mockResolvedValue(real)
  const a=demoDataset('interior-575-v1'),b=demoDataset('machinery-710-v1')
  const read=async()=>{await Promise.resolve();return (await templatePayload({config:undefined as never})).find({
    collection:'products',limit:1,where:{slug:{equals:'sample-1'}},
  })}
  const [x,y]=await Promise.all([
    withDemoSource(a.source,read),withDemoSource(b.source,read),
  ])
  expect(x.docs[0].title).toContain('装饰五金')
  expect(y.docs[0].title).toContain('驱动组件')
  expect(real.get).not.toHaveBeenCalled()
  expect(await templatePayload({config:undefined as never})).toBe(real)
 })
 it('cannot resolve any real tenant through the sample reader',async()=>{
  const {source}=demoDataset('spec-supply-v1')
  expect((await source.find({collection:'products',where:{tenant:{equals:1}}})).docs).toEqual([])
  expect((await source.find({collection:'users'})).docs).toEqual([])
  expect((await source.find({collection:'tenants'})).docs).toEqual([])
 })
 it('uses real category and pagination behavior within the samples',async()=>{
  const {source}=demoDataset('precision-light-v1')
  const filtered=await source.find({collection:'products',where:{category:{equals:1}},limit:2,page:2})
  expect(filtered.totalDocs).toBe(3)
  expect(filtered.docs).toHaveLength(1)
  expect(filtered.docs[0].category.id).toBe(1)
 })
 it('routes all 14 commercial templates to standalone anonymous demos',()=>{
  const keys=[
   'power-engineering-v1','precision-light-v1','executive-industrial-pro-v1','atelier-industry-v1',
   'allynav-v1','interior-575-v1','power-705-v1','autoparts-571-v1','machinery-710-v1',
   'solar-test-655-v1','plush-607-v1','plush-712-v1','trinasolar-energy-v1','spec-supply-v1',
  ]
  for(const key of keys){
   expect(originalDemoPath(key,'zh')).toMatch(/^\/template-demo\//)
  }
 })
})
