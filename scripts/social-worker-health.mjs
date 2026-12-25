import {readFile} from 'node:fs/promises'
import path from 'node:path'

// A process ID alone cannot establish that the worker has finished starting.
try {
  const directory = process.argv[2]
  const since = Number(process.argv[3] || 0)
  if (!directory || !path.isAbsolute(directory) || !Number.isFinite(since)) throw new Error()
  const heartbeat = JSON.parse(await readFile(path.join(directory,'heartbeat.json'),'utf8'))
  const now = Date.now()
  if (heartbeat.mode !== 'manual' || !Number.isFinite(heartbeat.at) ||
    heartbeat.at < since || heartbeat.at > now+5000 || now-heartbeat.at > 30000) throw new Error()
} catch {
  process.exitCode = 1
}
