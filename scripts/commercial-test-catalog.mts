import sharp from 'sharp'
import assert from 'node:assert/strict'
/** Prepare reviewed, synthetic catalog entries on the isolated test server only. */
export async function testCatalog(origin:string) {
 if(origin!=='http://localhost:3199') throw new Error('Isolated local origin required')
 const login=await fetch(origin+'/api/login',{method:'POST',headers:{origin},body:new URLSearchParams({email:'admin@example.test',password:'local-test-password-123'}),redirect:'manual'})
 assert.equal(login.status,303)
 const cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
 const headers={cookie,origin}
 const image=await sharp({create:{width:320,height:180,channels:3,background:'#2479aa'}}).png().toBuffer()
 const form=new FormData()
 form.set('file',new Blob([new Uint8Array(image)],{type:'image/png'}),'test.png')
 const upload=await fetch(origin+'/api/platform/commercial/assets',{method:'POST',headers,body:form})
 assert.equal(upload.status,200)
 const asset=await upload.json() as {id:string}
 const existing=await (await fetch(origin+'/api/platform/commercial',{headers})).json()
 const ids:number[]=[]
 for(const [i,key] of ['power-705-v1','autoparts-571-v1'].entries()) {
  const response=await fetch(origin+'/api/templates?depth=0&where[key][equals]='+key,{headers})
  assert.equal(response.status,200)
  const data=await response.json() as {docs:{id:number}[]}
  assert.ok(data.docs[0],key)
  const id=data.docs[0].id
  const catalog=await fetch(origin+'/api/platform/commercial',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({action:'catalog',templateId:id,code:existing.catalog.find((c:{template_id:number})=>c.template_id===id)?.code || String(991+i),name:key,category:'测试',locale:'zh',coverId:asset.id,visible:true})})
  assert.equal(catalog.status,200,await catalog.text())
  ids.push(id)
 }
 return ids
}
