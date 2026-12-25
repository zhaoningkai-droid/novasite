import { afterEach, describe, expect, it, vi } from 'vitest'
import { randomBytes } from 'node:crypto'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { saveMetaSecret, readMetaSecret, sealMetaContext, openMetaContext } from '../../src/platform/social/meta-vault'

let directory:string | undefined
afterEach(async () => { vi.unstubAllEnvs(); if (directory) await rm(directory,{recursive:true,force:true}); directory = undefined })
describe('Meta 私有授权存储',() => {
  it('加密存储并限制文件权限，拒绝篡改和路径穿越',async () => {
    directory = await mkdtemp(path.join(tmpdir(),'novasite-vault-test-'))
    vi.stubEnv('SOCIAL_META_VAULT_DIRECTORY',directory)
    vi.stubEnv('SOCIAL_META_VAULT_KEY',randomBytes(32).toString('base64'))
    const id = await saveMetaSecret({tenantId:1,token:'fixture-only'})
    expect((await stat(path.join(directory,id+'.enc'))).mode & 0o077).toBe(0)
    expect(await readMetaSecret(id)).toEqual({tenantId:1,token:'fixture-only'})
    await expect(readMetaSecret('../other')).rejects.toThrow()
    const sealed = sealMetaContext({tenant:1})
    const bytes = Buffer.from(sealed,'base64url'); bytes[bytes.length-1] ^= 1
    expect(() => openMetaContext(bytes.toString('base64url'))).toThrow()
  })
})
