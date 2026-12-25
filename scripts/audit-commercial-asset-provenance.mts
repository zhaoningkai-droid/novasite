import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'

type Asset = { file:string; sha256:string; bytes:number; source:string; license?:string; sourcePage?:string; usage:string }
const manifest = JSON.parse(await readFile('public/template-demos/industry/assets-manifest.json','utf8')) as { assets:Asset[] }
const results = []
for (const asset of manifest.assets) {
 assert.match(asset.file,/^\/template-demos\/industry\/assets\/[a-z0-9-]+\.webp$/)
 const bytes = await readFile('public' + asset.file)
 assert.equal(bytes.length,asset.bytes)
 assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256)
 assert.ok(asset.usage.includes('never copied into customer media'))
 if (asset.source === 'Pexels') {
  assert.equal(asset.license,'https://www.pexels.com/license/')
  assert.ok(asset.sourcePage?.startsWith('https://www.pexels.com/photo/'))
 } else {
  assert.equal(asset.source,'Previously generated image; reuse explicitly authorized by user')
 }
 results.push({file:asset.file,hashVerified:true,source:asset.source,license:asset.license || null,
  sourcePage:asset.sourcePage || null,authorizationEvidence:asset.license ? 'license URL recorded' : 'manifest records prior authorization'})
}
await writeFile('docs/evidence/customer-v1/step-01/asset-provenance-audit.json',JSON.stringify(results,null,2))
console.log('Verified hashes and recorded provenance for',results.length,'assets')
