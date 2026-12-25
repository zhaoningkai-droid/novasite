import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { redirect } from 'next/navigation'
import { canUserAccessWorkspaceModule } from '@/platform/commercial/modules'
import { getMeUser } from '@/utilities/getMeUser'
import { getAccessibleWorkspaceCompanyBySlug } from '@/platform/workspace'
import { VideoProjectListClient } from '@/platform/components/VideoWorkspace/VideoProjectListClient'

export const metadata: Metadata = { title: 'AI 云剪' }

export default async function VideoWorkspacePage({
  params,
}: {
  params: Promise<{ company: string }>
}) {
  const { company: slug } = await params
  const { user } = await getMeUser({ nullUserRedirect: '/login?redirect=/workspace/companies' })
  const company = await getAccessibleWorkspaceCompanyBySlug(user, slug)
  if (!company) notFound()
  if (!(await canUserAccessWorkspaceModule(user, company.id, 'video'))) {
    redirect(`/workspace/${encodeURIComponent(slug)}/website/analytics`)
  }

  return <VideoProjectListClient key={company.id} company={company} />
}
