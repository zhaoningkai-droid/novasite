import { notFound } from 'next/navigation'
import { getMeUser } from '@/utilities/getMeUser'
import { getAccessibleWorkspaceCompanyBySlug } from '@/platform/workspace'
import { getPayload } from 'payload'
import config from '@payload-config'
import { ProfileForm } from '@/platform/components/Commercial/ProfileForm'
export default async function Page({params}:{params:Promise<{company:string}>}) {
  const {company:slug}=await params
  const {user}=await getMeUser({nullUserRedirect:'/login'})
  const company=await getAccessibleWorkspaceCompanyBySlug(user,slug)
  if (!company) notFound()
  const payload=await getPayload({config})
  const tenant=await payload.findByID({collection:'tenants',id:company.id,depth:0,overrideAccess:false,user})
  return <ProfileForm slug={slug} title={tenant.seo?.titleSuffix || ''} description={tenant.seo?.defaultDescription || ''}/>
}
