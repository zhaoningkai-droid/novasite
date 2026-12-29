'use client'

import { useState, type FormEvent } from 'react'

import type { SiteLocale } from '@/platform/site-locales'
import { templateCopy } from '@/platform/new-templates/copy'
import { tenantInquiryRequiredFields } from '@/platform/inquiry/required-fields'
import { useInquirySubmission } from '@/platform/inquiry/useInquirySubmission'

const addressLabels: Record<SiteLocale, string> = {
  zh: '地址',
  en: 'Address',
  es: 'Dirección',
  fr: 'Adresse',
  de: 'Adresse',
  pt: 'Endereço',
  ru: 'Адрес',
  ar: 'العنوان',
  ja: '住所',
  ko: '주소',
  id: 'Alamat',
}

export function ExecutiveTenantContactForm({
  locale,
  site,
  requiredFields = {},
}: {
  locale: SiteLocale
  site: string
  requiredFields?: Record<string, boolean>
}) {
  const t = templateCopy(locale)
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const required = tenantInquiryRequiredFields(site, requiredFields)
  const submitInquiry = useInquirySubmission()
  const submit = async (event: FormEvent<HTMLFormElement>) => {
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
  const mark = (name: keyof typeof required) => (required[name] ? ' *' : '')

  return (
    <>
      {status === 'sent' ? (
        <p aria-live="polite" className="ed-contact-success" role="status">
          {t.sent}
        </p>
      ) : null}
      <form method="post" className="ed-contact-form" onSubmit={submit}>
        {required.company || site === 'sinotile-sourcing' ? (
          <label>
            <span>{t.company}{mark('company')}</span>
            <input autoComplete="organization" maxLength={180} name="company" required={required.company} />
          </label>
        ) : null}
        <label>
          <span>
            {t.name}
            {mark('name')}
          </span>
          <input autoComplete="name" maxLength={120} name="name" required={required.name} />
        </label>
        <label>
          <span>
            {t.phone}
            {mark('phone')}
          </span>
          <input autoComplete="tel" maxLength={80} name="phone" required={required.phone} />
        </label>
        <label>
          <span>{addressLabels[locale]}</span>
          <input autoComplete="street-address" maxLength={300} name="address" />
        </label>
        <label>
          <span>
            {t.email}
            {mark('email')}
          </span>
          <input
            autoComplete="email"
            maxLength={200}
            name="email"
            required={required.email}
            type="email"
          />
        </label>
        <label className="ed-contact-form__message">
          <span>
            {t.message}
            {mark('message')}
          </span>
          <textarea
            placeholder={
              site === 'dexin-gujian' && locale === 'zh'
                ? '请填写至少 10 个字，例如：苏州庭院屋面约 120 平方米，想了解小青瓦及配件报价，下月到货。'
                : undefined
            }
            maxLength={4000}
            minLength={required.message ? 10 : undefined}
            name="message"
            required={required.message}
            rows={4}
          />
        </label>
        <label aria-hidden="true" className="ed-contact-honeypot">
          <span>Website</span>
          <input autoComplete="off" name="website" tabIndex={-1} />
        </label>
        {status === 'error' ? (
          <p className="ed-contact-error" role="alert">
            {t.error}
          </p>
        ) : null}
        <button className="ed-button ed-button--blue" disabled={status === 'sending'} type="submit">
          {status === 'sending' ? t.sending : t.send}
        </button>
      </form>
    </>
  )
}
