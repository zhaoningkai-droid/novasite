import { zhPage, zhMeta } from '@/platform/antique-tile/Zh'
import { matrixIndex, matrixIndexMetadata } from '@/platform/antique-tile/routes'
type Props = { params: Promise<{ site: string; lang: string }> }
export const dynamic = 'force-dynamic'
export const generateMetadata = async (props: Props) => (await zhMeta(await props.params,'materials')) ?? matrixIndexMetadata(props, 'materials')
export default async function Page(props: Props) { return (await zhPage(await props.params,'materials')) ?? matrixIndex(props, 'materials') }
