'use client'

import { useEffect, useState } from 'react'
import type { SiteLocale } from '@/platform/site-locales'

const COPY: Record<SiteLocale, { text: string; accept: string; essential: string }> = {
  zh: { text: '本网站使用必要的 Cookie 以保障基础浏览与安全体验。', accept: '全部接受', essential: '仅必要' },
  en: { text: 'We use cookies to improve your browsing experience and analyze site traffic.', accept: 'Accept all', essential: 'Essential only' },
  es: { text: 'Utilizamos cookies para mejorar su experiencia y analizar el tráfico del sitio.', accept: 'Aceptar todo', essential: 'Solo necesarias' },
  fr: { text: 'Nous utilisons des cookies pour améliorer votre navigation et analyser le trafic.', accept: 'Tout accepter', essential: 'Essentiels' },
  de: { text: 'Wir verwenden Cookies, um Ihr Surferlebnis zu verbessern und den Datenverkehr zu analysieren.', accept: 'Alle akzeptieren', essential: 'Nur notwendige' },
  pt: { text: 'Usamos cookies para melhorar sua experiência e analisar o tráfego do site.', accept: 'Aceitar tudo', essential: 'Apenas essenciais' },
  ru: { text: 'Мы используем файлы cookie для улучшения работы сайта и анализа трафика.', accept: 'Принять все', essential: 'Только нужные' },
  ar: { text: 'نستخدم ملفات تعريف الارتباط لتحسين تجربة التصفح وتحليل حركة المرور.', accept: 'قبول الكل', essential: 'الضرورية فقط' },
  ja: { text: '当サイトでは利便性向上とアクセス解析のためにCookieを使用しています。', accept: 'すべて許可', essential: '必須のみ' },
  ko: { text: '본 사이트는 원활한 서비스 제공 및 트래픽 분석을 위해 쿠키를 사용합니다.', accept: '모두 허용', essential: '필수만 허용' },
  id: { text: 'Kami menggunakan cookie untuk meningkatkan pengalaman Anda dan menganalisis lalu lintas situs.', accept: 'Terima semua', essential: 'Hanya perlu' },
}

export function CookieConsent({ locale }: { locale: SiteLocale }) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (locale === 'zh') return
    try {
      if (!window.localStorage.getItem('novasite_cookie_consent')) {
        setVisible(true)
      }
    } catch { /* ignore storage errors */ }
  }, [locale])

  if (!visible) return null
  const t = COPY[locale] || COPY.en

  const choose = (choice: 'all' | 'essential') => {
    try {
      window.localStorage.setItem('novasite_cookie_consent', choice)
    } catch { /* ignore */ }
    setVisible(false)
  }

  return (
    <aside
      aria-label="Cookie consent"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      style={{
        position: 'fixed',
        bottom: 16,
        left: 16,
        right: 16,
        maxWidth: 680,
        margin: '0 auto',
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.94)',
        color: '#f8fafc',
        borderRadius: 12,
        padding: '12px 16px',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        fontSize: 13,
        boxShadow: '0 10px 30px rgba(0,0,0,0.2)',
      }}
    >
      <span style={{ flex: '1 1 260px', lineHeight: 1.5 }}>{t.text}</span>
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          onClick={() => choose('essential')}
          style={{
            background: 'transparent',
            color: '#cbd5e1',
            border: '1px solid #475569',
            borderRadius: 8,
            padding: '6px 12px',
            fontSize: 12,
            cursor: 'pointer',
          }}
          type="button"
        >
          {t.essential}
        </button>
        <button
          onClick={() => choose('all')}
          style={{
            background: '#2563eb',
            color: '#fff',
            border: 0,
            borderRadius: 8,
            padding: '6px 14px',
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
          }}
          type="button"
        >
          {t.accept}
        </button>
      </div>
    </aside>
  )
}
