import { redirect } from 'next/navigation'
import { getPayload } from 'payload'
import type { Metadata } from 'next'

import config from '@payload-config'
import { userHasRole } from '@/access/roles'
import { commercialEnabled } from '@/platform/commercial/rules'
import { listAiBuildSessions } from '@/platform/ai-builder/store'
import { getAccessibleWorkspaceCompanies } from '@/platform/workspace'
import { AiBuilderClient } from '@/platform/components/AiBuilder/AiBuilderClient'
import { getMeUser } from '@/utilities/getMeUser'

export const metadata: Metadata = {
  title: 'AI 智能填站工作台 · NovaSite',
}

export default async function AiBuilderPage() {
  const { user } = await getMeUser({
    nullUserRedirect: '/admin/login?redirect=/workspace/ai-builder',
  })
  if (!userHasRole(user, ['super-admin']) || !commercialEnabled()) {
    redirect('/workspace/companies')
  }

  const payload = await getPayload({ config })
  const [sessions, templatesRes, companies] = await Promise.all([
    listAiBuildSessions(30),
    payload.find({
      collection: 'templates',
      depth: 0,
      limit: 50,
      overrideAccess: true,
      sort: 'name',
      where: { status: { equals: 'published' } },
    }),
    getAccessibleWorkspaceCompanies(user),
  ])

  const templates = templatesRes.docs.map((t) => ({
    id: t.id,
    key: t.key,
    name: t.name,
  }))

  const simpleCompanies = companies.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
  }))

  return (
    <AiBuilderClient
      companies={simpleCompanies}
      initialSessions={sessions}
      templates={templates}
    />
  )
}
