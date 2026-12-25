const allowedTags = new Set([
  'a',
  'b',
  'br',
  'del',
  'div',
  'em',
  'font',
  'h2',
  'h3',
  'i',
  'img',
  'li',
  'ol',
  'p',
  's',
  'span',
  'strong',
  'table',
  'tbody',
  'td',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
])

const dangerousBlocks = /<(script|style|iframe|object|embed|svg|math|template|noscript|textarea|title|xmp)\b[^>]*>[\s\S]*?<\/\1>/gi

function decodeEntitiesForSchemeCheck(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    })
    .replace(/&#([0-9]+);?/g, (_, dec) => {
      const code = Number.parseInt(dec, 10)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    })
    .replace(/[\u0000-\u0020\u007f]+/g, '')
}

const safeMediaSource = (value: string) =>
  /^\/api\/media\/file\/(?:[a-zA-Z0-9._~-]|%[0-9a-f]{2})+$/i.test(value.trim())

const safeLink = (value: string) => {
  const trimmed = value.trim()
  const normalized = decodeEntitiesForSchemeCheck(trimmed)
  if (/^(javascript|vbscript|data|file):/i.test(normalized)) return false
  return /^(https?:\/\/|mailto:|\/)(?!\/)/i.test(trimmed)
}

const escapeAttr = (value: string) =>
  value.replace(/[<>&"']/g, (ch) =>
    ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '&' ? '&amp;' : ch === '"' ? '&quot;' : '&#39;',
  )

const readAttr = (tag: string, attr: string): string => {
  const re = new RegExp(`(?:\\s|/)${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`' + `]+))`, 'i')
  const match = tag.match(re)
  return (match?.[1] ?? match?.[2] ?? match?.[3] ?? '').trim()
}

export const sanitizeRichHTML = (input: string) => {
  if (!input) return ''
  let cleaned = String(input)
  // Iterate comment & dangerous block removal to prevent nested reconstruction like <scr<!-- -->ipt>.
  for (let i = 0; i < 4; i++) {
    const next = cleaned.replace(/<!--[\s\S]*?-->/g, '').replace(dangerousBlocks, '')
    if (next === cleaned) break
    cleaned = next
  }

  // Strip unclosed dangerous tags (e.g. `<script src=...` without closing tag)
  cleaned = cleaned.replace(/<(script|style|iframe|object|embed|svg|math)\b[^>]*$/gi, '')

  return cleaned.replace(/<\/?([a-zA-Z0-9]+)(?:[\s/][^>]*)?>/g, (tag, rawName: string) => {
    const name = rawName.toLowerCase()
    if (!allowedTags.has(name)) return ''
    if (tag.startsWith('</')) return `</${name}>`

    if (name === 'img') {
      const source = readAttr(tag, 'src')
      const alt = readAttr(tag, 'alt')
      return safeMediaSource(source) ? `<img src="${escapeAttr(source)}" alt="${escapeAttr(alt)}">` : ''
    }

    if (name === 'a') {
      const href = readAttr(tag, 'href')
      const target = readAttr(tag, 'target').toLowerCase() === '_blank' ? '_blank' : ''
      return safeLink(href)
        ? `<a href="${escapeAttr(href)}"${target ? ' target="_blank" rel="noopener noreferrer"' : ''}>`
        : '<a>'
    }

    const styles = readAttr(tag, 'style')
      .split(';')
      .map((item) => item.trim().replace(/^color:\s*rgb\(37,\s*99,\s*235\)$/i, 'color:#2563eb'))
      .filter((item) =>
        /^(color:\s*#[0-9a-f]{3,8}|font-size:\s*(14|16|20)px|text-align:\s*(left|center|right|justify))$/i.test(
          item,
        ),
      )

    const color = readAttr(tag, 'color')
    const size = readAttr(tag, 'size')
    if (/^#[0-9a-f]{3,8}$/i.test(color)) styles.push(`color:${color}`)
    if (/^[1-7]$/.test(size)) styles.push(`font-size:${size === '5' ? '20' : size === '3' ? '16' : '14'}px`)

    return `<${name}${styles.length ? ` style="${styles.join(';')}"` : ''}>`
  })
}
