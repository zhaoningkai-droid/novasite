import { editedMatrix, type Edits } from './edits'
import { siteHref } from '@/platform/site'
import { WHATSAPP, matrixByDimension } from './content'
import { QuoteButton } from './RFQForm'

export function SupplyBrand({ href }: { href: string }) {
  return (
    <a className="su-brand" href={href}>
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <rect width="36" height="36" fill="currentColor" rx="3" />
        <path d="M4 17Q12 17 18 7Q24 17 32 17L27 21Q20 19 18 15Q16 19 9 21Z" fill="#f16b34" />
        <path d="M7 24L18 19L29 24M11 28L18 25L25 28" stroke="#faf8f2" strokeWidth="2.5" />
      </svg>
      <span>
        SinoTile Sourcing<small>Architectural materials</small>
      </span>
    </a>
  )
}

export function SupplyFooter({
  slug,
  clean,
  edits,
}: {
  edits?: Edits
  slug: string
  clean: boolean
}) {
  const url = (path: string) => siteHref(slug, 'en', path, clean)
  const products = matrixByDimension('products').map((p) => (
    <a key={p.slug} href={url('/products/' + p.slug)}>
      {edits ? editedMatrix(p, edits).title : p.title}
    </a>
  ))
  return (
    <footer className="su-footer">
      <div>
        <section>
          <SupplyBrand href={url('')} />
          <p>
            Traditional Chinese roof tiles, grey brick and architectural details for international
            construction and restoration projects.
          </p>
          <small>Sourcing · Quality control · Export</small>
        </section>
        <section>
          <h2>Products</h2>
          {products.slice(0, 4)}
          <details>
            <summary>More products</summary>
            {products.slice(4)}
          </details>
        </section>
        <section className="su-links">
          <h2>Quick links</h2>
          {[
            'products',
            'materials',
            'solutions',
            'specs',
            'guides',
            'about',
            'faqs',
            'contact',
          ].map((k) => (
            <a key={k} href={url('/' + k)}>
              {k === 'faqs' ? 'FAQ' : k[0].toUpperCase() + k.slice(1)}
            </a>
          ))}
        </section>
        <section>
          <h2>Contact us</h2>
          <a href="mailto:sales@sinotilesourcing.com">sales@sinotilesourcing.com</a>
          <a className="su-chat" href={WHATSAPP}>
            Chat on WhatsApp ↗
          </a>
          <QuoteButton subject="Architectural material supply" label="Request a quote" />
        </section>
      </div>
      <p>© {new Date().getFullYear()} SinoTile Sourcing. All rights reserved.</p>
    </footer>
  )
}
