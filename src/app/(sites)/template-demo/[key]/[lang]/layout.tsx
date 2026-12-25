import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

import '@/app/(frontend)/globals.css'
import './executive-demo.css'
import { getLegacyTemplate } from '@/platform/legacy-template-catalog'
import { getNewTemplate } from '@/platform/new-templates/registry'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ key: string; lang: string }>
}): Promise<Metadata> {
  const { key } = await params
  const title = getNewTemplate(key)?.name || getLegacyTemplate(key)?.name || (
    key === 'spec-supply-v1' ? '工程采购 · 规格目录' : key === 'trinasolar-energy-v1' ? '智慧能源 · 天合风格' : key === 'power-705-v1'
      ? '配电柜 · 工业'
      : key === 'autoparts-571-v1'
        ? '紧固件 · 标准件'
        : '商务工业 · 专业｜古建')
  return {
    title: `${title}｜模板演示`,
    description: '独立站模板效果预览。品牌、产品、图片和资料仅作演示，不导入客户站。',
    robots: { index: false, follow: false },
  }
}

export default async function TemplateDemoLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ key: string; lang: string }>
}) {
  const { key, lang } = await params
  const host = (await headers()).get('host')?.split(':')[0]?.toLowerCase()
  if (process.env.PLATFORM_DOMAINS_ENABLED === 'true' && host === 'demo.' + process.env.PLATFORM_ROOT_DOMAIN?.toLowerCase()) {
    const { allowedDemo } = await import('@/platform/commercial/catalog-public')
    if (!await allowedDemo(key, lang)) notFound()
  }
  return (
    <html
      lang={lang === 'zh' ? 'zh-CN' : lang}
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      data-theme="light"
      suppressHydrationWarning
    >
      <body>{children}</body>
    </html>
  )
}
