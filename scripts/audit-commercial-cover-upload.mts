import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { Pool } from 'pg'

const origin = process.env.COMMERCIAL_TEST_ORIGIN
const url = process.env.DATABASE_URL
if (origin !== 'http://localhost:3199' || !url || new URL(url).hostname !== '127.0.0.1' ||
    new URL(url).port !== '63150' || new URL(url).pathname !== '/commercial_app') {
 throw new Error('Only the isolated local commercial database and origin are allowed')
}
const db = new Pool({connectionString:url})
const keys = ['power-705-v1','autoparts-571-v1']
const snapshots = (await db.query('SELECT row_to_json(c) AS data FROM platform_commercial.catalog c WHERE template_key = ANY($1)', [keys])).rows.map(r => r.data)
assert.equal(snapshots.length,2,'Run isolated catalog setup first')
const assetIds: string[] = []
const results: object[] = []
try {
 const login = await fetch(origin + '/api/login', {method:'POST',redirect:'manual',headers:{origin},
  body:new URLSearchParams({email:'admin@example.test',password:'local-test-password-123'})})
 const cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
 assert.match(cookie,/payload-token=/)
 for (const item of snapshots) {
  const bytes = await readFile('docs/evidence/customer-v1/step-01/covers/' + item.template_key + '-candidate.webp')
  const form = new FormData()
  form.set('file',new Blob([new Uint8Array(bytes)],{type:'image/webp'}),'candidate.webp')
  const upload = await fetch(origin + '/api/platform/commercial/assets',{method:'POST',headers:{origin,cookie},body:form})
  assert.equal(upload.status,200)
  const asset = await upload.json() as {id:string}
  assetIds.push(asset.id)
  const saved = await fetch(origin + '/api/platform/commercial',{method:'POST',
   headers:{origin,cookie,'content-type':'application/json'},
   body:JSON.stringify({action:'catalog',templateId:item.template_id,code:item.code,name:item.template_key === keys[0] ? '配电柜与电气设备' : '工业紧固件',
    category:item.template_key === keys[0] ? '电气设备' : '五金制造',locale:'zh',coverId:asset.id,visible:true})})
  assert.equal(saved.status,200,await saved.clone().text())
  const publicImage = await fetch(origin + '/showcase/assets/' + asset.id)
  assert.equal(publicImage.status,200)
  assert.match(publicImage.headers.get('content-type') || '',/image\/webp/)
  const listing = await fetch(origin + '/showcase/' + item.code)
  assert.equal(listing.status,200)
  results.push({key:item.template_key,code:item.code,upload:200,cover:200,preview:200})
 }
 const browser = await chromium.launch()
 try {
  const page = await browser.newPage()
  for (const width of [1440,390]) {
   await page.setViewportSize({width,height:900})
   await page.goto(origin+'/showcase')
   await page.evaluate(async()=>Promise.all(Array.from(document.images, img=>img.decode())))
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   await page.screenshot({path:'docs/evidence/customer-v1/step-02/candidates-'+width+'.png',fullPage:true})
  }
 } finally {await browser.close()}
} finally {
 // Restore only the two pre-existing isolated test catalog rows.
 const columns = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_schema='platform_commercial' AND table_name='catalog' AND column_name <> 'id' ORDER BY ordinal_position")).rows.map(r => r.column_name as string)
 if (columns.some(c => !/^[a-z_]+$/.test(c))) throw new Error('Unexpected catalog column')
 for (const item of snapshots) {
  const fields = columns.map(c => '"' + c + '"').join(',')
  await db.query('UPDATE platform_commercial.catalog SET (' + fields + ') = (SELECT ' + fields +
   ' FROM json_populate_record(NULL::platform_commercial.catalog,$1::json)) WHERE id=$2 AND template_key=$3',
   [JSON.stringify(item),item.id,item.template_key])
 }
 if (assetIds.length) await db.query('DELETE FROM platform_commercial.assets WHERE id = ANY($1::uuid[])',[assetIds])
 await db.end()
}
await writeFile('docs/evidence/customer-v1/step-01/cover-upload-audit.json',JSON.stringify(results,null,2))
console.log('Verified and restored',results.length,'isolated screenshot uploads')
