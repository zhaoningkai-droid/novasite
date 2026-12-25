import { commercialAdmin, commercialResponse, CommercialError } from '@/platform/commercial/server'
import { exportDeployBundleZip } from '@/platform/commercial/deploy-bundle'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    await commercialAdmin()
    const url = new URL(request.url)
    const tenantId = Number(url.searchParams.get('tenantId'))
    if (!Number.isSafeInteger(tenantId) || tenantId < 1) {
      throw new CommercialError('公司参数无效')
    }
    const { filename, buffer } = await exportDeployBundleZip(tenantId)
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (e) {
    return commercialResponse(e)
  }
}
