'use client'

import Link from 'next/link'
import { ArrowUpRight, Globe2, Menu, X } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { WorkspaceCompany } from '@/platform/workspace'
import { WorkspacePermissionsProvider } from './WorkspacePermissions'
import { WorkspaceCompanySwitcher } from './WorkspaceCompanySwitcher'
import { WorkspaceLocaleSwitcher } from './WorkspaceLocaleSwitcher'
import { WorkspaceSideNavigation } from './WorkspaceSideNavigation'
import { WorkspaceTopNavigation } from './WorkspaceTopNavigation'
import { isGeoWorkspace, isKnowledgeWorkspace, isVideoWorkspace } from '@/platform/geo/navigation'
import { isSocialWorkspace } from '@/platform/social/navigation'
import '../GeoWorkspace/geo-reference.scss'

const pageName = (pathname: string) => {
  if (isSocialWorkspace(pathname)) return ({
    accounts: '账号管理', publish: '视频发布', plans: '发布计划', records: '发布记录',
  } as Record<string, string>)[pathname.split('/').at(-1) || ''] || '社媒运营'
  if (isVideoWorkspace(pathname)) {
    if (pathname.endsWith('/video/materials')) return '实拍素材与默认配置'
    if (pathname.endsWith('/video/image-ai')) return '模型配置'
    if (/\/video\/[^/]+$/.test(pathname) && !pathname.endsWith('/video')) return '视频创作工作台'
    return 'AI 云剪'
  }
  if (isKnowledgeWorkspace(pathname)) return '企业知识库'
  if (isGeoWorkspace(pathname)) {
    if (pathname.includes('/geo/plans')) return 'GEO发布计划'
    if (pathname.includes('/geo/publish')) return 'GEO文章发布'
    if (pathname.includes('/geo/records/')) return 'GEO发布记录详情'
    if (pathname.endsWith('/geo/records')) return 'GEO发布记录'
    if (pathname.includes('/geo/articles/')) return 'GEO文章编辑'
    if (pathname.endsWith('/geo/articles')) return 'GEO创作记录'
    if (pathname.includes('/geo/creation/')) return 'GEO创作任务配置'
    if (pathname.endsWith('/geo/creation')) return 'GEO文章创作'
    if (pathname.includes('/geo/materials/')) return 'GEO素材组配置'
    if (pathname.endsWith('/geo/materials')) return 'GEO素材库'
    return pathname.includes('/geo/keywords/') ? 'GEO优化词配置' : 'GEO优化词'
  }
  const route = pathname.split('/website/')[1] || 'analytics'
  const base = route.startsWith('content/news')
    ? '新闻文章'
    : route.startsWith('content/cases')
      ? '案例'
      : route.startsWith('content/blog')
        ? '博客'
        : route.startsWith('content/')
          ? '产品'
          : route === 'content'
            ? '产品'
            : (
                {
                  analytics: '网站数据',
                  inquiries: '询盘收件箱',
                  homepage: '首页',
                  categories: '分类管理',
                  about: '关于我们',
                  faqs: '常见问题',
                  contact: '联系我们',
                  navigation: '网站导航',
                  sites: '站点与模板',
                } as Record<string, string>
              )[route] || '独立站工作台'
  if (route.endsWith('/edit')) return `编辑${base}`
  if (route.endsWith('/new')) return `新增${base}`
  if (route.endsWith('/translations')) return `${base}语言管理`
  return base
}

type Props = {
  children: ReactNode
  companies: WorkspaceCompany[]
  currentCompany: WorkspaceCompany
  canEditContent: boolean
  canViewSocial: boolean
  canManageSite: boolean
  canManageInquiries?: boolean
  customerMode?: boolean
  enabledModules?: string[]
  customerBrand?: { name: string; logoURL?: string }
  serviceNotice?: { level: 'warning' | 'danger'; text: string }
}

