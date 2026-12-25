/**
 * 独立隔离的 platform_video Schema 本地安装脚本（不初始化 Payload push，零修改任何现有客户业务表）
 */
import { createRequire } from 'node:module'
import { createDatabasePoolOptions } from '../src/platform/adapters/database-pool'
import { platformVideoSchemaSQL } from '../src/platform/video/schema'

const args = process.argv.slice(2)
if (!args.includes('--apply')) {
  process.stdout.write('Preview only. Pass --apply to install isolated platform_video schema.\n')
  process.exit(0)
}
if (process.env.NODE_ENV === 'production') {
  throw new Error('Production environments must run registered Payload migrations.')
}

const require = createRequire(import.meta.url)
const postgresRequire = createRequire(require.resolve('@payloadcms/db-postgres'))
const pg = postgresRequire('pg') as {
  Client: new (options: Record<string, unknown>) => {
    connect(): Promise<void>
    query(sql: string, values?: unknown[]): Promise<{ command: string; rows: Record<string, unknown>[] }>
    end(): Promise<void>
  }
}

const client = new pg.Client({ ...createDatabasePoolOptions(), connectionTimeoutMillis: 10_000 })
try {
  await client.connect()
  await client.query('BEGIN')
  await client.query("SET LOCAL lock_timeout='10s'")
  await client.query('SELECT pg_advisory_xact_lock(57400, 0)')
  await client.query(platformVideoSchemaSQL)
  await client.query('COMMIT')
  const check = await client.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'platform_video' ORDER BY table_name`,
  )
  process.stdout.write(
    `Installed platform_video tables: ${check.rows.map((r) => r.table_name).join(', ')}\n`,
  )
} catch (err) {
  await client.query('ROLLBACK').catch(() => {})
  throw err
} finally {
  await client.end().catch(() => {})
}
