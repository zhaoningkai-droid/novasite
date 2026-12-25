import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const root = await mkdtemp(join(tmpdir(),'novasite-integrity-'))
const source = join(root,'source'), backups = join(root,'backups'), target = join(root,'novasite-media-restore-test')
const run = args => spawnSync(process.execPath,['scripts/platform-media.mjs',...args],{
 encoding:'utf8',env:{PATH:process.env.PATH,HOME:process.env.HOME},
})
try {
 await mkdir(source,{mode:0o700})
 await mkdir(backups,{mode:0o700})
 await writeFile(join(source,'fixture.png'),Buffer.from('isolated fixture bytes'),{mode:0o600})
 const backup = run(['backup-local','--source',source,'--directory',backups,'--label','integrity','--maintenance-window-confirmed'])
 assert.equal(backup.status,0,backup.stderr)
 let directory
 for (const name of await readdir(backups)) {
  try {
   const manifest = JSON.parse(await readFile(join(backups,name,'manifest.json'),'utf8'))
   if (manifest.state === 'backup-created') directory = join(backups,name)
  } catch { /* ignore non-backup entries */ }
 }
 assert.ok(directory)
 const manifest = JSON.parse(await readFile(join(directory,'manifest.json'),'utf8'))
 const archive = join(directory,manifest.objects[0].archive)
 const data = await readFile(archive)
 data[0] ^= 0xff
 await writeFile(archive,data)
 const restore = run(['restore-copy','--backup',directory,'--target',target,'--apply','--isolated-target-approved'])
 assert.notEqual(restore.status,0)
 assert.match(restore.stderr,/SHA-256/)
 await assert.rejects(access(target))
 console.log('Corrupt media backup rejected before restore target creation')
} finally { await rm(root,{recursive:true,force:true}) }