export function WorkspaceFrame({
  children,
  companies,
  currentCompany,
  canEditContent,
  canViewSocial,
  canManageSite,
  canManageInquiries = false,
  customerMode = false,
  enabledModules,
  customerBrand,
  serviceNotice,
}: Props) {
  const pathname = usePathname()
  const [mobileOpen, setMobileOpen] = useState(false)
  const menuRef = useRef<HTMLButtonElement>(null)
  const sidebarRef = useRef<HTMLDivElement>(null)
  const currentPageName = pageName(pathname)
  const moduleName = isSocialWorkspace(pathname) ? '社媒运营' : isVideoWorkspace(pathname)
    ? 'AI 云剪'
    : isKnowledgeWorkspace(pathname)
      ? '企业知识库'
      : isGeoWorkspace(pathname)
        ? 'GEO优化'
        : '独立站管理'
  const closeSidebar = () => {
    setMobileOpen(false)
    menuRef.current?.focus()
  }

  useEffect(() => {
    document.title = customerMode
      ? `${currentPageName} · ${customerBrand?.name || currentCompany.name}`
      : `${currentPageName} · ${currentCompany.name} | NovaSite ${moduleName}`
  }, [currentCompany.name, currentPageName, moduleName, customerMode, customerBrand?.name])

  useEffect(() => {
    if (!mobileOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    sidebarRef.current?.querySelector<HTMLAnchorElement>('a[aria-current="page"], a')?.focus()
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false)
        menuRef.current?.focus()
      }
      if (event.key !== 'Tab') return
      const focusable = sidebarRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled)',
      )
      if (!focusable?.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', keydown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', keydown)
    }
  }, [mobileOpen])

  return (
    <WorkspacePermissionsProvider canEditContent={canEditContent} canManageSite={canManageSite} canEditSiteContent={canManageSite || customerMode} customerMode={customerMode}>
      <div
        className={`workspace-shell${isGeoWorkspace(pathname) ? ' workspace-shell--geo' : ''}`}
        data-workspace-company={currentCompany.slug}
      >
        <a className="workspace-shell__skip" href="#workspace-main">
          跳到页面内容
        </a>
        <header className="workspace-shell__header">
          {customerMode ? (
            <Link className="workspace-shell__brand" href={`/workspace/${currentCompany.slug}/website/homepage`}
              aria-label={`${customerBrand?.name || currentCompany.name} 工作台`}>
              {customerBrand?.logoURL ? (
                // Customer-managed media may be served through the authenticated media route.
                // eslint-disable-next-line @next/next/no-img-element
                <img className="workspace-shell__customer-logo" src={customerBrand.logoURL} alt="" />
              ) : <span className="workspace-shell__brand-mark"><Globe2 size={21} aria-hidden="true" /></span>}
              <span><strong>{customerBrand?.name || currentCompany.name}</strong></span>
            </Link>
          ) : (
            <Link aria-label="NovaSite 公司列表" className="workspace-shell__brand" href="/workspace/companies">
              <span className="workspace-shell__brand-mark"><Globe2 size={21} aria-hidden="true" /></span>
              <span><strong>NovaSite</strong></span>
            </Link>
          )}
          <WorkspaceTopNavigation
            companySlug={currentCompany.slug}
            canUseGeo={customerMode ? Boolean(enabledModules?.includes('geo')) : canEditContent}
            canUseKnowledge={customerMode ? Boolean(enabledModules?.includes('knowledge')) : canEditContent}
            canUseVideo={customerMode ? Boolean(enabledModules?.includes('video')) : canEditContent}
            showTranslation={!customerMode}
            canUseSocial={canViewSocial}
            socialReadOnly={!canEditContent}
          />
          <div className="workspace-shell__company">
            <WorkspaceLocaleSwitcher
              activeLocale={currentCompany.defaultLocale}
              companySlug={currentCompany.slug}
              enabledLocales={currentCompany.enabledLocales}
              primaryDomain={currentCompany.primaryDomain}
              siteDefaultLocale={currentCompany.siteDefaultLocale}
            />
            {!customerMode && <WorkspaceCompanySwitcher companies={companies} currentCompany={currentCompany} />}
          </div>
        </header>
        <div className="workspace-shell__body">
          {mobileOpen && (
            <button
              className="workspace-shell__scrim"
              onClick={closeSidebar}
              aria-label="关闭功能导航"
              type="button"
            />
          )}
          <div
            className={mobileOpen ? 'workspace-shell__sidebar is-open' : 'workspace-shell__sidebar'}
            id="workspace-navigation"
            ref={sidebarRef}
            role={mobileOpen ? 'dialog' : undefined}
            aria-modal={mobileOpen || undefined}
            aria-label={mobileOpen ? `${moduleName}功能导航` : undefined}
          >
            <button
              className="workspace-shell__mobile-close"
              onClick={closeSidebar}
              aria-label="关闭功能导航"
              type="button"
            >
              <X size={20} />
            </button>
            <WorkspaceSideNavigation
              canEditContent={canEditContent}
              canManageSite={canManageSite}
              canManageInquiries={canManageInquiries}
              companySlug={currentCompany.slug}
              companyName={currentCompany.name}
              onNavigate={() => setMobileOpen(false)}
            />
          </div>
          <div className="workspace-shell__workarea">
            <div className="workspace-shell__context">
              <button
                aria-controls="workspace-navigation"
                aria-expanded={mobileOpen}
                aria-label="打开功能导航"
                className="workspace-shell__mobile-menu"
                onClick={() => setMobileOpen(true)}
                ref={menuRef}
                type="button"
              >
                <Menu size={20} />
              </button>
              <a
                className="workspace-shell__preview"
                href={`/s/${currentCompany.slug}/${currentCompany.defaultLocale}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Globe2 size={15} aria-hidden="true" />
                预览网站
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </div>
            <main className="workspace-shell__content" id="workspace-main" tabIndex={-1}>
              {serviceNotice ? (
                <div
                  role="status"
                  style={{
                    marginBottom: 14,
                    padding: '10px 14px',
                    borderRadius: 10,
                    fontSize: 13,
                    fontWeight: 500,
                    border: serviceNotice.level === 'danger' ? '1px solid #fecaca' : '1px solid #fde68a',
                    background: serviceNotice.level === 'danger' ? '#fef2f2' : '#fffbeb',
                    color: serviceNotice.level === 'danger' ? '#991b1b' : '#92400e',
                  }}
                >
                  {serviceNotice.text}
                </div>
              ) : null}
              <div className="workspace-shell__page" key={pathname}>
                {children}
              </div>
            </main>
          </div>
        </div>
      </div>
    </WorkspacePermissionsProvider>
  )
}
