import { platformDomainsEnabled, platformDomainSettings } from '../platform-hosts'
import { GeoError } from './keywords'

// Use one trusted runtime authority. Next.js can inline NEXT_PUBLIC_* at build time,
// and the upstream request URL may be internal HTTP.
function adminOrigin(request: Request) {
  if (platformDomainsEnabled()) return `https://${platformDomainSettings().admin}`
  const env = process.env
  if (env.NOVASITE_COMMERCIAL_V1 === 'true' && env.COMMERCIAL_ADMIN_URL)
    return new URL(env.COMMERCIAL_ADMIN_URL).origin
  return new URL(env.NEXT_PUBLIC_SERVER_URL || request.url).origin
}

export function assertGeoRequestOrigin(request: Request) {
  const origin = request.headers.get('origin')
  const expected = adminOrigin(request)
  if (
    request.headers.get('sec-fetch-site') === 'cross-site' ||
    (origin && origin !== expected)
  )
    throw new GeoError('INVALID_ORIGIN', '请求来源无效，请在当前后台重试。', 403)
}
