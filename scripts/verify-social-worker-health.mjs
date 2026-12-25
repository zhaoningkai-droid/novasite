import assert from 'node:assert/strict'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const helper=fileURLToPath(new URL('./social-worker-health.mjs',import.meta.url))
const directory=await mkdtemp(path.join(tmpdir(),'novasite-health-test-'))
const check=(since=0)=>spawnSync(process.execPath,[helper,directory,String(since)]).status
try {
  assert.equal(check(),1,'missing heartbeat')
  const write=async value=>writeFile(path.join(directory,'heartbeat.json'),JSON.stringify(value))
  await write({mode:'manual',at:Date.now()})
  assert.equal(check(),0,'fresh manual heartbeat')
  assert.equal(check(Date.now()+60000),1,'previous process heartbeat')
  await write({mode:'manual',at:Date.now()-31000})
  assert.equal(check(),1,'stale heartbeat')
  await write({mode:'manual',at:Date.now()+60000})
  assert.equal(check(),1,'future heartbeat')
  await write({mode:'approved',at:Date.now()})
  assert.equal(check(),1,'wrong worker mode')
  await writeFile(path.join(directory,'heartbeat.json'),'{')
  assert.equal(check(),1,'invalid heartbeat')
  console.log('PASS social worker readiness checks')
} finally {await rm(directory,{recursive:true,force:true})}
