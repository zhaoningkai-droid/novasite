import http from 'node:http'

export interface EngineRpcResult {
  exitCode: number
  stdout: string
  stderr: string
}

export function getVideoEngineRpcSocket(): string {
  return (process.env.VIDEO_ENGINE_RPC_SOCKET || '').trim()
}

export function callVideoEngineRpc(
  op: string,
  payload: Record<string, unknown>,
  timeoutMs: number,
  secret: string,
): Promise<EngineRpcResult> {
  const socketPath = getVideoEngineRpcSocket()
  if (!socketPath) {
    return Promise.reject(new Error('VIDEO_ENGINE_RPC_SOCKET 未配置。'))
  }

  const body = JSON.stringify({ op, payload, timeoutMs })
  return new Promise<EngineRpcResult>((resolve, reject) => {
    let settled = false
    const done = (fn: () => void) => {
      if (settled) return
      settled = true
      fn()
    }

    const req = http.request(
      {
        socketPath,
        path: '/internal/exec',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': Buffer.byteLength(body, 'utf8'),
          'x-video-worker-secret': secret,
        },
        timeout: Math.max(5_000, timeoutMs + 5_000),
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          try {
            const parsed = JSON.parse(text) as Partial<EngineRpcResult> & { error?: string }
            if ((res.statusCode || 500) >= 400) {
              done(() => reject(new Error(parsed.error || `引擎 RPC 返回异常 (${res.statusCode})`)))
              return
            }
            done(() =>
              resolve({
                exitCode: Number(parsed.exitCode ?? 1),
                stdout: String(parsed.stdout ?? ''),
                stderr: String(parsed.stderr ?? ''),
              }),
            )
          } catch {
            done(() => reject(new Error('引擎 RPC 响应解析失败。')))
          }
        })
      },
    )

    req.on('timeout', () => {
      req.destroy(new Error('引擎 RPC 请求超时。'))
    })
    req.on('error', (err) => {
      done(() => reject(err))
    })
    req.end(body)
  })
}
