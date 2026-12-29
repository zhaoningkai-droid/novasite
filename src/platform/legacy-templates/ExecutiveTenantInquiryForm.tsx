'use client'

import { ArrowRight } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { inquiryRequiredFields, inquiryTextLimits } from '@/platform/inquiry/required-fields'
import { useInquirySubmission } from '@/platform/inquiry/useInquirySubmission'
import { templateCopy } from '@/platform/new-templates/copy'
import type { SiteLocale } from '@/platform/site-locales'

const fieldCopy: Record<SiteLocale, { name: string; message: string }> = {
  zh: { name: '称呼', message: '项目需求' },
  en: { name: 'Name', message: 'Project requirements' },
  es: { name: 'Nombre', message: 'Requisitos del proyecto' },
  fr: { name: 'Nom', message: 'Besoins du projet' },
  de: { name: 'Name', message: 'Projektanforderungen' },
  pt: { name: 'Nome', message: 'Requisitos do projeto' },
  ru: { name: 'Имя', message: 'Требования к проекту' },
  ar: { name: 'الاسم', message: 'متطلبات المشروع' },
  ja: { name: 'お名前', message: 'ご要望内容' },
  ko: { name: '성함', message: '프로젝트 요구사항' },
  id: { name: 'Nama', message: 'Kebutuhan proyek' },
}

/** The live homepage uses the demo's form layout, with the real tenant submission endpoint. */
export function ExecutiveTenantInquiryForm({
  locale,
  site,
  requiredFields = {},
}: {
  locale: SiteLocale
  site: string
  requiredFields?: Record<string, boolean>
}) {
  const labels = templateCopy(locale)
  const fields = fieldCopy[locale]
  const required = inquiryRequiredFields(requiredFields)
  const submitInquiry = useInquirySubmission()
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (status === 'sending') return
    const form = event.currentTarget
    setStatus('sending')
    try {
      if (await submitInquiry(form, site, locale)) setStatus('sent')
    } catch {
      setStatus('error')
    }
  }

  return (
    <form method="post" className="ed-inquiry-form" onSubmit={submit}>
      <div className="ed-inquiry-form__row">
        <label>
          {fields.name}
          {required.name ? ' *' : ''}
          <input
            autoComplete="name"
            maxLength={inquiryTextLimits.name}
            name="name"
            required={required.name}
          />
        </label>
        <label>
          {labels.email}
          {required.email ? ' *' : ''}
          <input
            autoComplete="email"
            maxLength={inquiryTextLimits.email}
            name="email"
            required={required.email}
            type="email"
          />
        </label>
      </div>
      <label>
        {labels.phone}
        {required.phone ? ' *' : ''}
        <input
          autoComplete="tel"
          maxLength={inquiryTextLimits.phone}
          name="phone"
          required={required.phone}
          type="tel"
        />
      </label>
      {required.company ? (
        <label>
          {labels.company} *
          <input
            autoComplete="organization"
            maxLength={inquiryTextLimits.company}
            name="company"
            required
          />
        </label>
      ) : null}
      <label>
        {fields.message}
        {required.message ? ' *' : ''}
        <textarea
          placeholder={
            site === 'dexin-gujian' && locale === 'zh'
              ? '请填写至少 10 个字，例如：苏州庭院屋面约 120 平方米，想了解小青瓦及配件报价，下月到货。'
              : undefined
          }
          maxLength={inquiryTextLimits.message}
          minLength={10}
          name="message"
          required={required.message}
          rows={4}
        />
      </label>
      <label aria-hidden="true" className="ed-contact-honeypot">
        <span>Website</span>
        <input autoComplete="off" name="website" tabIndex={-1} />
      </label>
      <button className="ed-button ed-button--blue" disabled={status === 'sending'} type="submit">
        {status === 'sending' ? labels.sending : labels.send}
        <ArrowRight aria-hidden="true" size={17} />
      </button>
      <p
        aria-live="polite"
        className={
          status === 'error'
            ? 'ed-inquiry-form__message ed-contact-error'
            : 'ed-inquiry-form__message'
        }
        role={status === 'error' ? 'alert' : 'status'}
      >
        {status === 'sent' ? labels.sent : status === 'error' ? labels.error : ''}
      </p>
    </form>
  )
}
