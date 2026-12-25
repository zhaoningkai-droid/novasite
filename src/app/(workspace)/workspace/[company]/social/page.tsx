import { redirect } from 'next/navigation'

export default async function SocialRootPage({
  params,
}: {
  params: Promise<{ company: string }>
}) {
  const { company } = await params
  redirect(`/workspace/${encodeURIComponent(company)}/social/accounts`)
}
