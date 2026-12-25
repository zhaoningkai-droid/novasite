import { randomBytes } from 'node:crypto'
import { commercialAdmin, CommercialError } from './server'
import { validateBinding, verifyDomain } from './domains'

export async function domainAction(b: any) {
  const { pool, payload, user } = await commercialAdmin()
  const tenant = Number(b.tenantId)
  if (!Number.isSafeInteger(tenant) || tenant < 1) throw new CommercialError('公司编号无效')
  const host = validateBinding(String(b.hostname || ''))
  if (b.action === 'domain-add') {
    if (!['primary','alias'].includes(b.kind)) throw new CommercialError('域名类型无效')
    const token = 'novasite-' + randomBytes(24).toString('hex')
    const inserted = await pool.query("INSERT INTO platform_commercial.domains(hostname,tenant_id,kind,state,verification_token) SELECT $1,$2,$3,'pending',$4 WHERE EXISTS(SELECT 1 FROM platform_commercial.clients WHERE tenant_id=$2) ON CONFLICT(hostname) DO UPDATE SET kind=excluded.kind,state='pending',verification_token=excluded.verification_token,last_error=NULL WHERE platform_commercial.domains.tenant_id=$2 AND platform_commercial.domains.state='disabled' RETURNING hostname",[host,tenant,b.kind,token])
    if (!inserted.rowCount) throw new CommercialError('商业客户不存在',404)
    return { hostname:host,state:'pending',txtName:'_novasite-verify.'+host,txtValue:token }
  }
  const found = await pool.query('SELECT * FROM platform_commercial.domains WHERE hostname=$1 AND tenant_id=$2',[host,tenant])
  const binding = found.rows[0]
  if (!binding) throw new CommercialError('域名不存在',404)
  if (b.action === 'domain-verify') {
    try {
      await verifyDomain(host,binding.verification_token)
      await pool.query("UPDATE platform_commercial.domains SET state=CASE WHEN state='active' THEN state ELSE 'verified' END,verified_at=now(),last_error=NULL WHERE hostname=$1 AND tenant_id=$2",[host,tenant])
      return { state:'verified' }
    } catch (e) {
      await pool.query('UPDATE platform_commercial.domains SET last_error=$3 WHERE hostname=$1 AND tenant_id=$2',[host,tenant,e instanceof Error ? e.message : '核验失败'])
      throw e
    }
  }
  if (b.action === 'domain-publish') {
    if (binding.state !== 'verified' || binding.kind !== 'primary') throw new CommercialError('请先核验主域名')
    await verifyDomain(host,binding.verification_token)
    const connection = await pool.connect()
    try {
      await connection.query('BEGIN')
      const client = await connection.query('SELECT pause_reason FROM platform_commercial.clients WHERE tenant_id=$1 FOR UPDATE',[tenant])
      if (client.rows[0]?.pause_reason) throw new CommercialError('请先恢复暂停的网站',409)
      await connection.query("UPDATE platform_commercial.domains SET kind='alias' WHERE tenant_id=$1 AND kind='primary' AND state='active' AND hostname<>$2",[tenant,host])
      const activated = await connection.query("UPDATE platform_commercial.domains SET state='active' WHERE hostname=$1 AND tenant_id=$2 AND state='verified' RETURNING hostname",[host,tenant])
      if (!activated.rowCount) throw new CommercialError('域名状态已变化，请重新核验',409)
      await connection.query("UPDATE public.tenants SET primary_domain=$2,status='published',seo_indexing_enabled=false WHERE id=$1",[tenant,host])
      await connection.query('COMMIT')
      return { state:'active' }
    } catch(e) { await connection.query('ROLLBACK'); throw e } finally { connection.release() }
  }
  if (b.action === 'domain-alias') {
    if (binding.kind !== 'alias' || binding.state !== 'verified') throw new CommercialError('请先核验别名')
    await verifyDomain(host,binding.verification_token)
    const primary = await pool.query("SELECT 1 FROM platform_commercial.domains WHERE tenant_id=$1 AND kind='primary' AND state='active'",[tenant])
    if (!primary.rowCount) throw new CommercialError('请先发布主域名')
    await pool.query("UPDATE platform_commercial.domains SET state='active' WHERE hostname=$1 AND tenant_id=$2",[host,tenant])
    return { state:'active' }
  }
  if (b.action === 'domain-disable') {
    if (binding.kind === 'primary' && binding.state === 'active') throw new CommercialError('请先暂停网站并切换主域后再停用主域',409)
    await pool.query("UPDATE platform_commercial.domains SET state='disabled' WHERE hostname=$1 AND tenant_id=$2",[host,tenant])
    return { state:'disabled' }
  }
  throw new CommercialError('未知操作')
}
