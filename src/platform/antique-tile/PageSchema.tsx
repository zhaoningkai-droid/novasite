import type { Tenant } from '@/payload-types'
import { getBaseURL, jsonLD } from '@/platform/site'

export function PageSchema({
  site,
  path,
  name,
  entries,
  zh,
}: {
  site: Tenant
  zh?: boolean
  path: string
  name: string
  entries?: { slug: string; title: string }[]
}) {
  const base = getBaseURL(site, site.slug) + (zh ? '/zh' : '/en')
  const url = base + path
  const type = entries
    ? 'CollectionPage'
    : path === '/about'
      ? 'AboutPage'
      : path === '/contact'
        ? 'ContactPage'
        : 'WebPage'
  const data = {
    '@context': 'https://schema.org',
    '@type': type,
    url,
    name,
    mainEntity: entries && {
      '@type': 'ItemList',
      itemListElement: entries.map(({ slug, title }, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: title,
        url: url + '/' + slug,
      })),
    },
  }
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLD(data) }} />
}
