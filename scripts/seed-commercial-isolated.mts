import { getPayload } from 'payload'
import config from '../src/payload.config'
const url=process.env.DATABASE_URL
if (!url || !['127.0.0.1','localhost'].includes(new URL(url).hostname) || new URL(url).pathname!=='/commercial_app')
  throw new Error('Only isolated commercial_app allowed')
const payload=await getPayload({config})
try {
  const found=await payload.find({collection:'users',limit:1,overrideAccess:true})
  if (found.totalDocs) throw new Error('Refusing nonempty users')
  await payload.create({collection:'users',overrideAccess:true,data:{name:'Commercial Test Admin',email:'admin@example.test',password:'local-test-password-123',roles:['super-admin']}})
  for (const key of ['power-engineering-v1','precision-light-v1','power-705-v1','autoparts-571-v1']) await payload.create({collection:'templates',overrideAccess:true,data:{key,name:key,industry:'general-b2b',version:'1.0.0',status:'published'}})
  console.log('Isolated commercial fixtures created')
} finally {await payload.destroy()}
