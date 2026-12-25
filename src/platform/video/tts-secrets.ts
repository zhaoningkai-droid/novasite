import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

export function ttsSecretPath(engineRoot: string, tenantId: number): string {
  if (!Number.isSafeInteger(tenantId) || tenantId <= 0) throw new Error('无效的公司标识。')
  return path.join(engineRoot, '.private', 'tts', `tenant_${tenantId}.json`)
}

export async function readTtsKey(engineRoot: string, tenantId: number): Promise<string> {
  try {
    const doc = JSON.parse(await readFile(ttsSecretPath(engineRoot, tenantId), 'utf8'))
    return typeof doc.apiKey === 'string' ? doc.apiKey.trim() : ''
  } catch { return '' }
}

export async function saveTtsKey(engineRoot: string, tenantId: number, key: string | null) {
  const target = ttsSecretPath(engineRoot, tenantId)
  if (key === null) {
    await unlink(target).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error
    })
    return
  }
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 })
  const temporary = `${target}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, JSON.stringify({ apiKey: key.trim() }), { mode: 0o600 })
    await rename(temporary, target)
  } finally { await unlink(temporary).catch(() => {}) }
}
