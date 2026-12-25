// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

let directory: string | undefined
afterEach(async () => { if (directory) await rm(directory,{recursive:true,force:true}); directory = undefined })
async function fixture(state: string, ageHours: number, receipt: boolean) {
 directory = await mkdtemp(join(tmpdir(),'novasite-backup-status-'))
 const job = join(directory,'backup-fixture')
 await mkdir(job,{mode:0o700})
 const date = new Date(Date.now()-ageHours*3600000).toISOString()
 await writeFile(join(job,'job.json'), JSON.stringify({format:'novasite-scheduled-backup-v1',id:'fixture',state,startedAt:date,updatedAt:date,completedAt:date}),{mode:0o600})
 if (receipt) await writeFile(join(job,'upload-receipt.json'),JSON.stringify({state:'remote-verified',id:'fixture'}),{mode:0o600})
}
function status() {
 const result = spawnSync(process.execPath,['scripts/platform-backup.mjs','status'],{
  encoding:'utf8',env:{PATH:process.env.PATH, HOME:process.env.HOME,
   BACKUP_JOB_DIRECTORY:directory, BACKUP_AUTOMATION_ENABLED:'true',BACKUP_STALE_HOURS:'36'},
 })
 return {code:result.status,data:JSON.parse(result.stdout)}
}
describe('local backup status alerts', () => {
 it('reports a recent recorded success',async () => {
  await fixture('remote-verified',1,true)
  expect(status()).toMatchObject({code:0,data:{state:'recorded-healthy',stale:false,cloudRechecked:false}})
 })
 it('alerts on stale success',async () => {
  await fixture('remote-verified',48,true)
  expect(status()).toMatchObject({code:2,data:{state:'attention-required',stale:true}})
 })
 it('rejects a success without a matching receipt',async () => {
  await fixture('remote-verified',1,false)
  expect(status()).toMatchObject({code:2,data:{state:'attention-required',stale:true}})
 })
 it('alerts on a failed job',async () => {
  await fixture('failed',1,false)
  expect(status()).toMatchObject({code:2,data:{state:'attention-required'}})
 })
})
