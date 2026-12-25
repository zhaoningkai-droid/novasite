import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const url = new URL(process.env.SOCIAL_TEST_DATABASE_URL || 'invalid:')
if (url.protocol !== 'postgres:' || url.hostname !== '127.0.0.1' ||
    url.port !== '15439' || url.pathname !== '/novasite_social_test')
  throw new Error('Isolated social test database required')
const dir = await mkdtemp(path.join(tmpdir(),'novasite-social-worker-'))
const child = spawn(process.execPath,['--import','./scripts/verify-v1-node-style-hook.mjs','--import','tsx',
  'scripts/run-social-worker.mts'],{stdio:'ignore',env:{
    PATH:process.env.PATH,HOME:process.env.HOME,LANG:process.env.LANG,
    NODE_ENV:'production',DATABASE_URL:url.toString(),PAYLOAD_SECRET:randomBytes(32).toString('hex'),
    DATABASE_TLS_ENABLED:'false',S3_ENABLED:'false',PLATFORM_DOMAINS_ENABLED:'false',
    SOCIAL_WORKER_ENABLED:'true',SOCIAL_WORKER_MODE:'manual',SOCIAL_WORKER_STATE_DIRECTORY:dir,
    SOCIAL_SAU_ALLOW_PUBLISH:'false',SOCIAL_DOUYIN_PUBLISH_ENABLED:'false',
    SOCIAL_CHANNELS_PUBLISH_ENABLED:'false',SOCIAL_META_ALLOW_PUBLISH:'false',
  }})
const exited = new Promise<number|null>((resolve,reject) => {
  child.once('exit',resolve); child.once('error',reject)
})
try {
  let heartbeat:{mode?:string;at?:number}|undefined
  for (let i=0;i<120;i++) {
    if (child.exitCode !== null || child.signalCode !== null) throw new Error('Worker exited before heartbeat')
    try { heartbeat = JSON.parse(await readFile(path.join(dir,'heartbeat.json'),'utf8')) } catch {}
    if (heartbeat?.mode === 'manual' && Date.now() - Number(heartbeat.at) < 30000) break
    await delay(500)
  }
  assert.equal(heartbeat?.mode,'manual','worker must publish a fresh heartbeat')
  child.kill('SIGTERM')
  const result = await Promise.race([exited,delay(15000,undefined,{ref:false}).then(() => 'timeout' as const)])
  assert.equal(result,0,'worker must shut down cleanly')
  console.log('PASS isolated worker startup, heartbeat and graceful shutdown with sending disabled')
} finally {
  if (child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await exited.catch(() => {}) }
  await rm(dir,{recursive:true,force:true})
}
