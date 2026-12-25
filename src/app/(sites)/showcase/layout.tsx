import type { ReactNode } from 'react'
import './showcase.css'
export const dynamic = 'force-dynamic'
export const metadata = { title: '企业网站模板展示中心', robots: { index: false, follow: false } }
export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="zh-CN"><body>{children}</body></html>
}
