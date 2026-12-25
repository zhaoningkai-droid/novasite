import { request } from 'node:https'
import { resolveGeoSourceAddresses } from '@/platform/geo/source-fetch'

/** Pin public DNS answers, preserve TLS hostname validation, and never follow redirects. */
export async function requestPublicSitemap(value: string, _options?: RequestInit): Promise<Response> {
  const url=new URL(value)
  if (url.protocol!=='https:' || url.username || url.password || url.port) throw new Error('Public HTTPS required')
  const addresses=await resolveGeoSourceAddresses(url.hostname)
  const pinned=addresses.find(a=>a.family===4) || addresses[0]
  return new Promise((resolve,reject)=>{
    const req=request(url,{
      method:'GET',agent:false,signal:AbortSignal.timeout(15000),
      lookup:(_host,options,callback)=>{
        if(options.all) callback(null,[pinned])
        else callback(null,pinned.address,pinned.family)
      },
      headers:{Accept:'application/xml, text/xml','Accept-Encoding':'identity'},
    },res=>{
      const status=res.statusCode || 502
      if(status!==200){res.destroy();resolve(new Response(null,{status}));return}
      if ((res.headers['content-encoding'] && res.headers['content-encoding']!=='identity') || Number(res.headers['content-length'])>10*1024*1024) {
        res.destroy();reject(new Error('Sitemap response exceeds reading limits'));return
      }
      const chunks:Buffer[]=[]
      let size=0
      res.on('data',(chunk:Buffer)=>{
        size+=chunk.length
        if(size>10*1024*1024){res.destroy();reject(new Error('Sitemap response exceeds reading limits'))}
        else chunks.push(chunk)
      })
      res.on('error',reject)
      res.on('aborted',()=>reject(new Error('Sitemap response interrupted')))
      res.on('end',()=>resolve(new Response(new Uint8Array(Buffer.concat(chunks)),{status})))
    })
    req.on('error',reject)
    req.end()
  })
}
