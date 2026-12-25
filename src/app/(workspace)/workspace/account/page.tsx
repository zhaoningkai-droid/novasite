import { getMeUser } from '@/utilities/getMeUser'
import { PasswordForm } from '@/platform/components/Commercial/PasswordForm'
export default async function Page() { await getMeUser({nullUserRedirect:'/login'}); return <PasswordForm/> }
