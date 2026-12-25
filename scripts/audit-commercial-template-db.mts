import { Pool } from 'pg'
import { writeFile } from 'node:fs/promises'
import { legacyTemplates } from '../src/platform/legacy-template-catalog'
import { newTemplates } from '../src/platform/new-templates/registry'
const url=new URL(process.env.TEST_COMMERCIAL_DATABASE_URL || 'http://invalid')
if (!['127.0.0.1','localhost'].includes(url.hostname) || url.port!=='63150' || url.pathname!=='/commercial_app')
  throw new Error('Only the isolated local commercial_app on port 63150 is permitted')
const pool=new Pool({connectionString:url.toString()})
try {
  const connection=await pool.connect()
  try {
    await connection.query('BEGIN READ ONLY')
    const rows=(await connection.query('SELECT key,name,version,industry,status FROM templates ORDER BY key')).rows
    const registry=[...legacyTemplates,...newTemplates]
    const byKey=new Map(rows.map(row=>[row.key,row]))
    const codeKeys=new Set(registry.map(t=>t.key))
    const report={
      scope:'isolated local commercial_app only; not production',
      codeCount:registry.length,databaseCount:rows.length,
      entries:registry.map(t=>({key:t.key,codeName:t.name,database:byKey.get(t.key)||null})),
      databaseOnly:rows.filter(row=>!codeKeys.has(row.key)),
    }
    await connection.query('COMMIT')
    await writeFile('docs/evidence/customer-v1/step-01/local-db-registry-audit.json',JSON.stringify(report,null,2)+'\n')
    console.log(JSON.stringify({code:report.codeCount,database:report.databaseCount,
      codeOnly:report.entries.filter(t=>!t.database).length,databaseOnly:report.databaseOnly.length}))
  } catch(e) { await connection.query('ROLLBACK'); throw e } finally { connection.release() }
} finally { await pool.end() }
