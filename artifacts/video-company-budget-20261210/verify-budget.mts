import nextEnv from '@next/env'
import pg from 'pg'
import { writeFile } from 'node:fs/promises'
import { createDatabasePoolOptions } from '../../src/platform/adapters/database-pool.js'
import { createVideoTenantStore } from '../../src/platform/video/store.js'
nextEnv.loadEnvConfig(process.cwd())
const pool = new pg.Pool(createDatabasePoolOptions() as pg.PoolConfig)
try {
  const result = await pool.query(`SELECT p.id, p.tenant_id, p.created_by, p.status, t.slug
    FROM platform_video.projects p JOIN public.tenants t ON t.id=p.tenant_id
    WHERE p.job_code=$1 AND t.slug=$2`, ['vid-20261210-7ea9ee','dexin-gujian'])
  if (result.rows.length !== 1) throw new Error('Expected exactly one Dexin task')
  const row = result.rows[0]
  const store = createVideoTenantStore(pool, Number(row.tenant_id), Number(row.created_by))
  const before = await store.getProject(row.id)
  const other = await pool.query('SELECT id, slug FROM public.tenants WHERE slug <> $1 ORDER BY id LIMIT 1', ['dexin-gujian'])
  let otherBudget: number | undefined
  if (other.rows[0]) otherBudget=(await createVideoTenantStore(pool, Number(other.rows[0].id), Number(row.created_by)).getSettings()).defaultMaxBudgetCny
  let resumed = false
  if (process.argv.includes('--resume')) {
    if (row.status !== 'failed' || !before?.requireStoryboardReview || before.manifest?.shots?.length) throw new Error('Task changed; will not enqueue automatically')
    await store.enqueueAction(row.id, 'plan_only')
    resumed = true
  }
  const summary={projectId:row.id, company:row.slug, effectiveBudgetCny:before?.maxBudgetCny,
    otherCompanyBudgetCny:otherBudget, priorStatus:row.status, resumedForStoryboardReview:resumed}
  await writeFile('artifacts/video-company-budget-20261210/live-budget-verification.json',JSON.stringify(summary,null,2))
  console.log(JSON.stringify(summary))
} finally { await pool.end() }
