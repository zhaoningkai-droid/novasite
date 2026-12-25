import config from '@payload-config'
import { getPayload } from 'payload'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { classifyPlatformHost, platformDomainsEnabled, normalizeHostname } from '@/platform/platform-hosts'
import { commercialEnabled } from '@/platform/commercial/rules'
import { verifyDomainOwnership } from '@/platform/commercial/domains'

export const dynamic = 'force-dynamic'

/** Caddy's on-demand TLS allowlist; never approves arbitrary customer domains. */
export async function GET(request: Request) {
  const deny = () => new Response(null, { status: 403, headers: { 'Cache-Control': 'no-store' } })
  if (!platformDomainsEnabled()) return deny()
  try {
    if (classifyPlatformHost(request.headers.get('host')).kind !== 'internal') return deny()
    const domain = new URL(request.url).searchParams.get('domain')
    // Certificate names are hostnames, not URLs or host:port authorities.
    if (!domain || domain.includes(':')) return deny()
    const host=normalizeHostname(domain)
    if(!host) return deny()
    const entry = classifyPlatformHost(host)
    if (entry.kind === 'root' || entry.kind === 'admin' || (entry.kind==='showcase' && commercialEnabled()))
      return new Response(null, { status: 200, headers: { 'Cache-Control': 'no-store' } })
    if (entry.kind !== 'tenant' && (entry.kind!=='unknown' || !commercialEnabled())) return deny()
    const payload = await getPayload({ config })
    if(entry.kind==='unknown') {
      const pool=(payload.db as unknown as PostgresAdapter).pool
      const exists=await pool.query("SELECT to_regclass('platform_commercial.domains') AS name")
      if(!exists.rows[0]?.name) return deny()
      const found=await pool.query(`SELECT d.verification_token FROM platform_commercial.domains d
        JOIN platform_commercial.clients c ON c.tenant_id=d.tenant_id JOIN public.tenants t ON t.id=d.tenant_id
        WHERE d.hostname=$1 AND d.state IN ('pending','verified','active') AND t.status IN ('building','published')`,[host])
      if(!found.rows[0]) return deny()
      // No TLS call here: Caddy asks this endpoint during the first handshake.
      await verifyDomainOwnership(host,found.rows[0].verification_token)
      return new Response(null,{status:200,headers:{'Cache-Control':'no-store'}})
    }
    // An existing building site needs a valid HTTPS entry too. Its public
    // route only renders a construction notice, never unpublished content.
    const found = await payload.find({ collection: 'tenants', depth: 0, limit: 1, overrideAccess: true, where: { and: [{ slug: { equals: entry.slug } }, { status: { in: ['building', 'published'] } }] } })
    return found.docs.length ? new Response(null, { status: 200, headers: { 'Cache-Control': 'no-store' } }) : deny()
  } catch {
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
