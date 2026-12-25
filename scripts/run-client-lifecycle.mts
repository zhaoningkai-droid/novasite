import { Pool } from 'pg'
import { createDatabasePoolOptions } from '../src/platform/adapters/database-pool'
import { lifecycleRun } from '../src/platform/commercial/lifecycle'
if (process.env.NOVASITE_COMMERCIAL_V1 !== 'true') throw new Error('Commercial V1 is disabled')
const apply = process.argv.includes('--apply')
if (apply && process.env.COMMERCIAL_LIFECYCLE_ENABLED !== 'true') throw new Error('Lifecycle writes are disabled')
const pool = new Pool(createDatabasePoolOptions())
try { console.log(JSON.stringify(await lifecycleRun(pool,undefined,apply),null,2)) } finally { await pool.end() }
