import { cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { publicCatalog } from '@/platform/commercial/catalog-public'
import { originalDemoPath, originalCompanyPreview } from '@/platform/commercial/original-preview'
import { PreviewFrame } from '@/platform/components/Commercial/PreviewFrame'
import { getMeUser } from '@/utilities/getMeUser'
import { getAccessibleWorkspaceCompanies } from '@/platform/workspace'

export default async function Preview({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const catalog = await publicCatalog()
  const item = catalog?.items.find(i => i.code === code)
  if (!item) notFound()
  let src = originalDemoPath(item.template_key, item.locale)
  if (!src) {
    const { user } = await getMeUser()
    if (!user) redirect('/login?redirect=' + encodeURIComponent('/showcase/' + code))
    const companies = await getAccessibleWorkspaceCompanies(user)
    const selected = Number((await cookies()).get('payload-tenant')?.value)
    const company = companies.find(c => c.id === selected) ||
      companies.find(c => c.selectedTemplateID === item.template_id) || companies[0]
    if (!company) redirect('/workspace/companies')
    src = originalCompanyPreview(company.slug, item.template_key, company.defaultLocale || 'zh')
  }
  return <PreviewFrame title={item.display_name} src={src} code={item.code} contactText={catalog?.settings?.contact_text || ''} />
}
