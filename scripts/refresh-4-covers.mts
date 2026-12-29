import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { getPayload } from 'payload'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import config from '../src/payload.config'

const items = [
  ['001', 'power-engineering-v1'],
  ['002', 'precision-light-v1'],
  ['004', 'atelier-industry-v1'],
  ['005', 'allynav-v1'],
] as const

async function main() {
  const payload = await getPayload({ config })
  try {
    const pool = (payload.db as unknown as PostgresAdapter).pool
    for (const [code, key] of items) {
      const bytes = await readFile(`/tmp/${code}-${key}.png`)
      const assetId = randomUUID()
      await pool.query(
        'INSERT INTO platform_commercial.assets(id, mime, bytes, approved) VALUES($1, $2, $3, true)',
        [assetId, 'image/png', bytes],
      )
      await pool.query(
        'UPDATE platform_commercial.catalog SET cover_id = $1 WHERE template_key = $2',
        [assetId, key],
      )
      console.log(`Updated cover for ${code} (${key}) -> ${assetId}`)
    }
  } finally {
    await payload.destroy()
  }
  process.exit(0)
}
main().catch((e) => { console.error(e); process.exit(1) })
