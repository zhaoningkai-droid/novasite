import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import pg from 'pg'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { registerSocialAsset, verifyAssetVersion } from '../src/platform/social/asset-version'
import { socialFileHash } from '../src/platform/social/media-file'
import { createSocialPlan, deleteSocialAsset } from '../src/platform/social/plans'

const url = new URL(process.env.SOCIAL_TEST_DATABASE_URL || 'invalid:')
if (url.protocol !== 'postgres:' || url.hostname !== '127.0.0.1' || url.port !== '15439' ||
    url.pathname !== '/novasite_social_test') throw new Error('Isolated test database required')
const pool = new pg.Pool({connectionString:url.toString()})
const db = pool as unknown as PostgresAdapter['pool']
const dir = await mkdtemp(path.join(tmpdir(),'social-asset-test-'))
const ids = new Set<string>()
const file = path.join(dir,'sample.mp4')
const project = randomUUID(), account = randomUUID(), requestKey = randomUUID()
const connection = await pool.connect()
try {
  process.env.MEDIA_ACCESS_CONTROL_ENABLED='true'
  process.env.MEDIA_PRIVATE_DIRECTORY=dir
  delete process.env.S3_ENABLED
  await writeFile(file,'version1')
  const digest = await socialFileHash(file)
  const original = {file_bytes:'8',file_sha256:digest}
  await verifyAssetVersion('sample.mp4',original)
  await writeFile(file,'version2')
  await assert.rejects(verifyAssetVersion('sample.mp4',original),/内容已变更/)
  await writeFile(file,'short')
  await assert.rejects(verifyAssetVersion('sample.mp4',original),/内容已变更/)
  await unlink(file)
  await assert.rejects(verifyAssetVersion('sample.mp4',original),/文件不可用/)
  await assert.rejects(verifyAssetVersion('sample.mp4',{...original,file_sha256:null}),/缺少版本/)
  console.log('PASS unchanged, same-size replacement, resized, missing and legacy video')
  const standalone = {connect:async () => {
    const client = await pool.connect()
    await client.query('CREATE TEMP TABLE IF NOT EXISTS clip_fixture (tenant_id int,deliverables jsonb)')
    return {
      query:(sql:string,args:unknown[]) => client.query(sql.replace('platform_video.projects','pg_temp.clip_fixture'),args),
      release:()=>client.release(),
    }
  }} as unknown as PostgresAdapter['pool']
  const save = async () => {
    const id = await registerSocialAsset(standalone,1,42,null,null,digest,8)
    ids.add(id)
    return id
  }
  const [first,second] = await Promise.all([save(),save()])
  assert.equal(first,second)
  await deleteSocialAsset(db,1,first)
  assert.notEqual(await save(),first)
  console.log('PASS concurrent registration reuses active asset and never revives a deleted asset')
  // The isolated social DB has no video schema. Only this connection sees the temporary fixture.
  await connection.query('CREATE TEMP TABLE clip_fixture (id uuid,tenant_id int,status text,revision int,approved_revision int,deliverables jsonb)')
  await connection.query("INSERT INTO clip_fixture VALUES ($1,1,'approved',5,5,$2)",[project,{videoMediaId:42}])
  const fixture = {connect:async () => ({
    query:(sql:string,args:unknown[]) => connection.query(sql.replace('platform_video.projects','pg_temp.clip_fixture'),args),
    release:()=>{},
  })} as unknown as PostgresAdapter['pool']
  await assert.rejects(registerSocialAsset(fixture,2,42,project,5,digest,8),/云剪/)
  await assert.rejects(registerSocialAsset(fixture,1,42,project,4,digest,8),/云剪/)
  await assert.rejects(registerSocialAsset(fixture,1,43,project,5,digest,8),/云剪/)
  await assert.rejects(registerSocialAsset(fixture,1,42,null,null,digest,8),/云剪/)
  const clip = await registerSocialAsset(fixture,1,42,project,5,digest,8)
  ids.add(clip)
  await connection.query("INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state) VALUES($1,1,'douyin','fixture','test','fixture','connected')",[account])
  const create = () => createSocialPlan(fixture,{tenantId:1,actorId:1,requestKey,name:'fixture',caption:'test',
    assetId:clip,accountIds:[account],publishAt:new Date(),enabled:false})
  await connection.query("UPDATE clip_fixture SET revision=6,approved_revision=6")
  await assert.rejects(create(),/重新剪辑/)
  await connection.query("UPDATE clip_fixture SET revision=5,approved_revision=5,status='draft'")
  await assert.rejects(create(),/撤回审核/)
  assert.equal((await connection.query('SELECT id FROM platform_social.plans WHERE request_key=$1',[requestKey])).rowCount,0)
  await connection.query("UPDATE clip_fixture SET status='approved'")
  assert.ok(await create())
  console.log('PASS tenant, media, selection revision, later edit, withdrawn approval and current approved clip')
} finally {
  connection.release(true)
  await pool.query('DELETE FROM platform_social.events WHERE target_id IN (SELECT id FROM platform_social.targets WHERE account_id=$1)',[account])
  await pool.query('DELETE FROM platform_social.targets WHERE account_id=$1',[account])
  await pool.query('DELETE FROM platform_social.plans WHERE request_key=$1',[requestKey])
  await pool.query('DELETE FROM platform_social.assets WHERE id=ANY($1::uuid[])',[[...ids]])
  await pool.query('DELETE FROM platform_social.accounts WHERE id=$1',[account])
  await pool.end()
  await rm(dir,{recursive:true,force:true})
}
