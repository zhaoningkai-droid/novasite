import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { getMeUser } from '@/utilities/getMeUser'
import { getAccessibleWorkspaceCompanyBySlug } from '@/platform/workspace'
import { canUserAccessWorkspaceModule } from '@/platform/commercial/modules'

export default async function VideoModuleLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ company: string }>
}) {
  const { company: slug } = await params
  const { user } = await getMeUser({ nullUserRedirect: '/login?redirect=/workspace/companies' })
  const company = await getAccessibleWorkspaceCompanyBySlug(user, slug)
  if (!company) redirect('/workspace/companies')
  const allowed = await canUserAccessWorkspaceModule(user, company.id, 'video')
  if (!allowed) redirect(`/workspace/${encodeURIComponent(slug)}/website/analytics`)
  return <>{children}</>
}
