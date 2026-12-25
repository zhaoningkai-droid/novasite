import { SaxesParser } from 'saxes'
import { CommercialError } from './validation'
import { requestPublicSitemap } from './public-sitemap-request'

const namespace = 'http://www.sitemaps.org/schemas/sitemap/0.9'
const maximumBytes = 10 * 1024 * 1024

/** Validate our own public map before telling Google it is ready to fetch. */
export async function checkPublicSitemap(sitemap: string, fetcher = requestPublicSitemap) {
  const response = await fetcher(sitemap, {
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000),
    headers: { Accept: 'application/xml, text/xml' },
  }).catch(() => { throw new CommercialError('站点地图无法公开访问，请检查域名、HTTPS 和跳转', 502) })
  if (!response.ok || !response.body) throw new CommercialError('站点地图访问失败，HTTP ' + response.status, 502)
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0, xml = ''
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytes += chunk.value.byteLength
      if (bytes > maximumBytes) throw new CommercialError('站点地图超过 10MB，请拆分为地图索引')
      xml += decoder.decode(chunk.value, { stream: true })
    }
    xml += decoder.decode()
  } catch (error) {
    if (error instanceof CommercialError) throw error
    throw new CommercialError('站点地图读取中断或编码无效，请检查后重试',502)
  } finally { await reader.cancel().catch(() => {}) }

  const origin = new URL(sitemap).origin
  const stack: string[] = []
  let root = '', location: string | null = null, count = 0, entryLocations = 0
  const parser = new SaxesParser({ xmlns: true })
  parser.on('doctype', () => { throw new Error('DTD is not a sitemap') })
  parser.on('error', error => { throw error })
  parser.on('opentag', tag => {
    if (!stack.length) {
      if (tag.uri !== namespace || !['urlset', 'sitemapindex'].includes(tag.local)) throw new Error('Invalid sitemap root')
      root = tag.local
    }
    stack.push(tag.local)
    if (stack.length === 2) {
      if(tag.uri!==namespace || tag.local!==(root==='urlset'?'url':'sitemap')) throw new Error('Invalid sitemap entry')
      entryLocations = 0
    }
    if (stack.length > 3 && location !== null) throw new Error('Nested location')
    if (stack.length === 3 && tag.local === 'loc' && tag.uri === namespace) location = ''
  })
  const text = (value: string) => { if (location !== null) location += value }
  parser.on('text', text)
  parser.on('cdata', text)
  parser.on('closetag', tag => {
    if (stack.length === 3 && tag.local === 'loc' && location !== null) {
      const url = new URL(location.trim())
      if (url.origin !== origin || url.username || url.password || url.hash) throw new Error('Foreign sitemap URL')
      location = null
      entryLocations++
      count++
    }
    if (stack.length === 2 && (tag.local !== (root === 'urlset' ? 'url' : 'sitemap') || entryLocations !== 1))
      throw new Error('Invalid sitemap entry')
    stack.pop()
  })
  try {
    parser.write(xml).close()
    if (!count || count > 50000) throw new Error('Invalid sitemap count')
  } catch { throw new CommercialError('站点地图内容无效、为空或包含其他域名，请修正后再提交') }
  return { count }
}
