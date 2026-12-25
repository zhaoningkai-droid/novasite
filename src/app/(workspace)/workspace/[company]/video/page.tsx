import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { userHasRole } from '@/access/roles'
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
  if (!userHasRole(user, ['super-admin', 'site-admin', 'editor'])) notFound()
  const company = await getAccessibleWorkspaceCompanyBySlug(user, slug)
  if (!company) notFound()

  return <VideoProjectListClient key={company.id} company={company} />
}
