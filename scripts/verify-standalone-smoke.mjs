import { spawn } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:net'
import path from 'node:path'
import assert from 'node:assert/strict'
import pg from 'pg'

const base = new URL(process.env.SOCIAL_TEST_DATABASE_URL || 'invalid:')
if (base.protocol !== 'postgres:' || base.hostname !== '127.0.0.1' ||
    base.port !== '15439' || base.pathname !== '/novasite_social_test')
  throw new Error('An isolated social test database is required.')
const db = 'social_smoke_' + randomUUID().replaceAll('-','')
const admin = new pg.Client({connectionString:base.toString()})
await admin.connect()
let child
let output = ''
try {
  await admin.query('CREATE DATABASE "' + db + '"')
  const url = new URL(base)
  url.pathname = '/' + db
  const fixture = new pg.Client({connectionString:url.toString()})
  await fixture.connect()
  try { await fixture.query('CREATE TABLE tenants(id integer primary key)') }
  finally { await fixture.end() }
  const listener = createServer()
  await new Promise(resolve => listener.listen(0,'127.0.0.1',resolve))
  const port = listener.address().port
  await new Promise(resolve => listener.close(resolve))
  const cwd = path.resolve(process.env.NOVASITE_BUILD_DIR || '.next','standalone')
  child = spawn(process.execPath,['server.js'],{cwd,stdio:['ignore','pipe','pipe'],env:{...process.env,
    NODE_ENV:'production',PORT:String(port),HOSTNAME:'127.0.0.1',DATABASE_URL:url.toString(),
    PAYLOAD_SECRET:randomBytes(32).toString('hex'),S3_ENABLED:'false',SOCIAL_WORKER_ENABLED:'false',
    SOCIAL_META_ALLOW_PUBLISH:'false',SOCIAL_SAU_ALLOW_PUBLISH:'false'}})
  for (const stream of [child.stdout,child.stderr])
    stream.on('data', chunk => { output = (output + chunk.toString()).slice(-12000) })
  let health
  for (let i=0;i<15;i++) {
    if (child.exitCode !== null) throw new Error('Standalone exited early.')
    try {
      health = await fetch('http://127.0.0.1:'+port+'/health')
      if (health.ok) break
    } catch {}
    await new Promise(resolve => setTimeout(resolve,1000))
  }
  if (!health?.ok) console.error(output)
  assert(health?.ok,'Health check failed')
  assert.equal((await health.json()).database,'ok')
  const callback = await fetch('http://127.0.0.1:'+port+'/api/social/meta/callback',{redirect:'manual'})
  assert.equal(callback.status,400)
  const workspace = await fetch('http://127.0.0.1:'+port+'/workspace/demo/social/publish',{redirect:'manual'})
  assert([302,303,307,308,401,403].includes(workspace.status),'Workspace must require login')
  console.log('PASS standalone health, callback rejection and workspace access protection')
} finally {
  if (child && child.exitCode === null) {
    child.kill('SIGTERM')
    await new Promise(resolve => child.once('exit',resolve))
  }
  await admin.query('DROP DATABASE IF EXISTS "'+db+'" WITH (FORCE)')
  await admin.end()
}
