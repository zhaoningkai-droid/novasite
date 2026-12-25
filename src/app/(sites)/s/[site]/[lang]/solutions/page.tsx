import { zhPage, zhMeta } from '@/platform/antique-tile/Zh'
import { AllyCustomerUtilityPage } from '@/platform/allynav-template'
import { getSite } from '@/platform/site'
import { isSinoTile } from '@/platform/antique-tile/content'
import { matrixIndex, matrixIndexMetadata } from '@/platform/antique-tile/routes'

type Props = { params: Promise<{ site: string; lang: string }> }
export async function generateMetadata(props: Props) {
  const { site: slug, lang } = await props.params
  if (lang === 'zh') { const localized = await zhMeta(await props.params, 'solutions'); if (localized) return localized }

  const site = lang === 'en' ? await getSite(slug, 'en') : null
  return site && isSinoTile(site, lang) ? matrixIndexMetadata(props, 'solutions') : {}
}
export default async function Page(props: Props) {
  const { site: slug, lang } = await props.params
  if (lang === 'zh') { const localized = await zhPage(await props.params, 'solutions'); if (localized) return localized }

  const site = lang === 'en' ? await getSite(slug, 'en') : null
  return site && isSinoTile(site, lang) ? matrixIndex(props, 'solutions') : <AllyCustomerUtilityPage params={props.params} section="solutions" />
}
