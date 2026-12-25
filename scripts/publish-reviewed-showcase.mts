import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { catalogTemplates } from '../src/platform/commercial/catalog-templates'
import sharp from 'sharp'

const base='http://localhost:3100'
if(!process.env.NS_LOCAL_LOGIN) throw new Error('Provide the existing local administrator password')
const report=JSON.parse(await readFile('docs/evidence/customer-v1/template-expansion/audit.json','utf8'))
const supplemental=await readFile('docs/evidence/customer-v1/template-expansion/audit-selected.json','utf8')
 .then(JSON.parse).catch(()=>[])
const verified=new Map([...report,...supplemental].map((r:any)=>[r.key,r]))
for(const item of catalogTemplates) {
 const row:any=verified.get(item.key)
 assert.ok(row?.status===200 && row.pages.length>=4 &&
   row.pages.every((p:any)=>p.status===200) && row.devices.length &&
   row.devices.every((d:any)=>!d.overflow) && !row.home.overflow &&
   !row.home.brokenImages.length && !row.errors.length && !row.error, 'Template requires repair: '+item.key)
}
const response=await fetch(base+'/api/login',{method:'POST',redirect:'manual',
 headers:{origin:base},body:new URLSearchParams({email:'zhaoningkai',password:process.env.NS_LOCAL_LOGIN})})
assert.equal(response.status,303)
assert.ok(!response.headers.get('location')?.includes('error'))
const cookie=response.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')
const headers={origin:base,cookie}
const stateResponse=await fetch(base+'/api/platform/commercial',{headers})
assert.equal(stateResponse.status,200,await stateResponse.clone().text())
const state=await stateResponse.json()
assert.ok(Array.isArray(state.catalog))
for(const item of catalogTemplates.filter(item=>!process.argv.slice(2).length || process.argv.slice(2).includes(item.key))) {
 const bytes=await sharp('docs/evidence/customer-v1/template-expansion/covers/'+item.key+'.png')
  .resize({width:1440,withoutEnlargement:true}).webp({quality:88}).toBuffer()
 const form=new FormData()
 form.set('file',new Blob([new Uint8Array(bytes)],{type:'image/webp'}),item.code+'.webp')
 const upload=await fetch(base+'/api/platform/commercial/assets',{method:'POST',headers,body:form})
 assert.equal(upload.status,200,await upload.clone().text())
 const asset=await upload.json()
 const template=await(await fetch(base+'/api/templates?depth=0&where[key][equals]='+item.key,{headers})).json()
 const prior=state.catalog.find((c:any)=>c.template_key===item.key)
 const saved=await fetch(base+'/api/platform/commercial',{method:'POST',
  headers:{...headers,'content-type':'application/json'},body:JSON.stringify({
   action:'catalog',templateId:template.docs[0].id,code:prior?.code||item.code,
   name:item.name,category:item.category,summary:item.summary,coverId:asset.id,
   locale:'zh',visible:true,featured:false,sortOrder:Number(item.code),
  })})
 assert.equal(saved.status,200,await saved.clone().text())
 console.log(item.code,item.name,'上架完成')
}
