import { afterEach, expect, it, vi } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { domesticConfirmedSubmitAllowed, domesticWorkbenchSubmitAllowed, runSauBridge } from '../../src/platform/social/sau-bridge'
import { recoverDomesticBeforeHandoff } from '../../src/platform/social/manual-platform'

afterEach(() => vi.unstubAllEnvs())
it('工作台确认提交须独立启用且执行服务模式有效',() => {
  vi.stubEnv('SOCIAL_WORKER_MODE','manual')
  vi.stubEnv('SOCIAL_WORKER_ENABLED','true')
  vi.stubEnv('SOCIAL_DOMESTIC_AUTO_SUBMIT_ENABLED','false')
  expect(domesticWorkbenchSubmitAllowed()).toBe(false)
  vi.stubEnv('SOCIAL_DOMESTIC_AUTO_SUBMIT_ENABLED','true')
  expect(domesticWorkbenchSubmitAllowed()).toBe(true)
  vi.stubEnv('SOCIAL_WORKER_MODE','approved')
  expect(domesticWorkbenchSubmitAllowed()).toBe(false)
})
it.each([true,false])('交接前停止恢复严格核对原计划和账号 %s',async valid => {
  const query=vi.fn(async (sql:string) => {
    if (sql.includes('SELECT p.id,p.state')) return {rows:[{id:'plan',state:'enabled',caption:'文案',file_sha256:'hash'}]}
    if (sql.includes('SELECT t.state,t.attempts')) return {rows:[{state:'unknown',attempts:1,
      error:'未交接发布，账号身份无法核实，请核实平台状态',platform:'kuaishou',external_id:valid?'123':'456',
      account_state:'connected',recent:true,confirmer:9,snapshot:'account_snapshot:kuaishou:123'}]}
    return {rows:[]}
  })
  const release=vi.fn(), pool={connect:async()=>({query,release})}
  const result=recoverDomesticBeforeHandoff(pool as never,7,9,{targetId:'target',planId:'plan',
    externalId:'123',caption:'文案',fileSha256:'hash',confirmed:true})
  if (valid) {
    await expect(result).resolves.toBeUndefined()
    expect(query.mock.calls.some(([sql])=>sql.includes('pre_handoff_aborted'))).toBe(true)
  } else {
    await expect(result).rejects.toThrow('无法证明')
    expect(query.mock.calls.some(([sql])=>sql.includes('UPDATE platform_social'))).toBe(false)
  }
  expect(release).toHaveBeenCalledOnce()
})
it('最终确认仅允许手动执行器明确限定的同一任务',() => {
  const target='00000000-0000-4000-8000-000000000001'
  const other='00000000-0000-4000-8000-000000000002'
  vi.stubEnv('SOCIAL_WORKER_MODE','manual')
  vi.stubEnv('SOCIAL_WORKER_TARGET_IDS',target)
  vi.stubEnv('SOCIAL_DOMESTIC_CONFIRMED_SUBMIT_TARGET_IDS',other)
  expect(domesticConfirmedSubmitAllowed(target)).toBe(false)
  vi.stubEnv('SOCIAL_DOMESTIC_CONFIRMED_SUBMIT_TARGET_IDS',target)
  expect(domesticConfirmedSubmitAllowed(target)).toBe(true)
  expect(domesticConfirmedSubmitAllowed(other)).toBe(false)
  vi.stubEnv('SOCIAL_WORKER_MODE','scheduled')
  expect(domesticConfirmedSubmitAllowed(target)).toBe(false)
})
it.each(['handoff','review-form','review-identity'])('辅助阶段 %s 收到结束请求才通知连接器退出',async stageName => {
  const root = await mkdtemp(path.join(tmpdir(),'novasite-handoff-'))
  try {
    await mkdir(path.join(root,'.venv/bin'),{recursive:true})
    await writeFile(path.join(root,'.venv/bin/python'),`#!/usr/bin/env node
process.on('SIGUSR1',()=>{console.log('NOVASITE_SOCIAL_RESULT={"state":"unknown"}');process.exit(0)})
console.log('NOVASITE_SOCIAL_STAGE=${stageName}')
setTimeout(()=>process.exit(2),15000)
`,{mode:0o755})
    vi.stubEnv('SOCIAL_SAU_ROOT',root)
    vi.stubEnv('SOCIAL_SAU_STATE_ROOT',root)
    vi.stubEnv('SOCIAL_SAU_ALLOW_PUBLISH','true')
    vi.stubEnv('SOCIAL_DOMESTIC_PUBLISH_ENABLED','true')
    const stage = vi.fn(async () => {})
    let checks = 0
    const finish = vi.fn(async () => ++checks >= 2)
    const result = await runSauBridge({tenantId:1,accountId:'00000000-0000-4000-8000-000000000001',
      platform:'kuaishou',action:'publish',assisted:true},undefined,stage,finish)
    expect(result.state).toBe('unknown')
    expect(stage).toHaveBeenCalledWith(stageName === 'handoff' ? '等待本人在平台窗口确认发布' : stageName === 'review-form' ? '等待本人修正平台标题或文案' : '等待核实账号身份')
    expect(finish).toHaveBeenCalledTimes(2)
  } finally { await rm(root,{recursive:true,force:true}) }
},20000)
