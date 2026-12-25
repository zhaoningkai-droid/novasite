import { notFound } from 'next/navigation'
import { userHasRole } from '@/access/roles'
import { getMeUser } from '@/utilities/getMeUser'
import { getAccessibleWorkspaceCompanyBySlug } from '@/platform/workspace'
import { SocialWorkspace } from '@/platform/components/SocialWorkspace/SocialWorkspace'

export default async function SocialPage({ params }: {
  params: Promise<{ company: string; section: string }>
}) {
  const { company: slug, section } = await params
  if (!['accounts', 'publish', 'plans', 'records'].includes(section)) notFound()
  const { user } = await getMeUser({ nullUserRedirect: '/login?redirect=/workspace/companies' })
  if (!userHasRole(user, ['super-admin', 'site-admin', 'editor', 'viewer'])) notFound()
  if (section !== 'records' && !userHasRole(user, ['super-admin', 'site-admin', 'editor'])) notFound()
  const company = await getAccessibleWorkspaceCompanyBySlug(user, slug)
  if (!company) notFound()
  return <SocialWorkspace key={String(company.id) + ":" + section} company={slug} section={section}
    canManage={userHasRole(user, ['super-admin', 'site-admin'])}
    canEdit={userHasRole(user, ['super-admin', 'site-admin', 'editor'])} />
}
