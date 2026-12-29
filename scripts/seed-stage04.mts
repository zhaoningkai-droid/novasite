import { getPayload } from 'payload'
import config from '../src/payload.config'
import { inquiryDeliverySchemaSQL } from '../src/migrations/20261001_010000_inquiry_delivery'
import pg from 'pg'

if (process.env.DATABASE_URL !== 'postgres://postgres:localtest@127.0.0.1:63151/commercial_app')
  throw Error('Isolated stage04 database only')
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL })
try { await db.query(inquiryDeliverySchemaSQL) } finally { await db.end() }
const payload = await getPayload({ config })
try {
  const makeTenant = async (slug: string, name: string, english: boolean) => payload.create({
    collection:'tenants', overrideAccess:true, locale:english?'en':'zh',
    data:{name,slug,status:'published',defaultLocale:english?'en':'zh',enabledLocales:english?['en']:['zh','en'],
      branding:{companyName:name}},
  })
  const findTenant = async (slug:string) => (await payload.find({collection:'tenants',overrideAccess:true,where:{slug:{equals:slug}},limit:1})).docs[0]
  const a=await findTenant('stage04-a') || await makeTenant('stage04-a','Stage04 Industrial Stone',true)
  const b=await findTenant('stage04-b') || await makeTenant('stage04-b','Stage04 Standard Works',false)
  for (const [email,roles,tenants] of [
    ['stage04-admin@example.test',['super-admin'],[]],
    ['operator@example.test',['editor'],[{tenant:a.id}]],
    ['customer-a@example.test',['customer'],[{tenant:a.id}]],
    ['customer-b@example.test',['customer'],[{tenant:b.id}]],
  ] as const) {
    const existing=await payload.find({collection:'users',overrideAccess:true,where:{email:{equals:email}},limit:1})
    if (!existing.totalDocs) await payload.create({collection:'users',overrideAccess:true,
      data:{email,name:email,password:'local-stage04-password',roles:[...roles],tenants:[...tenants]}})
  }
  console.log('Stage04 isolated tenants and users ready',a.id,b.id)
} finally { await payload.destroy() }
