import { cookies } from 'next/headers'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { getPayload } from 'payload'
import config from '@payload-config'
import { createVideoTenantStore } from '@/platform/video/store'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { userHasRole } from '@/access/roles'
import { getMeUser } from '@/utilities/getMeUser'
import { getAccessibleWorkspaceCompanyBySlug } from '@/platform/workspace'
import { VideoProjectDetailClient } from '@/platform/components/VideoWorkspace/VideoProjectDetailClient'

export const metadata: Metadata = { title: '视频任务详情 · AI 云剪' }

export default async function VideoProjectDetailPage({
  params,
}: {
  params: Promise<{ company: string; id: string }>
}) {
  const { company: slug, id } = await params
  const { user } = await getMeUser({ nullUserRedirect: '/login?redirect=/workspace/companies' })
  if (!user || !userHasRole(user, ['super-admin', 'site-admin', 'editor', 'customer'])) notFound()
  const company = await getAccessibleWorkspaceCompanyBySlug(user, slug)
  if (!company || !/^[0-9a-f-]{36}$/i.test(id)) notFound()

  // Use the same tenant and role checks as the API before sending any project data.
  const selected = (await cookies()).get('payload-tenant')?.value
  const initialProject = selected === String(company.id)
    ? await getPayload({ config }).then((payload) =>
        createVideoTenantStore((payload.db as unknown as PostgresAdapter).pool, company.id, user.id)
          .getProject(id),
      ).catch(() => null)
    : null

  return <VideoProjectDetailClient key={`${company.id}-${id}`} company={company} projectId={id} initialProject={initialProject} />
}
