import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { chmod, copyFile, mkdtemp, realpath, rm, stat } from 'node:fs/promises'
import { constants } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { validMediaFilename, mediaAccessControlEnabled } from '../storage/access-mode'
import { localMediaDirectory } from '../storage/local-directory'

/** The first local executor supports controlled local storage only. */
export async function resolveSocialVideo(filename:string) {
  if (!mediaAccessControlEnabled() || process.env.S3_ENABLED === 'true' || !validMediaFilename(filename))
    throw new Error('当前存储暂不支持本地社媒执行。')
  const root = await realpath(localMediaDirectory())
  const file = await realpath(path.join(root,filename))
  if (!file.startsWith(root + path.sep)) throw new Error('视频路径无效。')
  const info = await stat(file)
  if (!info.isFile()) throw new Error('视频文件不存在。')
  return {file,bytes:info.size}
}
export async function socialFileHash(file:string) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

/** Freeze the approved bytes for a local upload even if the source is replaced. */
export async function stageSocialVideo(source:string,bytes:number,sha256:string) {
  const directory = await mkdtemp(path.join(tmpdir(),'novasite-social-video-'))
  const cleanup = () => rm(directory,{recursive:true,force:true})
  try {
    await chmod(directory,0o700)
    const extension = path.extname(source).toLowerCase()
    const file = path.join(directory,'video' + (/^\.[a-z0-9]{1,8}$/.test(extension) ? extension : '.mp4'))
    await copyFile(source,file,constants.COPYFILE_EXCL)
    await chmod(file,0o600)
    if ((await stat(file)).size !== bytes || await socialFileHash(file) !== sha256)
      throw new Error('视频内容已变更，请重新创建计划')
    return {file,cleanup}
  } catch (error) { await cleanup(); throw error }
}
