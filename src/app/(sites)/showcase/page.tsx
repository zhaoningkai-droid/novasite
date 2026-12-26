import { ShowcaseGallery } from './ShowcaseGallery'

export const metadata = { title: '启航建站 · 企业网站模板展示中心' }

export default async function Showcase({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string }>
}) {
  return <ShowcaseGallery mode="client" searchParams={searchParams} />
}
