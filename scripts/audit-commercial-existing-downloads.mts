import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const origin = process.env.COMMERCIAL_TEST_ORIGIN
if (origin !== 'http://localhost:3199') throw new Error('Isolated local origin required')
type Entry = { key: string; pages: { devices: Record<string, { downloads?: string[] }> }[] }
const audit = JSON.parse(await readFile('docs/evidence/customer-v1/step-01/page-audit.json','utf8')) as Entry[]
const results: object[] = []
for (const entry of audit) {
 const links = new Set(entry.pages.flatMap(page => Object.values(page.devices).flatMap(device => device.downloads || [])))
 for (const href of links) {
  if (href.startsWith('data:application/json')) {
   const data = JSON.parse(decodeURIComponent(href.slice(href.indexOf(',') + 1)))
   assert.ok(data.title && data.slug)
   results.push({key:entry.key,type:'json',valid:true})
   continue
  }
  if (new URL(href).origin !== origin) {
   results.push({key:entry.key,type:'external',verified:false})
   continue
  }
  const response = await fetch(href, { redirect:'manual' })
  const body = Buffer.from(await response.arrayBuffer())
  const isPdf = body.subarray(0,5).toString() === '%PDF-'
  results.push({key:entry.key,path:new URL(href).pathname,status:response.status,bytes:body.length,isPdf})
  assert.equal(response.status,200,href)
  assert.ok(isPdf,href)
 }
}
await writeFile('docs/evidence/customer-v1/step-01/existing-download-audit.json',JSON.stringify(results,null,2))
console.log('Verified',results.length,'distinct download resources')
