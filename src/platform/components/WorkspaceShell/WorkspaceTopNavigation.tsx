'use client'

import { Clapperboard, Layers3, LogOut, LoaderCircle, Share2 } from 'lucide-react'
import Link from 'next/link'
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
import { WorkspaceTranslationAssistant } from './WorkspaceTranslationAssistant'

export function WorkspaceTopNavigation({
  companySlug,
  canUseGeo = false,
  canUseKnowledge = false,
  canUseVideo = false,
  canUseSocial = false,
  socialReadOnly = false,
  showTranslation = true,
}: {
  companySlug?: string
  canUseGeo?: boolean
  canUseKnowledge?: boolean
  canUseVideo?: boolean
  canUseSocial?: boolean
  socialReadOnly?: boolean
  showTranslation?: boolean
} = {}) {
  const router = useRouter()
  const pathname = usePathname()
  const geoActive = isGeoWorkspace(pathname)
  const knowledgeActive = isKnowledgeWorkspace(pathname)
  const videoActive = isVideoWorkspace(pathname)
  const socialActive = isSocialWorkspace(pathname)
  const websiteActive = !geoActive && !knowledgeActive && !videoActive && !socialActive
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState('')

  const signOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    setError('')
    try {
      const response = await fetch('/api/users/logout', { method: 'POST' })
      if (!response.ok) throw new Error('退出登录失败，请重试。')
      router.replace('/login')
      router.refresh()
    } catch {
      setError('暂时无法退出，请检查网络后重试。')
      setSigningOut(false)
    }
  }

  return (
    <>
      <nav aria-label="平台主导航" className="workspace-top-navigation">
        {companySlug ? (
          <>
            <Link
              aria-current={websiteActive ? 'page' : undefined}
              className={`workspace-top-navigation__item ${websiteActive ? 'is-active' : ''}`}
              href={`/workspace/${companySlug}/website/analytics`}
            >
              <Layers3 size={16} aria-hidden="true" />
              独立站
            </Link>
            {canUseGeo && (
              <Link
                aria-current={geoActive ? 'page' : undefined}
                className={`workspace-top-navigation__item ${geoActive ? 'is-active' : ''}`}
                href={geoKeywordPath(companySlug)}
              >
                GEO优化
              </Link>
            )}
            {canUseKnowledge && (
              <Link
                aria-current={knowledgeActive ? 'page' : undefined}
                className={`workspace-top-navigation__item ${knowledgeActive ? 'is-active' : ''}`}
                href={`/workspace/${encodeURIComponent(companySlug)}/knowledge`}
              >
                企业知识库
              </Link>
            )}
            {canUseVideo && (
              <Link
                aria-current={videoActive ? 'page' : undefined}
                className={`workspace-top-navigation__item ${videoActive ? 'is-active' : ''}`}
                href={videoWorkspacePath(companySlug)}
              >
                <Clapperboard size={15} aria-hidden="true" />
                AI 云剪
              </Link>
            )}
            {canUseSocial && (
              <Link aria-current={socialActive ? 'page' : undefined}
                className={`workspace-top-navigation__item ${socialActive ? 'is-active' : ''}`}
                href={socialPath(companySlug, socialReadOnly ? 'records' : 'accounts')}>
                <Share2 size={16} aria-hidden="true" /> 社媒运营
              </Link>
            )}
          </>
        ) : (
          <span aria-current="page" className="workspace-top-navigation__item is-active">
            <Layers3 size={16} aria-hidden="true" />
            独立站
          </span>
        )}
      </nav>
      <div className="workspace-top-navigation__utilities">
        {error && (
          <span className="workspace-top-navigation__logout-error" role="alert">
            {error}
          </span>
        )}
        {companySlug && websiteActive && showTranslation && (
          <WorkspaceTranslationAssistant companySlug={companySlug} />
        )}
        <Link href="/workspace/account">账号与服务</Link>
        <button
          aria-label="退出登录"
          className="workspace-top-navigation__logout"
          disabled={signingOut}
          onClick={() => void signOut()}
          type="button"
        >
          {signingOut ? (
            <LoaderCircle
              className="workspace-top-navigation__spinner"
              size={16}
              aria-hidden="true"
            />
          ) : (
            <LogOut size={16} aria-hidden="true" />
          )}
          <span>{signingOut ? '正在退出…' : '退出'}</span>
        </button>
      </div>
    </>
  )
}
