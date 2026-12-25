import { createReadStream } from 'node:fs'
import { Readable } from 'node:stream'
import { getPayload } from 'payload'
import config from '@payload-config'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { openMetaContext } from '@/platform/social/meta-vault'
import { resolveSocialVideo, socialFileHash, stageSocialVideo } from '@/platform/social/media-file'
import { byteRange } from '@/platform/storage/byte-range'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
type Token = {purpose:string;tenant:number;target:string;asset:string;expires:number}
type Context = {params:Promise<{token:string}>}
// Each active response holds a private copy until its stream closes.
let activeCopies = 0
const maxActiveCopies = 2
async function serve(request:Request,{params}:Context,head:boolean) {
  const missing = () => new Response(null,{status:404,headers:{'Cache-Control':'no-store'}})
  if (process.env.SOCIAL_META_PUBLIC_MEDIA_ENABLED !== 'true') return missing()
  let staged:Awaited<ReturnType<typeof stageSocialVideo>> | undefined
  let streamOwnsStage = false
  let reserved = false
  try {
    const token = (await params).token
    if (token.length > 2048) return missing()
    const c = openMetaContext<Token>(token)
    if (c.purpose !== 'social-video' || !Number.isSafeInteger(c.tenant) || c.expires < Date.now() ||
      c.expires > Date.now()+1800000 || !/^[0-9a-f-]{36}$/i.test(c.target) || !/^[0-9a-f-]{36}$/i.test(c.asset)) return missing()
    const payload = await getPayload({config})
    const pool = (payload.db as unknown as PostgresAdapter).pool
    const r = await pool.query(`SELECT s.media_id,s.file_sha256,s.file_bytes FROM platform_social.targets t
      JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
      JOIN platform_social.assets s ON s.tenant_id=p.tenant_id AND s.id=p.asset_id
      JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
      WHERE t.tenant_id=$1 AND t.id=$2 AND s.id=$3 AND s.deleted_at IS NULL
        AND t.state IN ('running','unknown') AND a.platform='instagram'`,[c.tenant,c.target,c.asset])
    const row = r.rows[0]
    if (!row?.file_sha256) return missing()
    const media = await payload.find({collection:'media',overrideAccess:true,depth:0,limit:1,
      where:{and:[{id:{equals:Number(row.media_id)}},{tenant:{equals:c.tenant}}]}})
    if (!media.docs[0]?.mimeType?.startsWith('video/')) return missing()
    const {file,bytes} = await resolveSocialVideo(String(media.docs[0].filename || ''))
    if (bytes !== Number(row.file_bytes)) return missing()
    const range = byteRange(request.headers.get('range'),bytes)
    const headers = new Headers({'Cache-Control':'private, no-store','Accept-Ranges':'bytes',
      'Content-Type':media.docs[0].mimeType,'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'})
    if (range === 'invalid') { headers.set('Content-Range','bytes */'+bytes); return new Response(null,{status:416,headers}) }
    const start = range?.start ?? 0, end = range?.end ?? bytes-1
    headers.set('Content-Length',String(range ? end-start+1 : bytes))
    if (range) headers.set('Content-Range',`bytes ${start}-${end}/${bytes}`)
    if (head || !bytes) {
      if (await socialFileHash(file) !== row.file_sha256) return missing()
      return new Response(null,{status:range ? 206 : 200,headers})
    }
    if (activeCopies >= maxActiveCopies)
      return new Response(null,{status:503,headers:{'Cache-Control':'no-store','Retry-After':'5'}})
    activeCopies++; reserved = true
    staged = await stageSocialVideo(file,bytes,row.file_sha256)
    const stream = createReadStream(staged.file,{start,end})
    const snapshot = staged
    stream.once('close',() => {
      void snapshot.cleanup().catch(() => console.warn('无法清理社媒临时视频。')).finally(() => { activeCopies-- })
    })
    streamOwnsStage = true
    return new Response(Readable.toWeb(stream) as ReadableStream,{status:range ? 206 : 200,headers})
  } catch { return missing() }
  finally {
    if (!streamOwnsStage) {
      if (staged) await staged.cleanup().catch(() => console.warn('无法清理社媒临时视频。'))
      if (reserved) activeCopies--
    }
  }
}
export const GET = (request:Request,ctx:Context) => serve(request,ctx,false)
export const HEAD = (request:Request,ctx:Context) => serve(request,ctx,true)
