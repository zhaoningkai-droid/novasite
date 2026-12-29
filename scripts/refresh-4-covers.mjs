import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import pg from 'pg'

const items = [
  ['001', 'power-engineering-v1'],
  ['002', 'precision-light-v1'],
  ['004', 'atelier-industry-v1'],
  ['005', 'allynav-v1'],
]

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true, ca: await readFile('/run/novasite/database-ca.pem', 'utf8') },
})
try {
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
  await pool.end()
}
