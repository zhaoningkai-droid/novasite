import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

function config() {
  const root = process.env.SOCIAL_YOUTUBE_VAULT_DIRECTORY
  const key = Buffer.from(process.env.SOCIAL_YOUTUBE_VAULT_KEY || '','base64')
  if (!root || !path.isAbsolute(root) || key.length !== 32) throw new Error('YouTube 私有存储未配置。')
  const resolved = path.resolve(root), publicRoot = path.resolve(process.cwd(),'public')
  if (resolved === publicRoot || resolved.startsWith(publicRoot+path.sep) || publicRoot.startsWith(resolved+path.sep))
    throw new Error('授权存储必须位于公开目录外。')
  return {root:resolved,key}
}
export function youtubeSetupIssues() {
  const issues:string[] = []
  if (!process.env.SOCIAL_YOUTUBE_CLIENT_ID || !process.env.SOCIAL_YOUTUBE_CLIENT_SECRET) issues.push('配置 Google OAuth 客户端')
  try {
    const u = new URL(process.env.SOCIAL_YOUTUBE_REDIRECT_URI || '')
    if (u.pathname !== '/api/social/youtube/callback' || u.search || u.hash || u.username || u.password ||
      (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost','127.0.0.1'].includes(u.hostname)))) throw new Error()
  } catch { issues.push('配置 YouTube 授权回调地址') }
  try { config() } catch { issues.push('配置 YouTube 私有授权存储和加密密钥') }
  return issues
}
export function sealYoutubeContext(value:unknown) {
  const {key} = config(), iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm',key,iv)
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()])
  return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64url')
}
export function openYoutubeContext<T>(value:string):T {
  const {key} = config(), data = Buffer.from(value,'base64url')
  if (data.length < 29) throw new Error('授权上下文无效。')
  const decipher = createDecipheriv('aes-256-gcm',key,data.subarray(0,12))
  decipher.setAuthTag(data.subarray(12,28))
  return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString('utf8')) as T
}
async function file(id:string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error('授权编号无效。')
  const {root} = config()
  await mkdir(root,{recursive:true,mode:0o700})
  const info = await lstat(root)
  if (!info.isDirectory() || info.isSymbolicLink() || (info.mode & 0o077) !== 0) throw new Error('授权目录权限无效。')
  return path.join(root,id+'.enc')
}
export async function saveYoutubeSecret(value:unknown) {
  const id = randomUUID()
  await writeFile(await file(id),sealYoutubeContext(value),{mode:0o600,flag:'wx'})
  return id
}
export async function readYoutubeSecret<T>(id:string) { return openYoutubeContext<T>(await readFile(await file(id),'utf8')) }
export async function removeYoutubeSecret(id:string) { await unlink(await file(id)) }
