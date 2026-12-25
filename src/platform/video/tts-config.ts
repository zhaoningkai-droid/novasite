import type { VideoAudioSpec } from './types'

export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts'
export const GEMINI_TTS_VOICES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Aoede'] as const
export const EDGE_TTS_VOICES = [
  'zh-CN-YunjianNeural', 'zh-CN-YunxiNeural', 'zh-CN-YunyangNeural',
  'zh-CN-XiaoxiaoNeural', 'zh-CN-XiaoyiNeural',
]

// Only voice fields belong to model settings; never replace the company's music settings.
export function voiceConfigPatch(raw: unknown): Partial<VideoAudioSpec> {
  if (!raw || typeof raw !== 'object') return {}
  const input = raw as Record<string, unknown>
  const patch: Partial<VideoAudioSpec> = {}
  if (input.ttsProvider !== undefined) {
    if (!['edge_tts', 'gemini_flash_lite_tts'].includes(String(input.ttsProvider))) {
      throw new Error('请选择有效的配音模型。')
    }
    patch.ttsProvider = input.ttsProvider as VideoAudioSpec['ttsProvider']
  }
  if (input.geminiTtsVoice !== undefined) {
    if (!(GEMINI_TTS_VOICES as readonly string[]).includes(String(input.geminiTtsVoice))) {
      throw new Error('请选择有效的 Gemini 音色。')
    }
    patch.geminiTtsVoice = String(input.geminiTtsVoice)
  }
  if (input.ttsVoice !== undefined) {
    if (!EDGE_TTS_VOICES.includes(String(input.ttsVoice))) throw new Error('请选择有效的 Edge 音色。')
    patch.ttsVoice = String(input.ttsVoice)
  }
  if (input.ttsRate !== undefined) {
    if (!/^[+-]\d{1,2}%$/.test(String(input.ttsRate))) throw new Error('配音语速格式不正确。')
    patch.ttsRate = String(input.ttsRate)
  }
  return patch
}
