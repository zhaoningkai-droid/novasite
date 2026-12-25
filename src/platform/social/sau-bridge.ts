import { spawn, type ChildProcess } from 'node:child_process'
import path from 'node:path'

type BridgeRequest = {
  tenantId: number; accountId: string; platform: 'douyin' | 'wechat' | 'kuaishou' | 'xiaohongshu'
  action: 'check' | 'login' | 'identity' | 'draft-check' | 'inspect-result' | 'publish'; submittedAt?: string; submittedUntil?:string; file?: string; caption?: string; expectedExternalId?: string; aiGenerated?: boolean; assisted?: boolean; skipOptionalAiDeclaration?: boolean; publicVisibilityRequested?: boolean; confirmedTargetId?:string; workbenchConfirmedTargetId?:string
}
export function domesticWorkbenchSubmitAllowed() {
  return process.env.SOCIAL_DOMESTIC_AUTO_SUBMIT_ENABLED === 'true' &&
    ['manual','scheduled'].includes(process.env.SOCIAL_WORKER_MODE || '') && process.env.SOCIAL_WORKER_ENABLED === 'true'
}
/** Final clicks are available only to an explicitly scoped manual worker. */
export function domesticConfirmedSubmitAllowed(target:string) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  const ids = (value:string|undefined) => (value || '').split(',').map(id => id.trim().toLowerCase()).filter(Boolean)
  return uuid.test(target) && process.env.SOCIAL_WORKER_MODE === 'manual' &&
    ids(process.env.SOCIAL_WORKER_TARGET_IDS).includes(target.toLowerCase()) &&
    ids(process.env.SOCIAL_DOMESTIC_CONFIRMED_SUBMIT_TARGET_IDS).includes(target.toLowerCase())
}
const activeBridges = new Set<ChildProcess>()
let stopping = false
/** Stop local browser automation before the worker exits. An interrupted submit remains unknown. */
export function stopSauBridges() {
  stopping = true
  for (const child of activeBridges) child.kill('SIGTERM')
}
/** No shell interpolation, no credential logging. The deployment must configure a trusted pinned SAU installation. */
export function runSauBridge(input: BridgeRequest, onVerification?:(required:boolean)=>Promise<void>, onStage?:(stage:string)=>Promise<void>, shouldFinishHandoff?:()=>Promise<boolean>): Promise<Record<string,unknown>> {
  if (stopping) return Promise.reject(new Error('执行服务正在停止。'))
  const root = process.env.SOCIAL_SAU_ROOT
  const state = process.env.SOCIAL_SAU_STATE_ROOT
  if (!root || !state || !path.isAbsolute(root) || !path.isAbsolute(state))
    return Promise.reject(new Error('SAU 连接器尚未配置。'))
  if (!Number.isSafeInteger(input.tenantId) || input.tenantId < 1 ||
    !/^[0-9a-f-]{36}$/i.test(input.accountId) || !['douyin','wechat','kuaishou','xiaohongshu'].includes(input.platform))
    return Promise.reject(new Error('连接器参数无效。'))
  if (input.action === 'inspect-result' && (!['wechat','douyin','xiaohongshu','kuaishou'].includes(input.platform) || !input.expectedExternalId || !input.caption || !input.submittedAt || !Number.isFinite(Date.parse(input.submittedAt))))
    return Promise.reject(new Error('核实参数无效。'))
  if (input.action === 'inspect-result' && ['kuaishou','xiaohongshu'].includes(input.platform)) {
    const duration = Date.parse(input.submittedUntil || '') - Date.parse(input.submittedAt || '')
    if (!Number.isFinite(duration) || duration < 0 || duration > 45 * 60 * 1000)
      return Promise.reject(new Error('辅助发布核实时间范围无效。'))
  }
  if (input.action === 'draft-check' && input.platform !== 'wechat')
    return Promise.reject(new Error('此平台不支持草稿检查。'))
  if (input.confirmedTargetId && (input.action !== 'publish' || !['kuaishou','xiaohongshu'].includes(input.platform) ||
      !domesticConfirmedSubmitAllowed(input.confirmedTargetId)))
    return Promise.reject(new Error('此任务未获限定发布授权。'))
  if (input.workbenchConfirmedTargetId && (input.action !== 'publish' || !['kuaishou','xiaohongshu'].includes(input.platform) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.workbenchConfirmedTargetId) ||
      !input.publicVisibilityRequested || !domesticWorkbenchSubmitAllowed()))
    return Promise.reject(new Error('此任务未获工作台发布授权。'))
  if (input.action === 'publish' && ['kuaishou','xiaohongshu'].includes(input.platform) &&
    (!input.assisted || process.env.SOCIAL_DOMESTIC_PUBLISH_ENABLED !== 'true' || process.env.SOCIAL_SAU_ALLOW_PUBLISH !== 'true'))
    return Promise.resolve({state:'failed',definitelyNotSubmitted:true,retryable:false,reason:'此平台辅助发布尚未启用'})
  if (input.action === 'publish' && (process.env.SOCIAL_SAU_ALLOW_PUBLISH !== 'true' ||
      (input.platform === 'douyin' && process.env.SOCIAL_DOUYIN_PUBLISH_ENABLED !== 'true') ||
      (input.platform === 'wechat' && process.env.SOCIAL_CHANNELS_PUBLISH_ENABLED !== 'true')))
    return Promise.resolve({state:'failed',definitelyNotSubmitted:true,retryable:false,reason:'真实发布尚未启用'})
  return new Promise((resolve,reject) => {
    const child = spawn(path.join(root,'.venv','bin','python'),
      [path.join(process.cwd(),'scripts','social-sau-bridge.py')], {
        cwd:root, shell:false, stdio:['pipe','pipe','pipe'],
        env:{...process.env,PYTHONPATH:root,SOCIAL_SAU_STATE_ROOT:state},
      })
    activeBridges.add(child)
    let output = ''
    const timeout = setTimeout(() => { child.kill('SIGTERM'); reject(new Error('连接器超时，发布结果需核实。')) },
      // Allow time for the operator to finish an assisted browser session.
      ['kuaishou','xiaohongshu'].includes(input.platform) && input.action === 'publish' ? 2400000 : input.platform === 'wechat' && input.action === 'publish' ? 900000 : (input.action === 'publish' || input.assisted) ? (input.assisted || process.env.SOCIAL_DOUYIN_ASSISTED === 'true' ? 650000 : 390000) : input.action === 'login' ? 300000 : 180000)
    let handoffPoll:ReturnType<typeof setInterval> | undefined
    let polling = false
    let notified = false
    let pendingNotice = Promise.resolve()
    let remainder = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data',(chunk:string) => {
      output = (output + chunk).slice(-65536)
      remainder += chunk
      const lines = remainder.split('\n')
      remainder = lines.pop() || ''
      for (const line of lines) {
        if (input.action !== 'publish' && !input.assisted) continue
        const stages:Record<string,string> = {
          'NOVASITE_SOCIAL_STAGE=upload':'上传视频',
          'NOVASITE_SOCIAL_STAGE=caption':'填写文案',
          'NOVASITE_SOCIAL_STAGE=check':'复核发布表单',
          'NOVASITE_SOCIAL_STAGE=submit':'等待平台确认',
          'NOVASITE_SOCIAL_STAGE=review-form':'等待本人修正平台标题或文案',
          'NOVASITE_SOCIAL_STAGE=review-identity':'等待核实账号身份',
          'NOVASITE_SOCIAL_STAGE=handoff':'等待本人在平台窗口确认发布',
          'NOVASITE_SOCIAL_STAGE=handoff-ai':'等待本人核对 AI 声明并确认发布',
          'NOVASITE_SOCIAL_STAGE=handoff-cover':'等待本人核对封面并确认发布',
          'NOVASITE_SOCIAL_STAGE=handoff-ai-cover':'等待本人核对封面、AI 声明并确认发布',
          'NOVASITE_SOCIAL_STAGE=handoff-default-cover':'等待本人核对平台默认封面并确认发布',
          'NOVASITE_SOCIAL_STAGE=handoff-ai-default-cover':'等待本人核对平台默认封面、AI 声明并确认发布',
        }
        if (stages[line]) {
          if ((line.startsWith('NOVASITE_SOCIAL_STAGE=handoff') || ['NOVASITE_SOCIAL_STAGE=review-form','NOVASITE_SOCIAL_STAGE=review-identity'].includes(line)) && shouldFinishHandoff && !handoffPoll &&
              ['kuaishou','xiaohongshu'].includes(input.platform)) {
            handoffPoll = setInterval(() => {
              if (polling) return
              polling = true
              void shouldFinishHandoff().then(finish => {
                if (finish && handoffPoll) {
                  clearInterval(handoffPoll)
                  handoffPoll = undefined
                  if (child.exitCode === null && child.signalCode === null) child.kill('SIGUSR1')
                }
              }).catch(() => {}).finally(() => { polling = false })
            },2000)
          }
          pendingNotice = pendingNotice.then(async () => { await onStage?.(stages[line]) })
            .catch(() => console.warn('无法更新平台发布步骤。'))
          continue
        }
        const required = line === 'NOVASITE_SOCIAL_VERIFICATION_REQUIRED' ? true :
          line === 'NOVASITE_SOCIAL_VERIFICATION_CLEARED' ? false : undefined
        if (required === undefined || required === notified) continue
        notified = required
        pendingNotice = pendingNotice.then(async () => { await onVerification?.(required) })
          .catch(() => console.warn('无法更新平台验证提示。'))
        if (required) {
          const label = {wechat:'视频号',douyin:'抖音',kuaishou:'快手',xiaohongshu:'小红书'}[input.platform]
          console.info(label + '要求本人完成安全验证，请在已打开的平台窗口操作。')
        }
      }
    })
    child.stderr.resume()
    child.on('error',() => { clearTimeout(timeout); reject(new Error('连接器无法启动。')) })
    child.on('close',async () => {
      activeBridges.delete(child)
      if (handoffPoll) clearInterval(handoffPoll)
      handoffPoll = undefined
      await pendingNotice
      clearTimeout(timeout)
      const line = output.split('\n').reverse().find(x => x.startsWith('NOVASITE_SOCIAL_RESULT='))
      if (!line) { reject(new Error('连接器没有返回有效结果。')); return }
      try { resolve(JSON.parse(line.slice('NOVASITE_SOCIAL_RESULT='.length))) }
      catch { reject(new Error('连接器结果格式无效。')) }
    })
    child.stdin.on('error',() => {})
    child.stdin.end(JSON.stringify(input))
  })
}
