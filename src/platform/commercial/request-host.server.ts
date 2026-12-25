import { classifyPlatformHost } from '../platform-hosts'
import { resolveCommercialDomain } from './domain-resolver.server'
export async function classifyRequestHost(authority: string | null) {
  const entry = classifyPlatformHost(authority)
  if (entry.kind !== 'unknown' || !entry.host) return entry
  const binding = await resolveCommercialDomain(entry.host)
  return binding ? { kind: 'tenant' as const, host: entry.host, slug: binding.slug } : entry
}
