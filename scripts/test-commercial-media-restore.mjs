import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const root=await mkdtemp(join(tmpdir(),'novasite-media-rehearsal-'))
const source=join(root,'source'), backups=join(root,'backups'), target=join(root,'novasite-media-restore-test')
const run=(...args)=>JSON.parse(execFileSync(process.execPath,['scripts/platform-media.mjs',...args],{
  encoding:'utf8',env:{PATH:process.env.PATH,HOME:process.env.HOME},stdio:['ignore','pipe','pipe']
}))
try {
  await mkdir(source,{mode:0o700}); await mkdir(backups,{mode:0o700})
  await mkdir(join(source,'nested')); await writeFile(join(source,'nested','sample.png'),Buffer.from('synthetic-image-fixture'))
  const backup=run('backup-local','--source',source,'--directory',backups,'--label','commercial-test','--maintenance-window-confirmed')
  assert.equal(backup.state,'backup-created')
  const plan=run('restore-plan','--backup',backup.directory,'--target',target)
  assert.equal(plan.targetWritten,false)
  const restored=run('restore-copy','--backup',backup.directory,'--target',target,'--apply','--isolated-target-approved')
  assert.deepEqual(await readFile(join(target,'files','nested','sample.png')),await readFile(join(source,'nested','sample.png')))
  assert.throws(()=>run('restore-copy','--backup',backup.directory,'--target',target,'--apply','--isolated-target-approved'))
  console.log('Synthetic media backup, isolated restore, byte comparison and overwrite refusal passed')
} finally { await rm(root,{recursive:true,force:true}) }
