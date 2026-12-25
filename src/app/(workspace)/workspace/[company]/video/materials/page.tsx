import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { userHasRole } from '@/access/roles'
import { getMeUser } from '@/utilities/getMeUser'
import { getAccessibleWorkspaceCompanyBySlug } from '@/platform/workspace'
import { VideoMaterialsClient } from '@/platform/components/VideoWorkspace/VideoMaterialsClient'

export const metadata: Metadata = { title: '素材与引擎配置 · AI 云剪' }

export default async function VideoMaterialsPage({
  params,
}: {
  params: Promise<{ company: string }>
}) {
  const { company: slug } = await params
  const { user } = await getMeUser({ nullUserRedirect: '/login?redirect=/workspace/companies' })
  if (!userHasRole(user, ['super-admin', 'site-admin', 'editor', 'customer'])) notFound()
  const company = await getAccessibleWorkspaceCompanyBySlug(user, slug)
  if (!company) notFound()

  return <VideoMaterialsClient key={company.id} company={company} />
}
