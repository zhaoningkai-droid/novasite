/** Apply only the registered commercial and translation migrations to the local acceptance database. */
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { migrations } from '../src/migrations'

if (process.env.STAGE05_MOCK_AI !== 'true' || process.env.NODE_ENV !== 'production')
  throw new Error('Run with the isolated synthetic provider and NODE_ENV=production to prevent schema push.')

const connectionString = process.env.DATABASE_URL
if (!connectionString) throw new Error('DATABASE_URL is required.')
const url = new URL(connectionString)
const database = decodeURIComponent(url.pathname.slice(1))
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !database.startsWith('acceptance_'))
  throw new Error('Refusing migration unless DATABASE_URL targets a loopback acceptance_* database.')

const requiredNames = [
  '20260930_030000_product_translation_jobs',
  '20261001_020000_translation_usage',
  '20261108_020000_translation_retry_schedule',
  '20261228_010000_commercial_offers',
]
const selected = requiredNames.map((name) => {
  const migration = migrations.find((entry) => entry.name === name)
  if (!migration) throw new Error(`Registered migration not found: ${name}`)
  return migration
})

const payload = await getPayload({ config })
try {
  await payload.db.migrate({ migrations: selected })
  const pool = (payload.db as typeof payload.db & { pool: { query(sql: string, args: unknown[]): Promise<{ rows: Array<{ name: string }> }> } }).pool
  const rows = await pool.query('SELECT name FROM payload_migrations WHERE name = ANY($1::text[]) ORDER BY name', [requiredNames])
  const applied = new Set(rows.rows.map((row) => row.name))
  const missing = requiredNames.filter((name) => !applied.has(name))
  if (missing.length) throw new Error(`Payload migration history is missing: ${missing.join(', ')}`)
  process.stdout.write(`Applied or confirmed ${rows.rows.length} registered migrations on ${database}.\n`)
} finally {
  await payload.destroy()
}
