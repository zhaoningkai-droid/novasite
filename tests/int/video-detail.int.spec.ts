import {createElement} from 'react'
import {render, screen, cleanup, fireEvent} from '@testing-library/react'
import {vi, it, expect, afterEach} from 'vitest'
import {VideoProjectDetailClient} from '@/platform/components/VideoWorkspace/VideoProjectDetailClient'
import {getDefaultAudioSpec,getDefaultStyleSpec} from '@/platform/video/presets'
vi.mock('next/navigation',()=>({useSearchParams:()=>new URLSearchParams()}))
const item = {id:'project',status:'running',title:'任务标题',revision:1,spentCny:0,maxBudgetCny:3,
  audioSpec:getDefaultAudioSpec(),styleSpec:getDefaultStyleSpec(),manifest:{shots:[]}}
const page = (initialProject?:unknown)=>createElement(VideoProjectDetailClient,{
  company:{id:36,slug:'sample'} as never,projectId:item.id,initialProject:initialProject as never})
afterEach(()=>{cleanup();vi.unstubAllGlobals()})
it('keeps the server result when both reads fail',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error("Cannot read properties of undefined (reading 'id')")))
  render(page(item))
  expect(screen.getByText('任务标题')).toBeTruthy()
  expect(await screen.findByText(/任务状态更新失败/)).toBeTruthy()
})
it('recovers from an invalid response without creating another project',async()=>{
  const fetcher=vi.fn().mockImplementation(async()=>Response.json({}))
  vi.stubGlobal('fetch',fetcher)
  render(page())
  fireEvent.click(await screen.findByText('重新加载'))
  fetcher.mockImplementation(async()=>Response.json({item}))
  expect(await screen.findByText('任务标题')).toBeTruthy()
  expect(fetcher.mock.calls.every(([,init])=>!init.method)).toBe(true)
})
