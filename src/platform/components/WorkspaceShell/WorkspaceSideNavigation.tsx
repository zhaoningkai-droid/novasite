'use client'

import Link from 'next/link'
import {
  CircleHelp,
  Clapperboard,
  FileText,
  FolderOpen,
  ImagePlus,
  SearchCheck,
  Send,
  SlidersHorizontal,
  ChartNoAxesCombined,
  ChevronDown,
  ContactRound,
  FolderTree,
  Globe2,
  LayoutDashboard,
  Inbox,
  MenuSquare,
  Package,
  Settings,
  UsersRound,
  Share2,
  CalendarDays,
  History,
  Video,
  LogOut,
  UserCog,
} from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { useState } from 'react'
import {
  geoKeywordPath,
  isGeoWorkspace,
  isKnowledgeWorkspace,
  isVideoWorkspace,
  videoWorkspacePath,
} from '@/platform/geo/navigation'

import { isSocialWorkspace, socialPath } from '@/platform/social/navigation'

type Props = {
  canEditContent: boolean
  canManageSite: boolean
  canManageInquiries?: boolean
  companySlug: string
  companyName?: string
  onNavigate?: () => void
}

export function WorkspaceSideNavigation({
  companySlug,
  canEditContent,
  canManageSite,
  canManageInquiries = false,
  onNavigate,
}: Props) {
  const pathname = usePathname()
  if (isSocialWorkspace(pathname)) {
    const links = [
      { section: 'accounts', label: '账号管理', icon: UsersRound },
      { section: 'publish', label: '视频发布', icon: Video },
      { section: 'plans', label: '发布计划', icon: CalendarDays },
      { section: 'records', label: '发布记录', icon: History },
    ]
    return <aside className="workspace-side-navigation" aria-label="社媒运营功能导航"><nav>
      {links.filter(link => canEditContent || link.section === 'records').map(link => {
        const Icon = link.icon
        const href = socialPath(companySlug, link.section)
        return <div key={link.section}>
          {link.section === 'publish' && <div className="workspace-side-navigation__label">内容发布</div>}
          <Link className="workspace-side-navigation__link" href={href} onClick={onNavigate}
            aria-current={pathname === href ? 'page' : undefined}>
            <Icon size={16} aria-hidden="true" /><span>{link.label}</span>
          </Link>
        </div>
      })}
      <span className="workspace-side-navigation__link" aria-disabled="true" style={{ opacity: .5 }}>
        <Share2 size={16} aria-hidden="true" />社媒数据（暂未开放）
      </span>
    </nav></aside>
  }
  if (isVideoWorkspace(pathname)) {
    const videoBase = videoWorkspacePath(companySlug)
    const materialsActive = pathname.endsWith('/video/materials')
    const imageAiActive = pathname.endsWith('/video/image-ai')
    const tasksActive = !materialsActive && !imageAiActive
    return (
      <aside className="workspace-side-navigation" aria-label="AI 云剪功能导航">
        <nav>
          {canEditContent && (
            <>
              <Link
                aria-current={tasksActive ? 'page' : undefined}
                className="workspace-side-navigation__link"
                href={videoBase}
                onClick={onNavigate}
              >
                <Clapperboard size={16} aria-hidden="true" />
                <span>视频任务与创作</span>
              </Link>
              <Link
                aria-current={imageAiActive ? 'page' : undefined}
                className="workspace-side-navigation__link"
                href={`${videoBase}/image-ai`}
                onClick={onNavigate}
              >
                <ImagePlus size={16} aria-hidden="true" />
                <span>模型配置</span>
              </Link>
              <Link
                aria-current={materialsActive ? 'page' : undefined}
                className="workspace-side-navigation__link"
                href={`${videoBase}/materials`}
                onClick={onNavigate}
              >
                <SlidersHorizontal size={16} aria-hidden="true" />
                <span>实拍素材与默认配置</span>
              </Link>
            </>
          )}
        </nav>
      </aside>
    )
  }
  if (isKnowledgeWorkspace(pathname))
    return (
      <aside className="workspace-side-navigation" aria-label="企业知识库功能导航">
        <nav>
          {canEditContent && (
            <Link
              className="workspace-side-navigation__link"
              aria-current="page"
              href={`/workspace/${encodeURIComponent(companySlug)}/knowledge`}
              onClick={onNavigate}
            >
              <FolderOpen size={16} aria-hidden="true" />
              <span>企业知识库</span>
            </Link>
          )}
        </nav>
      </aside>
    )
  if (isGeoWorkspace(pathname)) {
    const geoBase = `/workspace/${companySlug}/geo`
    const creationActive = pathname.includes('/geo/creation') || pathname.includes('/geo/articles')
    const publishActive = ['/geo/publish', '/geo/plans', '/geo/records'].some((part) =>
      pathname.includes(part),
    )
    return (
      <aside
        className="workspace-side-navigation workspace-side-navigation--geo"
        aria-label="GEO优化功能导航"
      >
        <nav>
          {canEditContent && (
            <>
              <Link
                aria-current={pathname.startsWith(geoKeywordPath(companySlug)) ? 'page' : undefined}
                className="workspace-side-navigation__link"
                href={geoKeywordPath(companySlug)}
                onClick={onNavigate}
              >
                <SearchCheck size={16} aria-hidden="true" />
                <span>GEO优化词</span>
              </Link>
              <Link
                className="workspace-side-navigation__link"
                href={`${geoBase}/materials`}
                onClick={onNavigate}
                aria-current={pathname.includes('/geo/materials') ? 'page' : undefined}
              >
                <FolderOpen size={16} aria-hidden="true" />
                <span>素材库</span>
              </Link>
              <details className="workspace-side-navigation__group" open>
                <summary className={creationActive ? 'is-active' : ''}>
                  <FileText size={16} aria-hidden="true" />
                  <span>内容创作</span>
                  <ChevronDown size={13} aria-hidden="true" />
                </summary>
                <Link
                  className="workspace-side-navigation__link is-child"
                  href={`${geoBase}/creation`}
                  onClick={onNavigate}
                  aria-current={creationActive ? 'page' : undefined}
                >
                  文章创作
                </Link>
              </details>
              <details className="workspace-side-navigation__group" open>
                <summary className={publishActive ? 'is-active' : ''}>
                  <Send size={16} aria-hidden="true" />
                  <span>内容发布</span>
                  <ChevronDown size={13} aria-hidden="true" />
                </summary>
                {[
                  ['publish', '文章发布'],
                  ['plans', '发布计划'],
                  ['records', '发布记录'],
                ].map(([path, label]) => (
                  <Link
                    key={path}
                    className="workspace-side-navigation__link is-child"
                    href={`${geoBase}/${path}`}
                    onClick={onNavigate}
                    aria-current={pathname.includes(`/geo/${path}`) ? 'page' : undefined}
                  >
                    {label}
                  </Link>
                ))}
              </details>
              <Link
                className="workspace-side-navigation__link"
                href={`${geoBase}/visibility`}
                onClick={onNavigate}
                aria-current={pathname.includes('/geo/visibility') ? 'page' : undefined}
              >
                <ChartNoAxesCombined size={16} aria-hidden="true" />
                <span>GEO报表</span>
              </Link>
              {process.env.NODE_ENV !== 'production' && (
                <Link
                  className="workspace-side-navigation__link"
                  href={`${geoBase}/detection`}
                  onClick={onNavigate}
                  aria-current={pathname.includes('/geo/detection') ? 'page' : undefined}
                >
                  <ChartNoAxesCombined size={16} aria-hidden="true" />
                  <span>检测任务与证据</span>
                </Link>
              )}
            </>
          )}
        </nav>
      </aside>
    )
  }
  const base = `/workspace/${companySlug}/website`
  const path = pathname.slice(base.length)
  const items = [
    {
      href: `${base}/analytics`,
      label: '网站数据',
      icon: LayoutDashboard,
      active: path === '/analytics',
    },
    ...(canManageInquiries
      ? [
          {
            href: `${base}/inquiries`,
            label: '询盘收件箱',
            icon: Inbox,
            active: path === '/inquiries',
          },
        ]
      : []),
    ...(canEditContent
      ? [
          {
            href: `${base}/homepage`,
            label: '首页管理',
            icon: LayoutDashboard,
            active: path === '/homepage',
          },
          {
            href: `${base}/categories`,
            label: '分类管理',
            icon: FolderTree,
            active: path === '/categories',
          },
          {
            href: `${base}/content`,
            label: '内容管理',
            icon: Package,
            active: path.startsWith('/content'),
          },
          { href: `${base}/profile`, label: 'SEO 文案', icon: Settings, active: path === '/profile' },
          { href: `${base}/about`, label: '关于我们', icon: UsersRound, active: path === '/about' },
          { href: `${base}/faqs`, label: '常见问题', icon: CircleHelp, active: path === '/faqs' },
          {
            href: `${base}/contact`,
            label: '联系我们',
            icon: ContactRound,
            active: path === '/contact',
          },
          {
            href: `${base}/navigation`,
            label: '网站导航',
            icon: MenuSquare,
            active: path === '/navigation',
          },
        ]
      : []),
    ...(canManageSite
      ? [{ href: `${base}/sites`, label: '站点与模板', icon: Globe2, active: path === '/sites' }]
      : []),
  ]

  const router = useRouter()
  const [signingOut, setSigningOut] = useState(false)
  const signOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    try {
      const response = await fetch('/api/users/logout', { method: 'POST' })
      if (response.ok) {
        router.replace('/login')
        router.refresh()
      } else setSigningOut(false)
    } catch {
      setSigningOut(false)
    }
  }

  return (
    <aside className="workspace-side-navigation" aria-label="独立站功能导航">
      <nav>
        {items.map(({ href, label, icon: Icon, active }) => (
          <Link
            aria-current={active ? 'page' : undefined}
            className="workspace-side-navigation__link"
            href={href}
            key={href}
            onClick={onNavigate}
          >
            <Icon size={18} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        ))}
        <div style={{ marginTop: 'auto', paddingTop: 14, borderTop: '1px solid #edf0f5', display: 'grid', gap: 4 }}>
          <Link className="workspace-side-navigation__link" href="/workspace/account" onClick={onNavigate}>
            <UserCog size={17} aria-hidden="true" />
            <span>账号与服务</span>
          </Link>
          <button
            className="workspace-side-navigation__link"
            disabled={signingOut}
            onClick={() => void signOut()}
            style={{ background: 'none', border: 0, cursor: 'pointer', textAlign: 'left', width: '100%' }}
            type="button"
          >
            <LogOut size={17} aria-hidden="true" />
            <span>{signingOut ? '正在退出…' : '退出登录'}</span>
          </button>
        </div>
      </nav>
    </aside>
  )
}
