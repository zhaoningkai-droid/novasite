import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { lstat, readdir, unlink } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const exists = async file => lstat(file).then(() => true, error => {
  if (error.code === 'ENOENT') return false
  throw error
})

/** Next copies .env into standalone independently of its file tracing rules. */
export async function prepareStandalone(distDirectory, verify = true) {
  const standalone = path.join(distDirectory, 'standalone')
  if (!await exists(standalone)) {
    if (verify) throw new Error('Standalone output is missing.')
    return
  }
  for (const name of ['.env', '.env.production']) {
    const file = path.join(standalone, name)
    if (await exists(file)) await unlink(file)
  }
  if (!verify) return
  const distName = path.basename(distDirectory)
  async function inspect(directory, root = false) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const name = entry.name
      const file = path.join(directory, name)
      if (root && name === 'node_modules') continue
      if (name.startsWith('.env') || ['.private', '.codex-runtime', '.git', 'backups'].includes(name) ||
          /\.(?:pem|key|dump|backup|p12|pfx)$/i.test(name) || /^\.runtime_ai_keys\.json$/i.test(name) ||
          (name.startsWith('.next') && !(root && name === distName))) {
        throw new Error('Private or stale build data found in standalone output: ' + path.relative(standalone, file))
      }
      if (entry.isDirectory()) await inspect(file)
    }
  }
  await inspect(standalone, true)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = process.cwd()
  const dist = path.resolve(root, process.env.NOVASITE_BUILD_DIR || '.next')
  const relative = path.relative(root, dist)
  if (!relative || relative.startsWith('..' + path.sep) || path.isAbsolute(relative))
    throw new Error('Build directory must be inside the project.')
  const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'build', ...process.argv.slice(2)], {
    stdio: 'inherit', env: process.env,
  })
  const code = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', code => resolve(code ?? 1))
  })
  await prepareStandalone(dist, code === 0)
  process.exitCode = code
}
