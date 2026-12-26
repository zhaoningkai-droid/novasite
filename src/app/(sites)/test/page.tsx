import { ShowcaseGallery } from '../showcase/ShowcaseGallery'

export const metadata = { title: '内部全量模板库 · 启航建站' }

export default async function TestShowcasePage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string }>
}) {
  return <ShowcaseGallery mode="internal" searchParams={searchParams} />
}
