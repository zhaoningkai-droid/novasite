import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,chmod,symlink,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {sauSetupIssues} from '../src/platform/social/sau-setup'

const dir=await mkdtemp(path.join(tmpdir(),'novasite-sau-setup-test-'))
try {
  delete process.env.SOCIAL_SAU_ROOT
  delete process.env.SOCIAL_SAU_STATE_ROOT
  assert.equal((await sauSetupIssues()).length,2)
  const root=path.join(dir,'connector'), state=path.join(dir,'state')
  await mkdir(path.join(root,'.venv','bin'),{recursive:true})
  await writeFile(path.join(root,'.venv','bin','python'),'fixture',{mode:0o700})
  await writeFile(path.join(root,'conf.py'),'fixture')
  process.env.SOCIAL_SAU_ROOT=root
  process.env.SOCIAL_SAU_STATE_ROOT=state
  assert.deepEqual(await sauSetupIssues(),[],'new private state can be created')
  await mkdir(state,{mode:0o700})
  assert.deepEqual(await sauSetupIssues(),[])
  await chmod(state,0o755)
  assert.equal((await sauSetupIssues()).length,1,'shared state directory rejected')
  await chmod(state,0o700)
  await symlink(state,path.join(dir,'linked-state'))
  process.env.SOCIAL_SAU_STATE_ROOT=path.join(dir,'linked-state')
  assert.equal((await sauSetupIssues()).length,1,'state symlink rejected')
  process.env.SOCIAL_SAU_STATE_ROOT=path.resolve('public','private-state')
  assert.equal((await sauSetupIssues()).length,1,'public state rejected')
  process.env.SOCIAL_SAU_STATE_ROOT=state
  await chmod(path.join(root,'.venv','bin','python'),0o600)
  assert.equal((await sauSetupIssues()).length,1,'missing executable rejected')
  console.log('PASS local connector setup diagnostics')
} finally {await rm(dir,{recursive:true,force:true})}
