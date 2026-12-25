import { zhPage, zhMeta } from '@/platform/antique-tile/Zh'
import { matrixDetail, matrixDetailMetadata } from '@/platform/antique-tile/routes'
type Props = { params: Promise<{ site: string; lang: string; slug: string }> }
export const dynamic = 'force-dynamic'
export const generateMetadata = async (props: Props) => (await zhMeta(await props.params,'materials')) ?? matrixDetailMetadata(props, 'materials')
export default async function Page(props: Props) { return (await zhPage(await props.params,'materials')) ?? matrixDetail(props, 'materials') }
