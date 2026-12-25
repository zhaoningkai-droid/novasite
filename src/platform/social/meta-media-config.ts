/** Local configuration check only. Reachability must be verified separately. */
export function metaMediaConfigured() {
  if (process.env.SOCIAL_META_PUBLIC_MEDIA_ENABLED !== 'true') return false
  try {
    const origin = new URL(process.env.SOCIAL_META_MEDIA_ORIGIN || '')
    return origin.protocol === 'https:' && !origin.username && !origin.password &&
      origin.pathname === '/' && !origin.search && !origin.hash
  } catch { return false }
}

/** Check the signed URL through the configured HTTPS endpoint before creating
 * an Instagram container. This tests server-side reachability only. */
export async function probeMetaMediaURL(value:string, bytes:number, fetcher:typeof fetch = fetch):Promise<boolean> {
  if (!metaMediaConfigured() || !Number.isSafeInteger(bytes) || bytes < 1) return false
  try {
    const url = new URL(value), origin = new URL(process.env.SOCIAL_META_MEDIA_ORIGIN!).origin
    if (url.origin !== origin || url.username || url.password || url.search || url.hash ||
        !/^\/api\/social\/media\/[A-Za-z0-9_-]+$/.test(url.pathname)) return false
    const options:RequestInit = {redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(15000)}
    const head = await fetcher(url.toString(),{...options,method:'HEAD'})
    if (head.status !== 200 || !/^video\//i.test(head.headers.get('content-type') || '') ||
        head.headers.get('content-length') !== String(bytes)) return false
    const part = await fetcher(url.toString(),{...options,signal:AbortSignal.timeout(15000),method:'GET',headers:{Range:'bytes=0-0'}})
    try {
      if (part.status !== 206 || !/^video\//i.test(part.headers.get('content-type') || '') ||
          part.headers.get('content-range') !== `bytes 0-0/${bytes}` || part.headers.get('content-length') !== '1' || !part.body) return false
      const reader = part.body.getReader()
      try { const chunk = await reader.read(); return !chunk.done && chunk.value.byteLength > 0 }
      finally { await reader.cancel().catch(() => {}) }
    } finally { if (!part.bodyUsed) await part.body?.cancel().catch(() => {}) }
  } catch { return false }
}
