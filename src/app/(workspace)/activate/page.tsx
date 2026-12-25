import { ActivateForm } from '@/platform/components/Commercial/ActivateForm'
export const metadata = { title:'设置登录密码', robots:{index:false,follow:false} }
export default async function Activate({ searchParams }: { searchParams: Promise<{token?:string}> }) {
  return <ActivateForm token={(await searchParams).token || ''}/>
}
