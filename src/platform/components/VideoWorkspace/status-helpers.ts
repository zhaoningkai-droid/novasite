import { useEffect, useState } from 'react'
import type { VideoProjectStatus } from '@/platform/video/types'

export function useVideoNotice() {
  const [notice, setNotice] = useState('')
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 3200)
    return () => clearTimeout(timer)
  }, [notice])
  return { notice, showSuccess: setNotice }
}

/**
 * 7步工作流标准元数据（与 novasite-video-engine orchestrator.py 严格一致）
 */
export const VIDEO_WORKFLOW_STEPS = [
  { key: '1_catalog_sync', num: '01', label: '实拍素材索引', hint: '毫秒级增量比对' },
  { key: '2_script_plan', num: '02', label: '脚本与分镜策划', hint: '陈述句标题与匹配' },
  { key: '3_image_supplement', num: '03', label: '缺失场景补图', hint: '三级容错生图' },
  { key: '4_voiceover_captions', num: '04', label: '云剑配音与字幕', hint: '毫秒级词组对齐' },
  { key: '5_visual_prepare', num: '05', label: 'HDR转码与视差', hint: 'avconvert + 3D深度' },
  { key: '6_remotion_render', num: '06', label: '9:16 成片渲染', hint: '多轨混音与包装' },
  { key: '7_output_verify', num: '07', label: '成片质检与封面', hint: '3:4通用封面与文案' },
] as const

export function getStatusMeta(status: VideoProjectStatus): {
  label: string
  tone: 'neutral' | 'running' | 'waiting' | 'success' | 'danger'
} {
  switch (status) {
    case 'draft':
      return { label: '草稿', tone: 'neutral' }
    case 'queued':
      return { label: '排队等待执行', tone: 'running' }
    case 'running':
      return { label: '生产合成中', tone: 'running' }
    case 'waiting_storyboard_review':
      return { label: '待确认脚本分镜', tone: 'waiting' }
    case 'waiting_images':
      return { label: '待上传补充场景图', tone: 'waiting' }
    case 'waiting_final_review':
      return { label: '成片待人工终审', tone: 'waiting' }
    case 'completed':
      return { label: '已生成成片', tone: 'success' }
    case 'approved':
      return { label: '已审核归档', tone: 'success' }
    case 'failed':
      return { label: '执行中断(可续跑)', tone: 'danger' }
    case 'cancelled':
      return { label: '已取消', tone: 'neutral' }
    default:
      return { label: status, tone: 'neutral' }
  }
}

export async function fetchVideoJSON<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', ...init })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) {
    throw new Error(String(data.message || `请求失败 (${res.status})`))
  }
  return data as T
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}
