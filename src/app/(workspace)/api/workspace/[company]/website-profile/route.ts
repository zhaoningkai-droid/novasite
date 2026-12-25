import { workspaceSettingsScope, revalidateWorkspaceSettings } from '@/platform/workspace-settings-api'
import { optionalText, CommercialError } from '@/platform/commercial/validation'
export async function PATCH(request:Request,{params}:{params:Promise<{company:string}>}) {
  const {company:slug}=await params
  const scope=await workspaceSettingsScope(slug,['super-admin','site-admin','editor','customer'])
  if ('error' in scope) return scope.error
  try {
    const body=await request.json()
    const title=optionalText(body.titleSuffix,160), description=optionalText(body.description,500)
    const tenant=await scope.payload.findByID({collection:'tenants',id:scope.company.id,depth:0,locale:scope.company.defaultLocale,overrideAccess:false,user:scope.user})
    await scope.payload.update({collection:'tenants',id:tenant.id,locale:scope.company.defaultLocale,context:{customerContentWrite:true},overrideAccess:false,user:scope.user,
      data:{seo:{...tenant.seo,titleSuffix:title,defaultDescription:description}}})
    revalidateWorkspaceSettings(slug,'profile')
    return Response.json({message:'SEO 文案已保存'})
  } catch(e) {
    console.error('[website-profile]', e instanceof Error ? e.message : 'unknown')
    return Response.json({message:e instanceof CommercialError?e.message:'保存失败'},{status:422})
  }
}
