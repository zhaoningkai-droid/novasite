import {editedSEO,readEdits} from '@/platform/antique-tile/edits'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getBaseURL, getSite } from '@/platform/site'
import { getMatrixPage, isSinoTile, type Dimension } from './content'
import { MatrixDetail, MatrixIndex } from './Pages'

type Context = { params: Promise<{ site: string; lang: string; slug: string }> }
type IndexContext = { params: Promise<{ site: string; lang: string }> }

export async function matrixDetailMetadata({ params }: Context, dimension: Dimension): Promise<Metadata> {
  const { site: slug, lang, slug: pageSlug } = await params
  const site = lang === 'en' ? await getSite(slug, 'en') : null
  const page = getMatrixPage(dimension, pageSlug)
  if (!site || !isSinoTile(site, lang) || !page) return {}
  const canonical = `${getBaseURL(site, slug)}/en/${dimension}/${pageSlug}`
  const seo = editedSEO(page,await readEdits(site.id))
  return { title: { absolute: seo.title }, description: seo.description, alternates: { canonical }, openGraph: { title: seo.title, description: seo.description, url: canonical } }
}

export async function matrixDetail({ params }: Context, dimension: Dimension) {
  const { site: slug, lang, slug: pageSlug } = await params
  if (lang !== 'en') notFound()
  const site = await getSite(slug, 'en')
  const page = getMatrixPage(dimension, pageSlug)
  if (!site || !isSinoTile(site, lang) || !page) notFound()
  return <MatrixDetail page={page} site={site} />
}

export async function matrixIndexMetadata({ params }: IndexContext, dimension: Dimension): Promise<Metadata> {
  const { site: slug, lang } = await params
  const site = lang === 'en' ? await getSite(slug, 'en') : null
  if (!site || !isSinoTile(site, lang)) return {}
  const title: Record<Dimension, string> = { products: 'Products', materials: 'Materials & Finishes', solutions: 'Applications & Solutions', specs: 'Standard Specifications & SKUs' }
  const descriptions = {
    products: 'Source traditional Chinese roof tiles, grey bricks, carved reliefs and modular screen walls. Review profiles, finishes and inspection points before ordering.',
    materials: 'Compare reduction-fired clay, mineral glazes, carved stone, coated aluminum and copper by appearance, weather exposure and sample approval requirements.',
    solutions: 'Plan tile layouts and matching masonry for temples, courtyard houses, entrance arches and garden walls, including restoration and cold-climate projects.',
    specs: 'Check tile coverage, brick dimensions, coping widths and modular wall sizes in metric and imperial units before preparing a project bill of quantities.',
  }
  const canonical = `${getBaseURL(site, slug)}/en/${dimension}`
  return { title: title[dimension], description: descriptions[dimension], alternates: { canonical }, openGraph: { title: title[dimension], description: descriptions[dimension], url: canonical } }
}

export async function matrixIndex({ params }: IndexContext, dimension: Dimension) {
  const { site: slug, lang } = await params
  if (lang !== 'en') notFound()
  const site = await getSite(slug, 'en')
  if (!site || !isSinoTile(site, lang)) notFound()
  return <MatrixIndex dimension={dimension} site={site} />
}
