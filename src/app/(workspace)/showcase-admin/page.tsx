import Link from 'next/link'
import { redirect } from 'next/navigation'
import { commercialAdmin, CommercialError } from '@/platform/commercial/server'
import { getMeUser } from '@/utilities/getMeUser'
import { CommercialConsole } from '@/platform/components/Commercial/CommercialConsole'
import '@/platform/components/Commercial/commercial.css'
export const metadata = { title: '超级管理员 · NovaSite' }
export const dynamic = 'force-dynamic'

export default async function Page() {
  const { user } = await getMeUser()
  if (!user) redirect('/login?redirect=%2Fshowcase-admin')
  try {
    const { payload, user: admin } = await commercialAdmin()
    const templates = await payload.find({ collection:'templates', depth:0, limit:100, overrideAccess:false, user:admin, where:{status:{equals:'published'}} })
    return <CommercialConsole templates={templates.docs.map(t => ({id:t.id,key:t.key,name:t.name}))} />
  } catch (error) {
    return <main className="commercial-console">
      <Link href="/workspace/companies">← 公司管理</Link>
      <h1>超级管理员</h1>
      <p role="alert">{error instanceof CommercialError ? error.message : '管理功能暂时无法读取，请稍后刷新。'}</p>
      <Link href="/login?redirect=%2Fshowcase-admin">重新登录</Link>
    </main>
  }
}
