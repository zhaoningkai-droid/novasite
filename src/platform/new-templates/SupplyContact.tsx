'use client'
import { Mail, MessagesSquare, X } from 'lucide-react'
import { useEffect, useState, useRef } from 'react'
import { usePathname } from 'next/navigation'
import './supply-contact.css'

export function SupplyContact({
  email,
  whatsapp,
  label,
  preview = false,chinese=false,
}: {
  email?: string | null
  whatsapp?: string | null
  label: string
  preview?: boolean;chinese?:boolean
}) {
  const pathname = usePathname()
  const [expanded, setExpanded] = useState(false)
  const rail = useRef<HTMLElement>(null)
  useEffect(() => {
    setExpanded(false)
  }, [pathname])
  useEffect(() => {
    if (!expanded) return
    const outside = (event: Event) => {
      if (!rail.current?.contains(event.target as Node)) setExpanded(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setExpanded(false)
        rail.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [expanded])

  const [page, setPage] = useState({ title: '', url: '' })
  useEffect(() => {
    if (preview) return
    const update = () => {
      const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href
      setPage({ title: document.title, url: canonical || location.origin + location.pathname })
    }
    update()
    const observer = new MutationObserver(update)
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    })
    return () => observer.disconnect()
  }, [pathname, preview])
  const phone = whatsapp?.replace(/\D/g, '')
  const address = email?.trim()
  const chat = phone && /^[1-9]\d{6,14}$/.test(phone)
  const mail = address && /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(address)
  if (!chat && !mail) return null
  const text = page.title + '\n' + page.url
  return (
    <aside ref={rail} className="su-rail" aria-label={label}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? <X size={21} /> : <MessagesSquare size={21} />}
      </button>
      <div>
        {chat && (
          <a
            className="sts-float-whatsapp"
            aria-label="WhatsApp"
            href={
              'https://wa.me/' +
              phone +
              (page.title
                ? '?text=' + encodeURIComponent((chinese?'您好，我想咨询：':'Hello, I would like to discuss ') + text)
                : '')
            }
            target="_blank"
            rel="noopener noreferrer"
          >
            <svg viewBox="0 0 24 24" width="25" height="25" fill="currentColor" aria-hidden="true">
              <path
                fillRule="evenodd"
                d="M12 1a11 11 0 0 0-9.55 16.46L1 23l5.7-1.49A11 11 0 1 0 12 1Zm0 2a9 9 0 1 1-5.02 16.47l-3.16.83.84-3.07A9 9 0 0 1 12 3Z"
              />
              <path d="M8 6.6c-.6 0-1.8 1.2-1.8 2.8 0 2.9 5.1 8.2 9 8.2 1.4 0 2.7-1.1 2.7-2.5 0-.4-2.8-1.8-3.2-1.6l-1.3 1.4c-1.7-.7-3.1-2-4-3.7l1-1.4c.1-.3-1-3.2-1.5-3.2Z" />
            </svg>
            <span>WhatsApp</span>
          </a>
        )}
        {mail && (
          <a
            aria-label="Email"
            href={
              'mailto:' +
              address +
              (page.title
                ? '?subject=' +
                  encodeURIComponent('Inquiry: ' + page.title) +
                  '&body=' +
                  encodeURIComponent(page.url + '\r\n\r\n')
                : '')
            }
          >
            <Mail size={23} strokeWidth={1.8} />
            <span>{chinese?'邮箱':'Email'}</span>
          </a>
        )}
      </div>
    </aside>
  )
}
