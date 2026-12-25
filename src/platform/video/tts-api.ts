import path from 'node:path'
import { NextResponse } from 'next/server'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { settingsEditorRoles, workspaceSettingsScope } from '../workspace-settings-api'
import { createVideoTenantStore } from './store'
import { GEMINI_TTS_MODEL, voiceConfigPatch } from './tts-config'
import { readTtsKey, saveTtsKey } from './tts-secrets'

export async function handleVideoTtsConfig(request: Request, companySlug: string) {
  const scope = await workspaceSettingsScope(companySlug, settingsEditorRoles, 'video')
  if (scope.error) return scope.error
  const engineRoot = process.env.VIDEO_ENGINE_ROOT ||
    path.resolve(process.cwd(), '../../../../Video production/novasite-video-engine')
  const store = createVideoTenantStore(
    (scope.payload.db as unknown as PostgresAdapter).pool, scope.company.id, scope.user.id,
  )
  try {
    if (request.method === 'PUT') {
      const body = await request.json() as Record<string, unknown>
      let patch
      try { patch = voiceConfigPatch(body.audioSpec) } catch (error) {
        return NextResponse.json({ message: (error as Error).message }, { status: 400 })
      }
      // Tenant ID always comes from the authenticated company scope, never the body.
      if (body.clearKey === true) await saveTtsKey(engineRoot, scope.company.id, null)
      else if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
        await saveTtsKey(engineRoot, scope.company.id, body.apiKey)
      }
      await store.saveSettings({ defaultAudioSpec: patch })
    } else if (request.method !== 'GET') {
      return NextResponse.json({ message: '不支持的请求方法。' }, { status: 405 })
    }
    const [settings, key] = await Promise.all([
      store.getSettings(), readTtsKey(engineRoot, scope.company.id),
    ])
    return NextResponse.json({
      audioSpec: settings.defaultAudioSpec,
      model: GEMINI_TTS_MODEL,
      connected: Boolean(key),
      maskedKey: key ? `••••••${key.slice(-4)}` : '',
    }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch {
    return NextResponse.json({ message: '配音模型配置处理失败，请重试。' }, { status: 500 })
  }
}
