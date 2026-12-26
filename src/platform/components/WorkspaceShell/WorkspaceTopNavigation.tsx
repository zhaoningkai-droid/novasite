'use client'

import { Clapperboard, Layers3, Share2 } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  geoKeywordPath,
  isGeoWorkspace,
  isKnowledgeWorkspace,
  isVideoWorkspace,
  videoWorkspacePath,
} from '@/platform/geo/navigation'
import { isSocialWorkspace, socialPath } from '@/platform/social/navigation'

export function WorkspaceTopNavigation({
  companySlug,
  canUseGeo = false,
  canUseKnowledge = false,
  canUseVideo = false,
  canUseSocial = false,
  socialReadOnly = false,
}: {
  companySlug?: string
  canUseGeo?: boolean
  canUseKnowledge?: boolean
  canUseVideo?: boolean
  canUseSocial?: boolean
  socialReadOnly?: boolean
  showTranslation?: boolean
} = {}) {
  const pathname = usePathname()
  const geoActive = isGeoWorkspace(pathname)
  const knowledgeActive = isKnowledgeWorkspace(pathname)
  const videoActive = isVideoWorkspace(pathname)
  const socialActive = isSocialWorkspace(pathname)
  const websiteActive = !geoActive && !knowledgeActive && !videoActive && !socialActive

  return (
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
            <Link
              aria-current={socialActive ? 'page' : undefined}
              className={`workspace-top-navigation__item ${socialActive ? 'is-active' : ''}`}
              href={socialPath(companySlug, socialReadOnly ? 'records' : 'accounts')}
            >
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
  )
}
