// This fixture creates fictional data only in a dedicated disposable database.
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {getPayload} from 'payload'
import config from '../../src/payload.config'
import {socialSchemaSQL} from '../../src/platform/social/schema'
import {socialIntegritySQL} from '../../src/platform/social/integrity-schema'
import {registerSocialAsset} from '../../src/platform/social/asset-version'
import {socialFileHash,resolveSocialVideo} from '../../src/platform/social/media-file'
import {productTranslationSchemaSQL} from '../../src/migrations/20260930_030000_product_translation_jobs'
import type {PostgresAdapter} from '@payloadcms/db-postgres'

const url=new URL(process.env.SOCIAL_NEXT_TEST_DATABASE_URL || 'invalid:')
if (url.protocol!=='postgres:' || url.hostname!=='127.0.0.1' || url.pathname!=='/novasite_social_next_test' ||
    process.env.DATABASE_URL!==url.toString() || process.env.SOCIAL_NEXT_TEST!=='true' ||
    process.env.NODE_ENV!=='development' || process.env.MEDIA_ACCESS_CONTROL_ENABLED!=='true')
  throw Error('Dedicated isolated Next test database and private media directory required')
const payload=await getPayload({config})
try {
  const pool=(payload.db as unknown as PostgresAdapter).pool
  const a=await payload.create({collection:'tenants',overrideAccess:true,data:{name:'隔离公司 A',slug:'fixture-a',defaultLocale:'zh',
    branding:{companyName:'隔离公司 A'}}})
  const b=await payload.create({collection:'tenants',overrideAccess:true,data:{name:'隔离公司 B',slug:'fixture-b',defaultLocale:'zh',
    branding:{companyName:'隔离公司 B'}}})
  await payload.create({collection:'users',overrideAccess:true,data:{
    email:'editor@example.invalid',password:process.env.SOCIAL_NEXT_TEST_PASSWORD!,
    name:'隔离编辑',roles:['editor'],tenants:[{tenant:a.id}],
  } as never})
  await payload.create({collection:'users',overrideAccess:true,data:{
    email:'admin@example.invalid',password:process.env.SOCIAL_NEXT_TEST_PASSWORD!,
    name:'隔离管理员',roles:['site-admin'],tenants:[{tenant:a.id}],
  } as never})
  const bytes=await readFile(new URL('./social-manual/sample.mp4',import.meta.url))
  const media=await payload.create({collection:'media',overrideAccess:true,
    data:{tenant:a.id,alt:'隔离测试视频'} as never,
    file:{data:bytes,mimetype:'video/mp4',name:'fixture.mp4',size:bytes.length}})
  await pool.query(socialSchemaSQL)
  await pool.query(socialIntegritySQL)
  // Login checks active translation work before granting a workspace session.
  await pool.query(productTranslationSchemaSQL)
  await pool.query('ALTER TABLE platform_jobs.product_translation ADD COLUMN next_run_at timestamptz')
  await pool.query('CREATE SCHEMA platform_video; CREATE TABLE platform_video.projects(id uuid,tenant_id integer,title text,short_title text,status text,revision integer,approved_revision integer,deliverables jsonb,manifest jsonb,updated_at timestamptz)')
  const resolved=await resolveSocialVideo(media.filename!)
  await registerSocialAsset(pool,a.id,media.id,null,null,await socialFileHash(resolved.file),resolved.bytes)
  await pool.query(`INSERT INTO platform_video.projects
    (id,tenant_id,title,short_title,status,revision,approved_revision,deliverables,manifest,updated_at)
    VALUES ($1,$2,'隔离云剪成片','隔离 AI 成片','approved',1,1,$3::jsonb,$4::jsonb,now())`,
    ['00000000-0000-4000-8000-000000000099',a.id,JSON.stringify({videoMediaId:media.id}),
      JSON.stringify({shots:[{aiImage:{fileName:'scene.png'}}]})])
  for (const [tenant,platform,externalId] of [[a.id,'douyin','fixture-dy'],[a.id,'wechat','fixture-wx'],
    [a.id,'kuaishou','fixture-ks'],[a.id,'xiaohongshu','fixture-xhs'],[a.id,'facebook','fixture-fb'],[b.id,'douyin','fixture-b-dy']]) {
    await pool.query(`INSERT INTO platform_social.accounts(id,tenant_id,platform,external_id,nickname,credential_ref,state)
      VALUES($1,$2,$3,$4,$5,$6,'connected')`,[randomUUID(),tenant,platform,externalId,'隔离 '+platform,randomUUID()])
  }
  console.log('PASS isolated Next fixture seeded',JSON.stringify({tenantA:a.id,tenantB:b.id,media:media.id}))
} finally { await payload.destroy() }
process.exit(0)
