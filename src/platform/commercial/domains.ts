import { lookup, resolveTxt } from 'node:dns/promises'
import { connect } from 'node:tls'
import { normalizeDomain } from './rules'
import { CommercialError } from './validation'
import { platformDomainSettings, configuredCustomerDomains } from '../platform-hosts'
export function validateBinding(input: string) {
  const host = normalizeDomain(input)
  const root = process.env.PLATFORM_ROOT_DOMAIN?.toLowerCase()
  if ((root && (host===root || host.endsWith('.'+root))) ||
    Object.values(configuredCustomerDomains()).some(b => b.primary===host || b.aliases.includes(host)))
    throw new CommercialError('域名属于平台或已由旧配置绑定',409)
  return host
}
function publicIP(ip: string) {
  // Require explicitly configured IPv4 ingress addresses for verification.
  const n = ip.split('.').map(Number)
  return n.length===4 && n.every(v=>Number.isInteger(v)&&v>=0&&v<=255) &&
    n[0]!==0 && n[0]!==10 && n[0]!==127 && n[0]!==169 && !(n[0]===172&&n[1]>=16&&n[1]<=31) &&
    !(n[0]===192&&n[1]===168) && !(n[0]===100&&n[1]>=64&&n[1]<=127) && n[0]<224
}
/** Ownership and ingress are checked separately so the first TLS handshake can succeed. */
export async function verifyDomainOwnership(host: string, token: string) {
  const txt = await resolveTxt('_novasite-verify.' + host).catch(() => [])
  if (!token || !txt.some(parts => parts.join('') === token)) throw new CommercialError('请先添加域名所有权 TXT 记录')
  if (process.env.PLATFORM_DOMAINS_ENABLED !== 'true') throw new CommercialError('平台域名路由尚未启用',503)
  const expected = (process.env.COMMERCIAL_INGRESS_IPV4 || '').split(',').map(s=>s.trim()).filter(publicIP)
  if (!expected.length) throw new CommercialError('请配置 COMMERCIAL_INGRESS_IPV4 后核验',503)
  const addresses = await lookup(host,{all:true,family:4}).catch(()=>[])
  if (!addresses.length || addresses.some(a=>!expected.includes(a.address))) throw new CommercialError('DNS 尚未指向允许的入口地址')
  return addresses
}
export async function verifyDomain(host: string, token: string) {
  const addresses = await verifyDomainOwnership(host,token)
  await new Promise<void>((resolve,reject)=>{
    const socket = connect({host:addresses[0].address,port:443,servername:host,rejectUnauthorized:true},()=>{
      socket.end(); resolve()
    })
    socket.setTimeout(8000,()=>socket.destroy(new Error('TLS timeout')))
    socket.on('error',()=>reject(new CommercialError('HTTPS 证书或连接未就绪')))
  })
  return true
}
