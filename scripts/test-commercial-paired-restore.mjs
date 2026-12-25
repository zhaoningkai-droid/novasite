import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'

const url = new URL(process.env.TEST_COMMERCIAL_DATABASE_URL || 'http://invalid')
if (!['127.0.0.1','localhost'].includes(url.hostname) || url.pathname !== '/commercial_app' || url.port !== '63150')
  throw new Error('Requires the isolated local commercial_app on port 63150')
const suffix = randomBytes(6).toString('hex')
const source = 'commercial_pair_' + suffix, target = 'novasite_restore_' + suffix
const adminURL = new URL(url); adminURL.pathname = '/postgres'
const admin = new pg.Pool({ connectionString: adminURL.toString() })
const dbURL = name => {
  const result = new URL(url)
  result.username = result.username || 'postgres'
  result.password = 'local-test-only'
  result.pathname = '/' + name
  result.search = '?sslmode=disable'
  return result.toString()
}
const created = []
async function businessFingerprint(pool) {
  const tables = (await pool.query(`SELECT table_schema,table_name FROM information_schema.tables
    WHERE table_type='BASE TABLE' AND (
      table_schema IN ('platform_commercial','platform_jobs') OR
      (table_schema='public' AND table_name IN
        ('tenants','tenants_locales','tenants_enabled_locales','users','users_roles','users_tenants',
         'templates','products','products_locales','product_categories','media','leads')))
    ORDER BY table_schema,table_name`)).rows
  assert.ok(tables.length >= 25)
  const result = {}
  for (const {table_schema:s,table_name:t} of tables) {
    assert.match(s,/^[a-z_]+$/); assert.match(t,/^[a-z_]+$/)
    result[s+'.'+t] = (await pool.query(`SELECT count(*)::text AS count,
      md5(coalesce(string_agg(md5(row_to_json(r)::text),'' ORDER BY md5(row_to_json(r)::text)),'')) AS digest
      FROM "${s}"."${t}" r`)).rows[0]
  }
  return result
}
const root = await mkdtemp(join(tmpdir(), 'novasite-paired-'))
const run = (script, args, env = {}) => execFileSync(process.execPath, ['scripts/' + script, ...args], {
  encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME,
    POSTGRES_TOOLS_RUNTIME: 'local', POSTGRES_TOOLS_BIN_DIR: process.env.POSTGRES_TOOLS_BIN_DIR,
    DATABASE_URL: dbURL(source), RESTORE_DATABASE_URL: dbURL(target), ...env }, stdio: ['ignore','pipe','pipe'],
})
try {
  // Only newly created databases are modified or removed.
  await admin.query('CREATE DATABASE ' + source + ' TEMPLATE commercial_app')
  created.push(source)
  await admin.query('CREATE DATABASE ' + target + ' TEMPLATE template0')
  created.push(target)
  const original = new pg.Pool({ connectionString: dbURL(source), ssl: false })
  const mediaSource = join(root,'media-source'), backups = join(root,'backups')
  await mkdir(mediaSource,{mode:0o700}); await mkdir(backups,{mode:0o700})
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
  await writeFile(join(mediaSource,'fixture.png'),png,{mode:0o600})
  let mediaID
  let tenantSlug
  let counts, fingerprint
  try {
    const tenantRow = (await original.query('SELECT id,slug FROM tenants ORDER BY id LIMIT 1')).rows[0]
    const tenant = tenantRow.id
    tenantSlug = 'paired-restore-' + suffix
    mediaID = (await original.query(
      "INSERT INTO media(tenant_id,alt,filename,mime_type,filesize,url) VALUES($1,'paired fixture','fixture.png','image/png',$2,'/media/fixture.png') RETURNING id",
      [tenant,png.length])).rows[0].id
    await original.query("UPDATE tenants SET branding_logo_id=$1,status='published',slug=$3 WHERE id=$2",[mediaID,tenant,tenantSlug])
    counts = (await original.query('SELECT (SELECT count(*) FROM tenants) tenants,(SELECT count(*) FROM users) users,(SELECT count(*) FROM platform_commercial.clients) clients')).rows[0]
    fingerprint = await businessFingerprint(original)
  } finally { await original.end() }
  run('platform-media.mjs',['backup-local','--source',mediaSource,'--directory',backups,'--label','paired-test','--maintenance-window-confirmed'])
  const mediaBackup = (await readdir(backups)).find(name=>name.startsWith('media-'))
  assert.ok(mediaBackup)
  run('platform-database.mjs',['backup','--confirm-database',source,'--directory',backups,'--label','paired-test','--media-checkpoint',suffix])
  let databaseBackup
  for (const name of await readdir(backups)) {
    try {
      const manifest=JSON.parse(await readFile(join(backups,name,'manifest.json'),'utf8'))
      if (manifest.format==='novasite-database-backup-v1') databaseBackup=join(backups,name)
    } catch {}
  }
  assert.ok(databaseBackup)
  run('platform-database.mjs',['restore-copy','--backup',databaseBackup,'--target-database',target,'--directory',backups,'--apply','--isolated-target-approved'])
  const mediaTarget=join(root,'novasite-media-restore-paired')
  run('platform-media.mjs',['restore-copy','--backup',join(backups,mediaBackup),'--target',mediaTarget,'--apply','--isolated-target-approved'])
  const restored=new pg.Pool({connectionString:dbURL(target),ssl:false})
  try {
    const actual=(await restored.query('SELECT (SELECT count(*) FROM tenants) tenants,(SELECT count(*) FROM users) users,(SELECT count(*) FROM platform_commercial.clients) clients')).rows[0]
    assert.deepEqual(actual,counts)
    assert.deepEqual(await businessFingerprint(restored),fingerprint)
    const media=(await restored.query('SELECT filename,filesize FROM media WHERE id=$1',[mediaID])).rows[0]
    assert.equal(media.filename,'fixture.png')
    assert.equal(Number(media.filesize),png.length)
    assert.deepEqual(await readFile(join(mediaTarget,'files',media.filename)),png)
  } finally { await restored.end() }
  const server = spawn('./node_modules/.bin/next',['dev','--webpack','--hostname','127.0.0.1','--port','3201'], {
    env: { PATH: process.env.PATH, HOME: process.env.HOME, DATABASE_URL:dbURL(target),
      PAYLOAD_SECRET:'local-test-secret-not-production', NOVASITE_DISABLE_SCHEMA_PUSH:'true',
      NOVASITE_COMMERCIAL_V1:'true', PLATFORM_DOMAINS_ENABLED:'false', S3_ENABLED:'false',
      INQUIRY_NOTIFICATIONS_ENABLED:'false', MEDIA_ACCESS_CONTROL_ENABLED:'true',
      MEDIA_PRIVATE_DIRECTORY:join(mediaTarget,'files'), NOVASITE_BUILD_DIR:'.next-commercial-restore-test',
      NEXT_TELEMETRY_DISABLED:'1' }, stdio:'ignore',
  })
  try {
    const origin='http://127.0.0.1:3201'
    let ready=false
    for (let i=0;i<120;i++) {
      if (server.exitCode!==null) throw new Error('Restored application exited before readiness')
      try { const response=await fetch(origin+'/api/media/file/fixture.png',{signal:AbortSignal.timeout(5000)})
        if (response.status===200) { assert.deepEqual(Buffer.from(await response.arrayBuffer()),png); ready=true; break }
      } catch { /* Wait for local Next compilation. */ }
      await new Promise(resolve=>setTimeout(resolve,1000))
    }
    assert.ok(ready,'Restored media must be served by the application')
    const page=await fetch(origin+'/s/'+tenantSlug+'/zh',{signal:AbortSignal.timeout(60000)})
    assert.equal(page.status,200,'Restored website must open')
    assert.match(await page.text(),/fixture.png/)
  } finally {
    server.kill('SIGTERM')
    if (server.exitCode===null) await new Promise(resolve=>server.once('exit',resolve))
  }
  console.log('Paired database/media restore, business counts, image bytes and restored website HTTP passed')
} finally {
  for (const name of created.reverse()) await admin.query('DROP DATABASE ' + name).catch(()=>{})
  await admin.end()
  await rm(root,{recursive:true,force:true})
}
