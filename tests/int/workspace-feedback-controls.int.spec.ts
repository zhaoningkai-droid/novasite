import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { WorkspaceFeedback } from '@/platform/components/TransientNotice/WorkspaceFeedback'
let root:Root|undefined
let mount:HTMLDivElement|undefined
let source:HTMLDivElement|undefined
afterEach(async()=>{if(root)await act(async()=>root!.unmount());mount?.remove();source?.remove();root=undefined})
async function renderError(content:string) {
 mount=document.createElement('div');document.body.append(mount);root=createRoot(mount)
 await act(async()=>{root!.render(createElement(WorkspaceFeedback))})
 source=document.createElement('div');source.setAttribute('role','alert');source.innerHTML=content
 await act(async()=>{document.body.append(source!)})
 return source
}
describe('workspace errors preserve actions needed to recover',()=>{
 it('does not hide a retry button inside an error panel',async()=>{
  const panel=await renderError('<p>读取失败</p><button>重新读取</button>')
  expect(panel.hasAttribute('data-workspace-error-source')).toBe(false)
  expect(panel.querySelector('button')?.textContent).toBe('重新读取')
 })
 it('does not hide an error with a login or recovery link',async()=>{
  const panel=await renderError('<p>登录过期</p><a href="/login">重新登录</a>')
  expect(panel.hasAttribute('data-workspace-error-source')).toBe(false)
 })
 it('retains the original toast behavior for plain error messages',async()=>{
  const panel=await renderError('保存失败')
  expect(panel.dataset.workspaceErrorSource).toBe('true')
 })
})
