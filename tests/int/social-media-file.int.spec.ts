import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { socialFileHash, stageSocialVideo } from '../../src/platform/social/media-file'

it('发布副本固定已审核字节，源文件替换后不改变副本',async () => {
  const dir = await mkdtemp(path.join(tmpdir(),'social-source-test-'))
  const source = path.join(dir,'source.mp4')
  let staged:Awaited<ReturnType<typeof stageSocialVideo>> | undefined
  try {
    await writeFile(source,'approved video')
    const hash = await socialFileHash(source)
    staged = await stageSocialVideo(source,14,hash)
    expect((await stat(staged.file)).mode & 0o077).toBe(0)
    await writeFile(source,'changed video!')
    expect(await readFile(staged.file,'utf8')).toBe('approved video')
    await expect(stageSocialVideo(source,14,hash)).rejects.toThrow('视频内容已变更')
  } finally {
    await staged?.cleanup()
    await rm(dir,{recursive:true,force:true})
  }
})
