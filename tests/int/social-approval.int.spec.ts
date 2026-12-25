import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, writeFile, chmod, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { matchesSocialApproval, readSocialApprovals, socialApprovalDigest } from '../../src/platform/social/approval'
let dir:string | undefined
afterEach(async () => { if (dir) await rm(dir,{recursive:true,force:true}); dir=undefined })
const input = {approvalRound:'0',tenantId:1,targetId:'target',accountId:'account',externalId:'123',platform:'facebook',
  assetId:'asset',fileSha256:'a'.repeat(64),caption:'文案',publishAt:'2026-12-16T00:00:00Z'}
describe('联调授权绑定',() => {
  it('修改公司、账号、视频、文案或时间后拒绝旧授权',() => {
    const digest = socialApprovalDigest(input)
    expect(matchesSocialApproval(input,digest)).toBe(true)
    for (const change of [{approvalRound:'1'},{tenantId:2},{accountId:'other'},{externalId:'456'},{platform:'instagram'},
      {assetId:'other'},{fileSha256:'b'.repeat(64)},{caption:'新文案'},{publishAt:'2026-12-17T00:00:00Z'}])
      expect(matchesSocialApproval({...input,...change},digest)).toBe(false)
  })
  it('拒绝权限过宽或重复的授权文件',async () => {
    dir=await mkdtemp(path.join(tmpdir(),'social-approval-test-'))
    const file=path.join(dir,'approvals.json')
    const entry={targetId:'00000000-0000-4000-8000-000000000001',digest:socialApprovalDigest(input)}
    await writeFile(file,JSON.stringify([entry]),{mode:0o600})
    expect((await readSocialApprovals(file)).size).toBe(1)
    await chmod(file,0o644)
    await expect(readSocialApprovals(file)).rejects.toThrow()
    await chmod(file,0o600); await writeFile(file,JSON.stringify([entry,entry]))
    await expect(readSocialApprovals(file)).rejects.toThrow()
  })
})
