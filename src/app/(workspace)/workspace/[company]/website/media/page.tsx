import { notFound } from 'next/navigation'
import { getAccessibleWorkspaceCompanyBySlug } from '@/platform/workspace'
import { getMeUser } from '@/utilities/getMeUser'
import { userHasRole } from '@/access/roles'
import { WorkspaceImageLibrary } from '@/platform/components/WorkspaceMediaPicker/WorkspaceImageLibrary'

export default async function MediaPage({ params }: { params: Promise<{ company: string }> }) {
  const { company: slug } = await params
  const { user } = await getMeUser({ nullUserRedirect: '/login' })
  if (!await getAccessibleWorkspaceCompanyBySlug(user, slug)) notFound()
  return <WorkspaceImageLibrary companySlug={slug} canUpload={userHasRole(user, ['super-admin','site-admin','editor','customer'])} />
}
