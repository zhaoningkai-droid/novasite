import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile, unlink, lstat } from 'node:fs/promises'
import path from 'node:path'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function configuration() {
  const root = process.env.SOCIAL_META_VAULT_DIRECTORY
  const key = Buffer.from(process.env.SOCIAL_META_VAULT_KEY || '', 'base64')
  if (!root || !path.isAbsolute(root) || key.length !== 32) throw new Error('Meta 私有授权存储尚未配置。')
  const publicRoot = path.resolve(process.cwd(),'public')
  const resolved = path.resolve(root)
  if (resolved === publicRoot || resolved.startsWith(publicRoot + path.sep) || publicRoot.startsWith(resolved + path.sep))
    throw new Error('授权存储必须位于公开目录之外。')
  return { root:resolved, key }
}
/** Report configuration gaps without returning credential values or storage paths. */
export function metaSetupIssues() {
  const issues:string[] = []
  if (!/^\d+$/.test(process.env.SOCIAL_META_APP_ID || '')) issues.push('配置 Meta 应用编号')
  if (!process.env.SOCIAL_META_APP_SECRET?.trim()) issues.push('配置 Meta 应用密钥')
  if (!/^v\d+\.\d+$/.test(process.env.SOCIAL_META_API_VERSION || '')) issues.push('配置 Meta API 版本')
  try {
    const url = new URL(process.env.SOCIAL_META_REDIRECT_URI || '')
    if (url.pathname !== '/api/social/meta/callback' || url.search || url.hash || url.username || url.password ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname))))
      throw new Error()
  } catch { issues.push('配置有效的 Meta 授权回调地址') }
  try { configuration() } catch { issues.push('配置公开目录外的私有授权存储及加密密钥') }
  return issues
}
export function metaConfigured() { return metaSetupIssues().length === 0 }
export function sealMetaContext(value: unknown) {
  const { key } = configuration()
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm',key,iv)
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()])
  return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64url')
}
export function openMetaContext<T>(value: string): T {
  const { key } = configuration()
  const bytes = Buffer.from(value,'base64url')
  if (bytes.length < 29) throw new Error('授权上下文无效。')
  const decipher = createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12))
  decipher.setAuthTag(bytes.subarray(12,28))
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8')) as T
}
async function vaultPath(id:string) {
  if (!uuid.test(id)) throw new Error('授权编号无效。')
  const { root } = configuration()
  await mkdir(root,{recursive:true,mode:0o700})
  const info = await lstat(root)
  if (!info.isDirectory() || info.isSymbolicLink() || (info.mode & 0o077) !== 0)
    throw new Error('授权目录权限必须仅限当前用户。')
  return path.join(root,id + '.enc')
}
export async function saveMetaSecret(value:unknown) {
  const id = randomUUID()
  await writeFile(await vaultPath(id),sealMetaContext(value),{mode:0o600,flag:'wx'})
  return id
}
export async function readMetaSecret<T>(id:string): Promise<T> {
  return openMetaContext<T>(await readFile(await vaultPath(id),'utf8'))
}
export async function removeMetaSecret(id:string) {
  await unlink(await vaultPath(id))
}
