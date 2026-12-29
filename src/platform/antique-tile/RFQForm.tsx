'use client'

import { ClipboardList } from 'lucide-react'
import { createContext, useContext, useRef, useState, type FormEvent } from 'react'
import { useInquirySubmission } from '@/platform/inquiry/useInquirySubmission'
import { SupplyContact } from '../new-templates/SupplyContact'
import { WHATSAPP } from './content'

const Preview = createContext(false)
export function PreviewOnly({ children }: { children: React.ReactNode }) {
  return <Preview.Provider value={true}>{children}</Preview.Provider>
}

export function RFQForm({
  site,
  subject,
  modal,
}: {
  site: string
  subject: string
  modal?: boolean
}) {
  const preview = useContext(Preview)
  const submitInquiry = useInquirySubmission()
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (preview || status === 'sending') return
    const message = event.currentTarget.elements.namedItem('message') as HTMLTextAreaElement
    if (message.value.trim().length < 10) {
      message.setCustomValidity('Please enter at least 10 characters describing your requirements.')
      message.reportValidity()
      return
    }
    setStatus('sending')
    try {
      const form = event.currentTarget
      setStatus((await submitInquiry(form, site)) ? 'sent' : 'error')
    } catch {
      setStatus('error')
    }
  }
  return (
    <div className="sts-rfq" id={modal ? undefined : 'request-quote'}>
      {!modal && (
        <div>
          <span className="sts-kicker">SPECIFICATION-LED RFQ</span>
          <h2>Send your project requirements</h2>
          <p>
            Share a drawing or the key dimensions, finish, quantity, climate exposure and
            destination port. We will clarify the supply scope before quotation.
          </p>
          <a href={WHATSAPP} rel="noopener noreferrer" target="_blank">
            Discuss on WhatsApp ↗
          </a>
        </div>
      )}
      <form method="post"
        onSubmit={submit}
        onInput={() => {
          if (status === 'sent' || status === 'error') setStatus('idle')
        }}
      >
        <input type="hidden" name="product" value={subject} />
        <label>
          Describe your requirements *
          <textarea
            onInput={(e) => e.currentTarget.setCustomValidity('')}
            minLength={10}
            maxLength={4000}
            name="message"
            required
            rows={modal ? 3 : 5}
            placeholder="Dimensions, material, quantity, climate zone and destination port"
          />
        </label>
        <label>
          Email *
          <input
            autoComplete="email"
            maxLength={200}
            name="email"
            required
            type="email"
            placeholder="you@company.com"
          />
        </label>
        <details>
          <summary>Additional contact details (optional)</summary>
          <div className="sts-rfq__optional">
            <label>
              Name
              <input autoComplete="name" maxLength={120} name="name" />
            </label>
            <label>
              Company
              <input autoComplete="organization" maxLength={180} name="company" />
            </label>
          </div>
          <label>
            WhatsApp (optional)
            <input autoComplete="tel" maxLength={80} name="phone" />
          </label>
        </details>
        <label aria-hidden="true" className="sts-honeypot">
          Website
          <input autoComplete="off" name="website" tabIndex={-1} />
        </label>
        {modal && !preview && (
          <p className="su-help">
            Have a drawing? Send it to{' '}
            <a href="mailto:sales@sinotilesourcing.com">sales@sinotilesourcing.com</a> from the same
            email address, or{' '}
            <a href={WHATSAPP} target="_blank" rel="noopener noreferrer">
              chat on WhatsApp
            </a>
            .
          </p>
        )}
        <button disabled={preview || status === 'sending'} type="submit">
          {preview
            ? 'Preview only · sending disabled'
            : status === 'sending'
              ? 'Sending…'
              : modal
                ? 'Send request →'
                : 'Request Quote →'}
        </button>
        <p aria-live="polite" role="status">
          {status === 'sent'
            ? 'Your inquiry was received.'
            : status === 'error'
              ? 'Submission failed. Please try again.'
              : ''}
        </p>
      </form>
    </div>
  )
}

export function QuoteButton({
  subject,
  compact,
  label = 'Request Quote',
}: {
  subject: string
  compact?: boolean
  label?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button
        className="sts-button"
        type="button"
        aria-haspopup="dialog"
        onClick={() => ref.current?.showModal()}
      >
        {compact ? (
          <>
            <ClipboardList size={16} />
            <span>{label}</span>
            <b>RFQ</b>
          </>
        ) : (
          label + ' →'
        )}
      </button>
      <dialog
        className="sts-dialog"
        ref={ref}
        aria-label={label}
        onClick={(e) => {
          if (e.target === e.currentTarget) ref.current?.close()
        }}
      >
        <div>
          <header>
            <h2>{label}</h2>
            <button type="button" aria-label="Close" onClick={() => ref.current?.close()}>
              ×
            </button>
          </header>
          <p>{subject}</p>
          <RFQForm modal site="sinotile-sourcing" subject={label + ' · ' + subject} />
        </div>
      </dialog>
    </>
  )
}

export function FloatingChat() {
  const preview = useContext(Preview)
  return (
    <SupplyContact
      preview={preview}
      label="Contact sales"
      email="sales@sinotilesourcing.com"
      whatsapp={WHATSAPP.split('?')[0]}
    />
  )
}
