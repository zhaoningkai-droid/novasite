'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { socialTitle } from '../../social/caption'
import { uploadVideoChunks, VIDEO_CHUNK_BYTES } from '../../storage/video-chunks'
import './social-workspace.scss'

const platforms = [
  ['douyin','抖音'],['kuaishou','快手'],['xiaohongshu','小红书'],['wechat','视频号'],
  ['facebook','Facebook'],['instagram','Instagram'],['tiktok','TikTok'],['youtube','YouTube'],
]
const titles: Record<string,string> = { accounts:'账号管理',publish:'视频发布',plans:'发布计划',records:'发布记录' }
type Row = { id:string; [key:string]:unknown }
const stateLabel: Record<string,string> = {
  connected:'已连接', expired:'登录失效', draft:'未开启', enabled:'已开启', closed:'已关闭',
  completed:'已完成', cancelled:'已取消', waiting:'等待发布', running:'发布中',
  unknown:'发布中 · 待核实', published:'发布成功', failed:'发布失败',
}
const managementLinks:Record<string,string> = {
  douyin:'https://creator.douyin.com/creator-micro/content/manage',
  wechat:'https://channels.weixin.qq.com/platform',
  facebook:'https://business.facebook.com/latest/content',
  instagram:'https://www.instagram.com/',
  youtube:'https://studio.youtube.com/',
  kuaishou:'https://cp.kuaishou.com/article/manage/video?status=2&from=publish',
  xiaohongshu:'https://creator.xiaohongshu.com/new/note-manager',
}
const platformName = (platform:unknown) => platforms.find(p => p[0] === platform)?.[1] || String(platform || '')

function TikTokAvailability() {
  return <p className="social-muted">TikTok 官方直发不支持仅供内部团队使用的发布工具。请在
    <a href="https://www.tiktok.com/" target="_blank" rel="noopener noreferrer"> TikTok </a>
    手动上传并核对发布结果。NovaSite 不会代发或记录该次结果。
    {' '}<a href="https://developers.tiktok.com/docs/en/content-sharing-guidelines" target="_blank" rel="noopener noreferrer">查看官方规则</a>
  </p>
}

function RecordHistory({base,target}:{base:string;target:string}) {
  const [events,setEvents] = useState<Row[]>([])
  const [message,setMessage] = useState('')
  const [expanded,setExpanded] = useState(false)
  useEffect(() => {
    if (!expanded) return
    const controller = new AbortController()
    setEvents([])
    setMessage('正在读取处理历史…')
    void fetch(base+'?section=history&target='+encodeURIComponent(target),{
      cache:'no-store',signal:controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error()
      const {items} = await response.json()
      if (controller.signal.aborted) return
      setEvents(items)
      setMessage(items.length ? '最近 100 条 · 北京时间 · 最新在前' : '暂无处理历史')
    }).catch(() => {
      if (!controller.signal.aborted) setMessage('读取失败，请收起后重新展开。')
    })
    return () => controller.abort()
  },[base,target,expanded])
  return <details onToggle={e => setExpanded(e.currentTarget.open)}>
    <summary>处理历史</summary>
    <small>{message}</small>
    {events.length > 0 && <ol>{events.map(event => <li key={event.id}>
      <time dateTime={String(event.created_at)}>{new Date(String(event.created_at)).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}</time>
      {' · '}{String(event.label)}
    </li>)}</ol>}
  </details>
}

function recordStatus(row:Row) {
  if (row.state === 'running' && row.error === '等待核实账号身份') return '等待核实账号身份'
  if (row.state === 'running' && row.error === '等待本人修正平台标题或文案') return '等待修正标题或文案'
  if (row.state === 'running' && row.error === '等待本人在平台窗口确认发布') return '等待本人确认发布'
  if (row.state === 'running' && row.error === '等待本人核对 AI 声明并确认发布') return '等待核对 AI 声明'
  if (row.state === 'running' && String(row.error || '').startsWith('等待本人核对') && String(row.error).includes('确认发布')) return String(row.error)
  if (row.state === 'running' && String(row.error || '').includes('等待本人')) return '等待本人验证'
  if (row.state === 'running' && row.error) return '发布中 · ' + String(row.error)
  if (row.state === 'published' && row.manually_confirmed) return '发布成功 · 人工确认'
  if (row.state === 'waiting' && row.paused) return '计划已关闭'
  if (row.state === 'waiting' && (row.awaiting_domestic_confirmation || row.awaiting_manual_confirmation)) return '等待人工确认'
  if (row.state === 'waiting' && row.overdue) return Number(row.attempts) > 0 ? '已错过重试时间' : '已超时 · 未执行'
  if (row.missed) return '已错过，等待补发'
  return stateLabel[String(row.state)] || String(row.state)
}

export function SocialWorkspace({ company, section, canManage, canEdit }: {
  company:string; section:string; canManage:boolean; canEdit:boolean
}) {
  const base = '/api/workspace/' + encodeURIComponent(company) + '/social'
  const [accounts,setAccounts] = useState<Row[]>([])
  const [focusedPlan,setFocusedPlan] = useState('')
  const [metaReady,setMetaReady] = useState(false)
  const [youtubeReady,setYoutubeReady] = useState(false)
  const [youtubeManualReady,setYoutubeManualReady] = useState(false)
  const [youtubeAudience,setYoutubeAudience] = useState('')
  const [youtubeIssues,setYoutubeIssues] = useState<string[]>([])
  const [youtubeChoices,setYoutubeChoices] = useState<{channelId:string;nickname:string}[]>([])
  const [instagramMediaReady,setInstagramMediaReady] = useState(false)
  const [metaIssues,setMetaIssues] = useState<string[]>([])
  const [sauIssues,setSauIssues] = useState<string[]>([])
  const [integrityReady,setIntegrityReady] = useState(false)
  const [worker,setWorker] = useState('offline')
  const [douyinReady,setDouyinReady] = useState(false)
  const [metaManualReady,setMetaManualReady] = useState(false)
  const [channelsManualReady,setChannelsManualReady] = useState(false)
  const [domesticManualReady,setDomesticManualReady] = useState(false)
  const [domesticAutoReady,setDomesticAutoReady] = useState(false)
  const [domesticGuidance,setDomesticGuidance] = useState<string[]>([])
  const [aiGenerated,setAiGenerated] = useState(false)
  const [metaChoices,setMetaChoices] = useState<{externalId:string;nickname:string;platform:string}[]>([])
  const [items,setItems] = useState<Row[]>([])
  const planPages = useRef<(string|undefined)[]>([undefined])
  const [planPage,setPlanPage] = useState(1)
  const [nextPlanCursor,setNextPlanCursor] = useState<string|null>(null)
  const recordPages = useRef<(string|undefined)[]>([undefined])
  const [recordPage,setRecordPage] = useState(1)
  const [nextRecordCursor,setNextRecordCursor] = useState<string|null>(null)
  const [assets,setAssets] = useState<Row[]>([])
  const [clips,setClips] = useState<Row[]>([])
  const [notice,setNotice] = useState('')
  const [candidateWork,setCandidateWork] = useState<{id:string;url:string} | null>(null)
  const [savedPlan,setSavedPlan] = useState('')
  const [recoveredPlan,setRecoveredPlan] = useState<{id:string;name:string} | null>(null)
  const [checkingSubmission,setCheckingSubmission] = useState(section === 'publish')
  const [available,setAvailable] = useState(false)
  const [initialLoading,setInitialLoading] = useState(true)
  const [busy,setBusy] = useState(false)
  const [uploadProgress,setUploadProgress] = useState<number | null>(null)
  const [libraryOpen,setLibraryOpen] = useState(false)
  const [libraryItems,setLibraryItems] = useState<Row[]>([])
  const [librarySearch,setLibrarySearch] = useState('')
  const [libraryQuery,setLibraryQuery] = useState('')
  const [libraryPage,setLibraryPage] = useState(1)
  const [libraryNext,setLibraryNext] = useState(false)
  const [connecting,setConnecting] = useState('')
  const [name,setName] = useState('')
  const [caption,setCaption] = useState('')
  const [domesticChecks,setDomesticChecks] = useState<{id:string;issue:string | null}[]>([])
  const [checkSignature,setCheckSignature] = useState('')
  const [selected,setSelected] = useState<string[]>([])
  const [asset,setAsset] = useState('')
  const [selectedClip,setSelectedClip] = useState('')
  const [timing,setTiming] = useState('now')
  const [time,setTime] = useState('')
  const [enabled,setEnabled] = useState(true)
  const [filterPlan,setFilterPlan] = useState('')
  const [filterPlatform,setFilterPlatform] = useState('')
  const [filterState,setFilterState] = useState('')
  const [filterFrom,setFilterFrom] = useState('')
  const [filterUntil,setFilterUntil] = useState('')
  const [planOptions,setPlanOptions] = useState<Row[]>([])
  const [nextRecordPlanCursor,setNextRecordPlanCursor] = useState<string|null>(null)
  const [manualTarget,setManualTarget] = useState('')
  const [manualOutcome,setManualOutcome] = useState('')
  const [manualURL,setManualURL] = useState('')
  const [manualConfirmed,setManualConfirmed] = useState(false)
  const [review,setReview] = useState<{target:string;caption?:string;submittedAt?:string;url?:string;error?:boolean} | null>(null)
  const manualPlatform = String(items.find(item => item.id === manualTarget)?.platform || '')
  const publishReadyFor = (platform:string) => ({
    douyin:douyinReady,wechat:channelsManualReady,kuaishou:domesticManualReady,
    xiaohongshu:domesticManualReady,facebook:metaManualReady,instagram:metaManualReady && instagramMediaReady,
    youtube:youtubeManualReady,
  } as Record<string,boolean>)[platform] === true
  useEffect(() => {
    if (!manualTarget || !['kuaishou','xiaohongshu'].includes(manualPlatform)) return
    const controller = new AbortController()
    void fetch(base+'?section=review&target='+encodeURIComponent(manualTarget),{cache:'no-store',signal:controller.signal})
      .then(async response => {
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (typeof data.caption !== 'string' || !data.caption.trim()) throw new Error()
        if (!controller.signal.aborted) setReview({target:manualTarget,caption:data.caption,submittedAt:data.submittedAt,url:data.url})
      }).catch(() => {
        if (!controller.signal.aborted) setReview({target:manualTarget,error:true})
      })
    return () => controller.abort()
  },[base,manualTarget,manualPlatform])
  const requestKey = useRef('')
  const submissionStorageKey = 'novasite-social-submission:' + company
  const storeSubmissionKey = (key:string) => {
    try { if (key) sessionStorage.setItem(submissionStorageKey,key); else sessionStorage.removeItem(submissionStorageKey) } catch { /* Storage may be disabled. */ }
  }
  const lookupSubmission = useCallback(async (key:string) => {
    const response = await fetch(base+'?section=submission-status&key='+encodeURIComponent(key),{cache:'no-store'})
    if (!response.ok) throw new Error('无法核实上次提交，请先查看发布计划。')
    const {plan} = await response.json()
    return plan && typeof plan.id === 'string' && typeof plan.name === 'string' ? {id:plan.id,name:plan.name} as {id:string;name:string} : null
  },[base])
  useEffect(() => {
    if (section !== 'publish') return
    let active = true
    let key = ''
    try { key = sessionStorage.getItem(submissionStorageKey) || '' } catch { /* Storage may be disabled. */ }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)) {
      setCheckingSubmission(false); return
    }
    requestKey.current = key
    void lookupSubmission(key).then(plan => {
      if (!active) return
      if (plan) { setRecoveredPlan(plan); setNotice('已找到上次提交的计划，请先核对。') }
      else setNotice('上次提交尚未查到结果。再次提交会复用原编号，请先核对发布计划。')
    }).catch(() => { if (active) setNotice('无法核实上次提交，请先查看发布计划。') })
      .finally(() => { if (active) setCheckingSubmission(false) })
    return () => { active = false }
  },[section,submissionStorageKey,lookupSubmission])
  const recordQuery = useRef<URLSearchParams | null>(null)
  const load = useCallback(async (part:string, filters?:URLSearchParams) => {
    const params = new URLSearchParams(filters); params.set('section',part)
    const r = await fetch(base+'?'+params.toString(),{cache:'no-store'})
    const body = await r.json()
    if (!r.ok) throw new Error(body.message || '社媒服务不可用。')
    if (part === 'accounts') {
      setMetaReady(body.metaConfigured === true)
      setYoutubeReady(body.youtubeConfigured === true)
      setYoutubeManualReady(body.youtubeManualReady === true)
      setYoutubeIssues(Array.isArray(body.youtubeSetupIssues) ? body.youtubeSetupIssues.filter((x:unknown) => typeof x === 'string') : [])
      setInstagramMediaReady(body.instagramMediaConfigured === true)
      setMetaIssues(Array.isArray(body.metaSetupIssues) ? body.metaSetupIssues.filter((x:unknown) => typeof x === 'string') : [])
      setSauIssues(Array.isArray(body.sauSetupIssues) ? body.sauSetupIssues.filter((x:unknown) => typeof x === 'string') : [])
      setIntegrityReady(body.integrityReady === true)
      setWorker(String(body.worker || 'offline'))
      setDouyinReady(body.douyinManualReady === true)
      setMetaManualReady(body.metaManualReady === true)
      setChannelsManualReady(body.channelsManualReady === true)
      setDomesticManualReady(body.domesticManualReady === true)
      setDomesticAutoReady(body.domesticAutoSubmitReady === true)
      setDomesticGuidance(Array.isArray(body.domesticServiceGuidance)
        ? body.domesticServiceGuidance.filter((x:unknown) => typeof x === 'string') : [])
    }
    return body.items as Row[]
  },[base])
  const loadPlanPage = useCallback(async (cursor?:string) => {
    const params = new URLSearchParams({section:'plans'})
    const plan = new URLSearchParams(window.location.search).get('plan')
    if (plan) params.set('plan',plan)
    if (cursor) params.set('cursor',cursor)
    const response = await fetch(base+'?'+params.toString(),{cache:'no-store'})
    const body = await response.json()
    if (!response.ok) throw new Error(body.message || '发布计划读取失败。')
    return {items:body.items as Row[],next:typeof body.nextCursor === 'string' ? body.nextCursor : null}
  },[base])
  const loadRecordPage = useCallback(async (filters?:URLSearchParams|null,cursor?:string) => {
    const params = new URLSearchParams(filters || undefined)
    params.set('section','records')
    if (cursor) params.set('cursor',cursor)
    const response = await fetch(base+'?'+params.toString(),{cache:'no-store'})
    const body = await response.json()
    if (!response.ok) throw new Error(body.message || '发布记录读取失败。')
    return {items:body.items as Row[],next:typeof body.nextCursor === 'string' ? body.nextCursor : null}
  },[base])
  const loadRecordPlanOptions = useCallback(async (cursor?:string,selected?:string|null) => {
    const params = new URLSearchParams({section:'record-plans'})
    if (cursor) params.set('cursor',cursor)
    if (selected) params.set('selected',selected)
    const response = await fetch(base+'?'+params.toString(),{cache:'no-store'})
    const body = await response.json()
    if (!response.ok) throw new Error(body.message || '计划选项读取失败。')
    return {items:body.items as Row[],next:typeof body.nextCursor === 'string' ? body.nextCursor : null}
  },[base])
  const post = async (body:Record<string,unknown>) => {
    const r = await fetch(base,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
    const data = await r.json()
    if (!r.ok) throw new Error(data.message || '操作失败。')
    return data
  }
  const refresh = useCallback(async () => {
    try {
      let refreshNotice = ''
      if (section !== 'records' || canEdit) { const a = await load('accounts'); setAccounts(a) }
      if (section === 'publish') {
        const [s,c] = await Promise.all([load('assets'),load('clips')]); setAssets(s)
        const project = new URLSearchParams(window.location.search).get('project')
        if (project) {
          let clip = c.find(item => item.id === project)
          if (!clip) {
            try {
              clip = (await load('clips',new URLSearchParams({project}))).find(item => item.id === project)
              if (clip) c.unshift(clip)
            } catch { /* Invalid or inaccessible projects cannot be selected. */ }
          }
          if (clip) setSelectedClip(project)
          else refreshNotice = '此云剪成片不可用，请选择当前公司已终审的成片或上传视频。'
        }
        setClips(c)
      } else if (section === 'plans' || section === 'records') {
        if (section === 'records') {
          const plan = new URLSearchParams(window.location.search).get('plan') || ''
          if (!recordQuery.current) {
            setFilterPlan(plan)
            recordQuery.current = new URLSearchParams(plan ? {plan} : {})
          }
          const pages = recordPages.current
          const [records,options] = await Promise.all([loadRecordPage(recordQuery.current,pages.at(-1)),
            loadRecordPlanOptions(undefined,recordQuery.current.get('plan'))])
          if (recordPages.current === pages) { setItems(records.items); setNextRecordCursor(records.next) }
          setPlanOptions(options.items); setNextRecordPlanCursor(options.next)
        } else {
          setFocusedPlan(new URLSearchParams(window.location.search).get('plan') || '')
          const pages = planPages.current
          const result = await loadPlanPage(pages.at(-1))
          if (planPages.current === pages) { setItems(result.items); setNextPlanCursor(result.next) }
        }
      }
      setAvailable(true); setNotice(refreshNotice)
    } catch (e) { setAvailable(false); setNotice(e instanceof Error ? e.message : '社媒服务不可用。') }
    finally { setInitialLoading(false) }
  },[load,loadPlanPage,loadRecordPage,loadRecordPlanOptions,section,canEdit])
  useEffect(() => { void refresh() },[refresh])
  useEffect(() => {
    if (section !== 'accounts') return
    let active = true
    let latest = 0
    const syncAccounts = async () => {
      const request = ++latest
      try {
        const rows = await load('accounts')
        if (active && request === latest) setAccounts(rows)
      } catch { /* The next focus or explicit refresh can retry. */ }
    }
    const onVisible = () => { if (document.visibilityState === 'visible') void syncAccounts() }
    window.addEventListener('focus',syncAccounts)
    document.addEventListener('visibilitychange',onVisible)
    return () => {
      active = false
      window.removeEventListener('focus',syncAccounts)
      document.removeEventListener('visibilitychange',onVisible)
    }
  },[section,load])
  useEffect(() => {
    if (section !== 'plans') return
    const now = Date.now()
    const deadlines:number[] = []
    for (const item of items) {
      if (!['draft','enabled','closed'].includes(String(item.state))) continue
      const scheduled = new Date(String(item.publish_at)).getTime()
      if (item.immediate === false && scheduled > now &&
        (item.manual_domestic_start === true || item.manual_youtube_start === true ||
          (Array.isArray(item.target_accounts) && item.target_accounts.some(a => a.platform === 'douyin'))))
        deadlines.push(scheduled - now + 1000)
      if (item.state !== 'enabled' || !Number(item.active_count)) continue
      const next = new Date(String(item.next_active_at)).getTime()
      if (Number(item.running_count) || (Number.isFinite(next) && next <= now && now-next < 300000))
        deadlines.push(5000)
      else if (Number.isFinite(next) && next > now) deadlines.push(next-now+1000)
    }
    if (!deadlines.length) return
    let current = true
    let timer = window.setTimeout(poll,Math.min(...deadlines,2147483647))
    async function poll() {
      const pages = planPages.current
      try {
        const result = await loadPlanPage(pages.at(-1))
        if (current && planPages.current === pages) { setItems(result.items); setNextPlanCursor(result.next) }
      }
      catch {
        if (current) {
          setNotice('发布计划刷新失败，正在重新连接。')
          timer = window.setTimeout(poll,10000)
        }
      }
    }
    return () => { current = false; window.clearTimeout(timer) }
  },[section,items,loadPlanPage])
  useEffect(() => {
    if (section !== 'records' || busy || !items.some(item => item.state === 'running' ||
      (item.state === 'waiting' && !item.overdue && !item.paused))) return
    let current = true
    const query = recordQuery.current
    const pages = recordPages.current
    let timer = window.setTimeout(poll,5000)
    async function poll() {
      if (!current || recordQuery.current !== query || recordPages.current !== pages) return
      try {
        const result = await loadRecordPage(query,pages.at(-1))
        if (current && recordQuery.current === query && recordPages.current === pages) {
          setItems(result.items); setNextRecordCursor(result.next)
        }
      } catch {
        if (current) timer = window.setTimeout(poll,10000)
      }
    }
    return () => { current = false; window.clearTimeout(timer) }
  },[busy,items,loadRecordPage,section])
  useEffect(() => {
    if (section !== 'accounts' || !canManage || !new URLSearchParams(window.location.search).has('meta')) return
    void load('meta-options').then(rows => setMetaChoices(rows as unknown as typeof metaChoices))
      .catch(e => setNotice(e instanceof Error ? e.message : '授权选择已失效。'))
  },[section,canManage,load])
  useEffect(() => {
    if (section !== 'accounts' || !canManage || !new URLSearchParams(window.location.search).has('youtube')) return
    void load('youtube-options').then(rows => setYoutubeChoices(rows as unknown as typeof youtubeChoices))
      .catch(e => setNotice(e instanceof Error ? e.message : '授权选择已失效。'))
  },[section,canManage,load])
  async function act(fn:() => Promise<void>) {
    if (busy) return
    setBusy(true); setNotice(''); setSavedPlan('')
    try { await fn() } catch (e) { setNotice(e instanceof Error ? e.message : '操作失败。') }
    finally { setBusy(false) }
  }
  async function turnPlanPage(direction:'next'|'previous') {
    const pages = planPages.current
    if (direction === 'next' && !nextPlanCursor || direction === 'previous' && pages.length < 2) return
    const nextPages = direction === 'next' ? [...pages,nextPlanCursor!] : pages.slice(0,-1)
    const result = await loadPlanPage(nextPages.at(-1))
    planPages.current = nextPages
    setPlanPage(nextPages.length); setItems(result.items); setNextPlanCursor(result.next)
  }
  async function turnRecordPage(direction:'next'|'previous') {
    const pages = recordPages.current
    if (direction === 'next' && !nextRecordCursor || direction === 'previous' && pages.length < 2) return
    const nextPages = direction === 'next' ? [...pages,nextRecordCursor!] : pages.slice(0,-1)
    const result = await loadRecordPage(recordQuery.current,nextPages.at(-1))
    recordPages.current = nextPages
    setRecordPage(nextPages.length); setItems(result.items); setNextRecordCursor(result.next)
    setManualTarget(''); setCandidateWork(null)
  }
  async function moreRecordPlans() {
    if (!nextRecordPlanCursor) return
    const result = await loadRecordPlanOptions(nextRecordPlanCursor)
    setPlanOptions(previous => [...previous,...result.items.filter(item => !previous.some(p => p.id === item.id))])
    setNextRecordPlanCursor(result.next)
  }
  async function upload(file:File) {
    const url = '/api/workspace/'+encodeURIComponent(company)+'/media'
    const send = async (form:FormData, progress:(value:number)=>void) => {
      const response = await fetch(url,{method:'POST',body:form})
      const body = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(body.message || '视频上传失败，请重新选择后重试。')
      progress(100)
      return body as {media?:{id?:number};message?:string}
    }
    setUploadProgress(0)
    try {
      let result
      if (file.size > VIDEO_CHUNK_BYTES) result = await uploadVideoChunks(file,send,setUploadProgress,file.name)
      else {
        const form = new FormData(); form.set('file',file); form.set('alt',file.name); form.set('homepageVideo','true')
        result = await send(form,setUploadProgress)
      }
      if (!result.media?.id) throw new Error(result.message || '视频上传失败。')
      const saved = await post({action:'register-asset',mediaId:result.media.id})
      setAssets(await load('assets')); setAsset(saved.id); setSelectedClip(''); setNotice('视频已保存至当前公司素材。')
    } finally { setUploadProgress(null) }
  }
  async function selectClip(clip:Row) {
    setSelectedClip(clip.id); setAsset('')
  }
  async function loadLibrary(page:number, query = libraryQuery) {
    const params = new URLSearchParams({type:'video',page:String(page),query})
    const response = await fetch('/api/workspace/'+encodeURIComponent(company)+'/media?'+params,{cache:'no-store'})
    const body = await response.json().catch(() => ({}))
    if (!response.ok || !Array.isArray(body.docs)) throw new Error(body.message || '公司视频库读取失败。')
    setLibraryItems(body.docs); setLibraryPage(page); setLibraryQuery(query); setLibraryNext(body.hasNextPage === true)
  }
  async function selectLibraryVideo(media:Row) {
    const saved = await post({action:'register-asset',mediaId:media.id})
    setAssets(await load('assets')); setAsset(saved.id); setSelectedClip(''); setLibraryOpen(false)
    setNotice('已选择公司视频。')
  }
  async function filterRecords() {
    if (filterFrom && filterUntil && filterFrom > filterUntil) { setNotice('结束日期不能早于开始日期。'); return }
    const params = new URLSearchParams()
    if (filterPlan) params.set('plan',filterPlan)
    if (filterPlatform) params.set('platform',filterPlatform)
    if (filterState) params.set('state',filterState)
    if (filterFrom) params.set('from',new Date(filterFrom+'T00:00:00+08:00').toISOString())
    if (filterUntil) params.set('until',new Date(new Date(filterUntil+'T00:00:00+08:00').getTime()+86400000).toISOString())
    const result = await loadRecordPage(params)
    recordQuery.current = params
    recordPages.current = [undefined]
    setRecordPage(1); setItems(result.items); setNextRecordCursor(result.next)
    setManualTarget(''); setCandidateWork(null)
  }
  const previews = accounts.filter(a => selected.includes(a.id)).flatMap(a => {
    const info = socialTitle(String(a.platform),caption)
    return info ? [{...info,platform:platformName(a.platform)}] : []
  })
  const needsConfirmation = accounts.some(a => selected.includes(a.id) && a.platform === 'douyin')
  const manualPublish = needsConfirmation && douyinReady && enabled && timing === 'now'
  const metaTargets = accounts.filter(a => selected.includes(a.id) && ['facebook','instagram'].includes(String(a.platform)))
  const manualMeta = metaManualReady && enabled && metaTargets.length > 0
  const channelsTargets = accounts.filter(a => selected.includes(a.id) && a.platform === 'wechat')
  const manualChannels = channelsManualReady && enabled && channelsTargets.length > 0
  const domesticTargets = accounts.filter(a => selected.includes(a.id) && ['kuaishou','xiaohongshu'].includes(String(a.platform)))
  const clipHasAI = (selectedClip ? clips.find(c => c.id === selectedClip)?.ai_generated
    : assets.find(a => a.id === asset)?.ai_generated) === true
  const effectiveAI = aiGenerated || clipHasAI
  const domesticCheckTargets = accounts.filter(a => selected.includes(a.id))
  const domesticOnly = domesticCheckTargets.every(a => ['douyin','wechat','kuaishou','xiaohongshu'].includes(String(a.platform)))
  const domesticCheckKey = JSON.stringify([asset,selectedClip,caption,effectiveAI,domesticCheckTargets.map(a => a.id)])
  const currentDomesticChecks = checkSignature === domesticCheckKey ? domesticChecks : []
  async function checkDomestic() {
    const clip = clips.find(c => c.id === selectedClip)
    const result = await post({action:domesticOnly ? 'check-domestic-video' : 'check-platform-video',assetId:asset || undefined,
      projectId:clip?.id,approvedRevision:clip?.approved_revision,accountIds:domesticCheckTargets.map(a => a.id),
      caption,aiGenerated:effectiveAI})
    if (!Array.isArray(result.items) || result.items.length !== domesticCheckTargets.length)
      throw new Error('平台预检未完成，请重新检查。')
    setDomesticChecks(result.items); setCheckSignature(domesticCheckKey)
    return result.items as {id:string;issue:string | null}[]
  }
  const manualDomestic = domesticManualReady && enabled && domesticTargets.length > 0 && timing === 'now'
  const youtubeTargets = accounts.filter(a => selected.includes(a.id) && a.platform === 'youtube')
  const manualYoutube = youtubeManualReady && enabled && youtubeTargets.length > 0 && timing === 'now'
  const pendingPlatforms = [
    ...(needsConfirmation && !manualPublish ? ['抖音'] : []),
    ...(metaTargets.length && !manualMeta ? ['Facebook / Instagram'] : []),
    ...(channelsTargets.length && !manualChannels ? ['视频号'] : []),
    ...(domesticTargets.length && !manualDomestic ? ['快手 / 小红书'] : []),
    ...(youtubeTargets.length && !manualYoutube ? ['YouTube'] : []),
  ]
  const saveLabel = !enabled ? '保存计划' : (manualMeta || manualChannels || manualPublish || manualDomestic || manualYoutube) ? (timing === 'scheduled' ? '确认并定时' : '确认并发布') :
    (timing === 'scheduled' ? '保存定时计划' : '保存并排队')
  async function save() {
    const invalid = previews.find(p => p.error)
    if (invalid && accounts.filter(a => selected.includes(a.id)).every(a => socialTitle(String(a.platform),caption)?.error)) {
      setNotice(invalid.error); return
    }
    if (!name.trim() || !caption.trim() || (!asset && !selectedClip) || !selected.length || (timing === 'scheduled' && !time)) {
      setNotice('请填写计划名称、视频、平台、文案和所需时间。'); return
    }
    if (youtubeTargets.length && !youtubeAudience) { setNotice('请选择 YouTube 视频是否面向儿童。'); return }
    if (timing === 'scheduled' && new Date(time + '+08:00').getTime() <= Date.now()) { setNotice('请选择未来的发布时间。'); return }
    if (domesticCheckTargets.length) {
      const checks = await checkDomestic()
      const issues = checks.filter(c => c.issue).map(c => String(c.issue))
      if (issues.length && (issues.length === checks.length && selected.length === checks.length ||
        !window.confirm('以下平台未通过预检，执行时将单独失败。是否继续保存其他平台的计划？\n' + issues.join('\n')))) {
        return
      }
    }
    if (manualMeta || manualChannels || manualPublish || manualDomestic || manualYoutube) {
      const video = selectedClip ? clips.find(c => c.id === selectedClip)?.title : assets.find(a => a.id === asset)?.filename
      const targets = [...(manualMeta ? metaTargets : []),...(manualChannels ? channelsTargets : []),...(manualDomestic ? domesticTargets : []),...(manualYoutube ? youtubeTargets : []),...(manualPublish ? accounts.filter(a => selected.includes(a.id) && a.platform === 'douyin') : [])].map(a => platformName(a.platform) + ' · ' +
        String(a.nickname || '') + ' · ' + String(a.external_id || '')).join('、')
      if (!window.confirm('确认' + (timing === 'scheduled' ? '在北京时间 ' + time.replace('T',' ') + ' 公开发布？' : '立即公开发布？') + '\n公司：' + company + '\n账号：' + targets + '\n视频：' + String(video || asset) +
        (manualDomestic && domesticAutoReady ? '\n快手和小红书将在核对后由服务提交公开发布。' : '') +
        (manualYoutube ? '\nYouTube 儿童受众：' + (youtubeAudience === 'children' ? '是' : '否') + '，不发送订阅通知' : '') + '\n文案：' + caption + (pendingPlatforms.length ? '\n以下平台需另行确认：' + pendingPlatforms.join('、') : ''))) return
    }
    let assetId = asset
    if (!assetId && selectedClip) {
      const clip = clips.find(c => c.id === selectedClip)
      if (!clip) { setNotice('所选成片已不可用，请重新选择。'); return }
      const saved = await post({action:'register-asset',mediaId:clip.media_id,projectId:clip.id,approvedRevision:clip.approved_revision})
      assetId = saved.id; setAsset(assetId); setSelectedClip('')
      setAssets(await load('assets'))
    }
    if (!requestKey.current) requestKey.current = crypto.randomUUID()
    storeSubmissionKey(requestKey.current)
    let saved
    try { saved = await post({action:'create-plan',requestKey:requestKey.current,name,caption,assetId,accountIds:selected,aiGenerated:effectiveAI,confirmedMeta:manualMeta,confirmedChannels:manualChannels,confirmedDouyin:manualPublish,confirmedDomestic:manualDomestic,confirmedDomesticSubmit:manualDomestic && domesticAutoReady,confirmedYoutube:manualYoutube,
      youtubeMadeForKids:youtubeTargets.length ? youtubeAudience === 'children' : undefined,
      publishAt:timing === 'now' ? new Date().toISOString() : new Date(time + '+08:00').toISOString(),immediate:timing === 'now',enabled}) }
    catch (error) {
      const plan = await lookupSubmission(requestKey.current).catch(() => null)
      if (plan) { setRecoveredPlan(plan); setNotice('已找到本次提交的计划，请先核对。'); return }
      throw error
    }
    if (enabled && (timing === 'now' || manualMeta || manualChannels || manualDomestic || manualYoutube)) setSavedPlan(saved.id)
    requestKey.current = ''; storeSubmissionKey(''); setName(''); setCaption(''); setAsset(''); setSelected([]); setAiGenerated(false); setYoutubeAudience('')
    setNotice(!enabled ? '计划已保存，暂未开启。' : (manualMeta || manualChannels || manualPublish || manualDomestic || manualYoutube) ? '已确认本次发布安排，请在发布记录查看各平台结果。' + (pendingPlatforms.length ? ' 待确认平台：' + pendingPlatforms.join('、') : '') : worker === 'offline'
      ? '计划已保存，未检测到发布服务，尚未发布。'
      : worker === 'approved' ? '计划已保存。仅经单独确认的任务会执行。'
      : '计划已保存。请在发布计划中按平台确认后执行。')
  }
  return <div className="social-workspace">
    <h2>{titles[section]}</h2>
    {section === 'plans' && focusedPlan &&
      <p>当前显示指定计划。{' '}<a href={'/workspace/'+encodeURIComponent(company)+'/social/plans'}>查看全部计划</a></p>}
    {notice && <p className="social-notice" role="status">{notice}</p>}
    {section === 'publish' && recoveredPlan && <p className="social-notice">
      上次计划 · {recoveredPlan.name} · <a href={'/workspace/'+encodeURIComponent(company)+'/social/plans'}>查看发布计划</a>
      {' '}<button onClick={() => { requestKey.current=''; storeSubmissionKey(''); setRecoveredPlan(null); setNotice('可以创建新计划。'); setName(''); setCaption(''); setAsset(''); setSelectedClip(''); setSelected([]); setAiGenerated(false); setYoutubeAudience('') }}>开始新计划</button>
    </p>}
    {savedPlan && <a href={'/workspace/'+encodeURIComponent(company)+'/social/records?plan='+encodeURIComponent(savedPlan)}>查看本次发布记录</a>}
    {initialLoading && <p className="social-preview-note" role="status">正在加载社媒工作台。</p>}
    {!initialLoading && !available && <p className="social-preview-note">社媒数据暂不可用，请查看上方提示后重试。</p>}
    {available && domesticGuidance.length > 0 && (section === 'publish' || section === 'plans' || section === 'accounts' && canManage) &&
      <div className="social-preview-note"><strong>国内平台发布设置</strong>
        {domesticGuidance.map(issue => <p key={issue}>{issue}</p>)}
      </div>}
    {available && (section === 'publish' || section === 'plans') && ['manual','scheduled'].includes(worker) &&
      <p className="social-preview-note">本地执行服务在线。{[
        ['抖音',douyinReady],['视频号',channelsManualReady],['快手 / 小红书辅助',domesticManualReady],['Facebook / Instagram',metaManualReady],['YouTube',youtubeManualReady],
      ].map(([label,ready]) => String(label) + (ready ? '可确认发布' : '发送未启用')).join('；')}。需要本人验证时，请在弹出的平台窗口操作。</p>}
    {available && (section === 'publish' || section === 'plans') && worker !== 'scheduled' && worker !== 'manual' &&
      <p className="social-preview-note">{douyinReady ? '抖音手动发布已就绪。需要本人验证时，请在弹出的抖音窗口操作。' : worker === 'approved'
        ? '执行服务仅处理指定的联调任务。'
        : '未检测到可确认发布的服务。可先保存计划，服务就绪后在发布计划中按平台确认。'}</p>}
    {section === 'publish' && available && !integrityReady && <p className="social-notice">视频版本校验尚未初始化，暂不能创建发布计划。</p>}
    {section === 'accounts' && canManage && available && !youtubeReady && youtubeIssues.length > 0 &&
      <p className="social-preview-note">YouTube 授权尚未就绪。{youtubeIssues.join('；')}。</p>}
    {section === 'accounts' && canManage && available && !metaReady && metaIssues.length > 0 &&
      <p className="social-preview-note">Facebook 和 Instagram 授权尚未就绪。{metaIssues.join('；')}。</p>}
    {section === 'accounts' && canManage && available && !instagramMediaReady &&
      <p className="social-preview-note">Instagram 视频发布需要启用平台可访问的 HTTPS 视频传输。授权后仍需验证平台能读取视频。</p>}
    {section === 'accounts' && canManage && available && sauIssues.length > 0 &&
      <p className="social-preview-note">抖音和视频号本地连接器尚未就绪。{sauIssues.join('；')}。</p>}
    {section === 'accounts' && <div className="social-table-wrap">
      <button disabled={busy} onClick={() => void act(async () => {
        const rows = await load('accounts'); setAccounts(rows); setNotice('账号状态已刷新。')
      })}>刷新账号状态</button>
      <table><thead><tr><th>平台</th><th>账号</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>{platforms.map(([id,label]) => {
        const a = accounts.find(x => x.platform === id)
        return <tr key={id}><td>{label}</td><td>{String(a?.nickname || '—')}{a?.external_id && !a.identity_pending ?
          <small className="social-account-id">账号编号 · {String(a.external_id)}</small> : null}</td><td>{a ? (a.identity_pending ? '待核实身份' : stateLabel[String(a.state)]) : '未绑定'}
          {Boolean(a?.updated_at) && Number.isFinite(new Date(String(a?.updated_at)).getTime()) &&
            <small className="social-account-id">最近更新 · {new Date(String(a?.updated_at)).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}</small>}
          {available && a?.state === 'connected' && !a.identity_pending &&
            <small className="social-account-id">{publishReadyFor(id) ? '可发起发布 · 提交前复核账号' : '发布尚未启用，请联系管理员核对设置'}</small>}
          </td>
          <td>{canManage && available && youtubeReady && id === 'youtube' ?
            <button disabled={busy} onClick={() => void act(async () => {
              const result = await post({action:'start-youtube'})
              window.location.assign(String(result.url))
            })}>{a ? '重新授权' : '添加账号'}</button> :
            canManage && available && metaReady && ['facebook','instagram'].includes(id) ?
            <button disabled={busy} onClick={() => void act(async () => {
              const result = await post({action:'start-meta',platform:id})
              window.location.assign(String(result.url))
            })}>{a ? '重新授权' : '添加账号'}</button> :
            canManage && available && !sauIssues.length && ['douyin','wechat','kuaishou','xiaohongshu'].includes(id) ?
            <button disabled={busy} onClick={() => setConnecting(id)}>{a ? '重新授权' : '添加账号'}</button>
            : <button disabled title={id === 'tiktok' ? '官方直发不支持内部团队工具' : '需要管理员权限或平台连接器配置'}>{id === 'tiktok' ? '内部直发受限' : '待接入'}</button>}
            {canManage && a && ['douyin','wechat','kuaishou','xiaohongshu','facebook','instagram','youtube'].includes(id) && <button disabled={busy}
              onClick={() => void act(async () => { let result, canceled = false
                try {
                  result = await post({action:'check-account',id:a.id})
                  if (result.candidate && ['wechat','kuaishou','xiaohongshu'].includes(id)) {
                    const candidate = result.candidate
                    if (window.confirm('核实当前' + label + '账号身份？\n昵称：' + String(candidate.nickname) + '\n编号：' + String(candidate.externalId)))
                      result = await post({action:id === 'wechat' ? 'confirm-channels-identity' : 'confirm-domestic-identity',
                        id:a.id,platform:id,externalId:candidate.externalId})
                    else canceled = true
                  }
                } finally { await refresh() }
                if (canceled) { setNotice('身份尚未确认，原绑定已保留。'); return }
                setNotice(result.identityPending ? label + '已登录，身份待核实，暂不能发布。' : '账号身份和授权检查通过。') })}>检查状态</button>}
            {canManage && a && id === 'wechat' && <button disabled={busy}
              onClick={() => void act(async () => {
                const result = await post({action:'check-channels-draft',id:a.id})
                setNotice(String(result.reason || '草稿入口检查未完成。'))
              })}>检查草稿入口</button>}
            {canManage && a && <button disabled={busy} onClick={() => {
              if (window.confirm('解绑此账号？仍有未结束计划时将无法解绑。'))
                void act(async () => { await post({action:'disconnect-account',id:a.id}); await refresh() })
            }}>解绑</button>}</td></tr>
      })}</tbody></table>
      <TikTokAvailability />
      {youtubeChoices.length > 0 && <div role="dialog" aria-label="选择 YouTube 频道" className="social-form">
        <p>请选择需要绑定的频道。</p>
        {youtubeChoices.map(c => <button key={c.channelId} disabled={busy} onClick={() => void act(async () => {
          await post({action:'bind-youtube',channelId:c.channelId})
          setYoutubeChoices([]); window.history.replaceState(null,'',window.location.pathname); await refresh()
        })}>{c.nickname} · {c.channelId}</button>)}
      </div>}
      {metaChoices.length > 0 && <div role="dialog" aria-label="选择 Meta 账号" className="social-form">
        <p>请选择需要绑定的主页或专业账号。</p>
        {metaChoices.map(c => <button key={c.platform + c.externalId} disabled={busy}
          onClick={() => void act(async () => {
            await post({action:'bind-meta',externalId:c.externalId})
            setMetaChoices([]); window.history.replaceState(null,'',window.location.pathname); await refresh()
          })}>{c.nickname} · {c.externalId}</button>)}
      </div>}
      {connecting && <div role="dialog" aria-label="账号授权" className="social-form">
        <p>请在本机打开的浏览器中扫码。{accounts.some(a => a.platform === connecting) && ('请使用原' +
          (connecting === 'douyin' ? '抖音号' : connecting === 'wechat' ? '视频号' : platformName(connecting) + '账号') + '，扫码不一致会保留原绑定。')}</p>
        <p>登录后将从平台读取账号昵称和编号。</p>
        {busy && <p role="status">正在等待本机授权浏览器，请在弹出窗口扫码并完成登录。完成后后台会自动核对账号。</p>}
        <button disabled={busy} onClick={() => void act(async () => {
          const id = accounts.find(a => a.platform === connecting)?.id
          let result
          try {
            result = await post({action:'connect-sau',platform:connecting,id})
          } catch (error) {
            // A concurrent authorization may already have committed in another tab.
            // Reload the persisted binding even when this request was rejected.
            const rows = await load('accounts').catch(() => null)
            if (rows) setAccounts(rows)
            setConnecting('')
            if (!id && rows?.some(a => a.platform === connecting && a.state === 'connected' &&
              !a.identity_pending && !String(a.external_id || '').startsWith('pending:'))) {
              setNotice('已读取到保存成功的账号，请核对昵称和编号。')
              return
            }
            throw error
          }
          setConnecting(''); await refresh()
          if (!result.identityPending) setNotice('账号身份已核实，授权已保存。')
          else setNotice('登录已保存，账号身份仍需核实，暂不能自动发布。')
        })}>{busy ? '等待授权完成' : '打开授权浏览器'}</button>
        <button disabled={busy} onClick={() => setConnecting('')}>关闭</button>
      </div>}
    </div>}
    {section === 'publish' && <div className="social-form">
      <label>计划名称<input value={name} onChange={e => setName(e.target.value)} placeholder="输入计划名称" /></label>
      <fieldset><legend>发布方式</legend>● 手动发布　<span className="social-muted">○ 自动发布（暂未开放）</span></fieldset>
      <fieldset><legend>发布平台</legend><div className="social-platforms">{platforms.map(([id,label]) => {
        const a = accounts.find(x => x.platform === id && x.state === 'connected' &&
          !x.identity_pending && Boolean(x.external_id) && !String(x.external_id).startsWith('pending:') &&
          ['douyin','wechat','facebook','instagram','kuaishou','xiaohongshu','youtube'].includes(id) && (id !== 'instagram' || instagramMediaReady))
        return <label key={id} className={!a ? 'social-muted' : ''}><input type="checkbox" disabled={!a}
          checked={Boolean(a && selected.includes(a.id))} onChange={e => { if (a) setSelected(old => e.target.checked ? [...old,a.id] : old.filter(x => x !== a.id)) }} />{label}</label>
      })}</div>
      {!instagramMediaReady && accounts.some(a => a.platform === 'instagram' && a.state === 'connected') && <p className="social-muted">Instagram 视频传输尚未配置，请联系管理员。</p>}
      <p className="social-muted">快手、小红书定时计划需到点后在发布计划中确认。{domesticAutoReady ? '确认公开发布后，系统会核对并提交，请勿在平台窗口重复点击发布。' : '请在平台窗口核对可见范围、按平台要求处理 AI 内容声明并点击发布。'}抖音定时计划需到点确认。</p>
      <TikTokAvailability />
      {domesticCheckTargets.length > 0 && <>
        <button type="button" disabled={busy || (!asset && !selectedClip) || !caption.trim()}
          onClick={() => void act(async () => { await checkDomestic() })}>{domesticOnly ? '检查国内平台视频和文案' : '检查各平台视频和文案'}</button>
        {currentDomesticChecks.map(c => {
          const label = platformName(accounts.find(a => a.id === c.id)?.platform)
          return <p key={c.id} className={c.issue ? 'social-notice' : 'social-muted'}>
            {c.issue?.startsWith(label + ' · ') ? c.issue : label + ' · ' + (c.issue || '本地预检通过')}</p>
        })}
      </>}
      </fieldset>
      <fieldset><legend>视频素材</legend>
        <input type="file" accept="video/*" disabled={!available || !integrityReady || busy} onChange={e => {
          const f=e.target.files?.[0]; e.target.value=''; if (f) void act(() => upload(f))
        }} />
        {uploadProgress !== null && <p role="status">正在上传视频 · {uploadProgress}%。请保持页面打开。</p>}
        <p>已保存素材</p><select value={asset} disabled={!available} onChange={e => { setAsset(e.target.value); setSelectedClip('') }}>
          <option value="">选择视频</option>{assets.map(a => <option key={a.id} value={a.id}>{String(a.filename || a.id)}</option>)}</select>
        <button disabled={!available || !integrityReady || busy} onClick={() => {
          if (libraryOpen) setLibraryOpen(false)
          else void act(async () => { await loadLibrary(1); setLibraryOpen(true) })
        }}>{libraryOpen ? '关闭公司视频库' : '从公司视频库选择'}</button>
        {libraryOpen && <div className="social-form">
          <p>云剪成片请从下方已终审成片中选择。</p>
          <label>搜索公司视频<input value={librarySearch} onChange={e => setLibrarySearch(e.target.value)} /></label>
          <button disabled={busy} onClick={() => void act(() => loadLibrary(1,librarySearch.trim()))}>搜索视频</button>
          {!libraryItems.length && <p>未找到视频。</p>}
          {libraryItems.map(m => <button key={m.id} disabled={busy} onClick={() => void act(() => selectLibraryVideo(m))}>
            选择 · {String(m.filename || m.id)}</button>)}
          <div>
            <button disabled={busy || libraryPage <= 1} onClick={() => void act(() => loadLibrary(libraryPage-1))}>上一页</button>
            <span> 第 {libraryPage} 页 </span>
            <button disabled={busy || !libraryNext} onClick={() => void act(() => loadLibrary(libraryPage+1))}>下一页</button>
          </div>
        </div>}
        {canManage && asset && <button disabled={busy} onClick={() => {
          if (window.confirm('从社媒素材库移除此视频？原始媒体和已发布作品会保留。'))
            void act(async () => {
              await post({action:'delete-asset',id:asset}); setAsset(''); setAssets(await load('assets'))
              setNotice('已从社媒素材库移除，原始媒体保留。')
            })
        }}>移除社媒素材</button>}
        {selectedClip && <p>已选择云剪成片 · {String(clips.find(c => c.id === selectedClip)?.short_title || clips.find(c => c.id === selectedClip)?.title || '')}</p>}
        {clips.map(c => <p key={c.id}><button disabled={busy || !integrityReady} onClick={() => void act(() => selectClip(c))}>选择云剪成片 · {String(c.short_title || c.title)}</button></p>)}
      </fieldset>
      {(() => {
        const url = selectedClip ? clips.find(c => c.id === selectedClip)?.url : assets.find(a => a.id === asset)?.url
        return typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')
          ? <video controls preload="metadata" src={url} aria-label="所选视频预览" /> : null
      })()}
      {selected.length > 0 && <p className="social-muted">发布目标 · {accounts.filter(a => selected.includes(a.id))
        .map(a => String(a.nickname || '未命名账号') + (a.external_id ? ' · ' + String(a.external_id) : '')).join('、')}</p>}
      {enabled && pendingPlatforms.length > 0 && <p className="social-notice">{pendingPlatforms.join('、')} 本次尚不能确认发布。保存后请在发布计划中确认。</p>}
      {youtubeTargets.length > 0 && <label>YouTube 儿童受众
        <select value={youtubeAudience} onChange={e => setYoutubeAudience(e.target.value)}>
          <option value="">请选择</option><option value="children">面向儿童</option><option value="general">不面向儿童</option>
        </select></label>}
      <label><input type="checkbox" checked={effectiveAI} disabled={clipHasAI} onChange={e => setAiGenerated(e.target.checked)} />视频含 AI 生成内容（如适用，请按实际情况勾选）</label>
      {clipHasAI && <p className="social-muted">云剪记录含 AI 画面，已自动勾选。</p>}
      {effectiveAI && accounts.some(a => selected.includes(a.id) && a.platform === 'facebook') &&
        <p className="social-muted">Facebook 将使用支持 AI 声明的 Reels 发布，需 9:16、4 至 60 秒，至少 540×960。</p>}
      <label>发布文案<textarea value={caption} onChange={e => setCaption(e.target.value)} placeholder="填写文案，话题标签直接写在文案内" rows={5} /></label>
      {accounts.some(a => selected.includes(a.id) && a.platform === 'xiaohongshu') && /#\S/.test(caption) &&
        <p className="social-muted">小红书辅助发布时，请在平台窗口核对话题是否已识别，必要时从平台联想列表选择。</p>}
      {caption.trim() && previews.map(p => <p key={p.platform} className={p.error ? 'social-notice' : 'social-muted'}>
        {p.error || p.platform + '标题预览 · ' + p.title}</p>)}
      {selected.length > 1 && previews.some(p => p.error) && <p className="social-muted">不符合要求的平台会单独失败，其他平台继续执行。</p>}
      {selected.length > 0 && <p className="social-muted">正文保留原文和话题。Instagram 请求视频起始画面，抖音、快手、小红书有支持的自定义入口时使用首帧。Facebook 和视频号由平台选帧。请在辅助窗口核对封面。</p>}
      <fieldset><legend>发布时间（北京时间）</legend><label><input type="radio" checked={timing==='now'} onChange={() => setTiming('now')} />立即发布</label>
        <label><input type="radio" checked={timing==='scheduled'} onChange={() => setTiming('scheduled')} />定时发布</label>
        {timing==='scheduled' && <input type="datetime-local" aria-label="定时发布时间（北京时间）" value={time} onChange={e => setTime(e.target.value)} />}</fieldset>
      <fieldset><legend>计划状态</legend><label><input type="radio" checked={enabled} onChange={() => setEnabled(true)} />立即开启</label>
        <label><input type="radio" checked={!enabled} onChange={() => setEnabled(false)} />暂不开启</label></fieldset>
      <button disabled={!canEdit || !available || !integrityReady || busy || checkingSubmission || !!recoveredPlan} onClick={() => void act(save)}>{saveLabel}</button>
    </div>}
    {section==='records' && <div className="social-form social-filters">
      <label>计划<select aria-label="计划" value={filterPlan} onChange={e => setFilterPlan(e.target.value)}><option value="">全部计划</option>
        {planOptions.map(p => <option key={p.id} value={p.id}>{String(p.name)}</option>)}</select></label>
      {nextRecordPlanCursor && <button disabled={busy} onClick={() => void act(moreRecordPlans)}>加载更多计划</button>}
      <label>平台<select value={filterPlatform} onChange={e => setFilterPlatform(e.target.value)}><option value="">全部平台</option>
        {platforms.map(([id,label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label>状态<select value={filterState} onChange={e => setFilterState(e.target.value)}><option value="">全部状态</option>
        {['waiting','running','unknown','published','failed','cancelled'].map(s => <option key={s} value={s}>{stateLabel[s]}</option>)}</select></label>
      <label>开始日期（北京时间）<input type="date" value={filterFrom} onChange={e => setFilterFrom(e.target.value)} /></label>
      <label>结束日期（北京时间）<input type="date" value={filterUntil} onChange={e => setFilterUntil(e.target.value)} /></label>
      <button disabled={busy || !available} onClick={() => void act(filterRecords)}>筛选记录</button>
    </div>}
    {(section==='plans' || section==='records') && <div className="social-table-wrap"><table>
      <thead><tr>{(section==='plans' ? ['计划名称','发布方式','时间','状态','操作'] : ['计划名称','平台','时间','状态','原因 / 作品']).map(t => <th key={t}>{t}</th>)}</tr></thead>
      <tbody>{items.map(r => section==='plans' ? <tr key={r.id}><td>{String(r.name)}</td><td>{r.immediate ? '立即发布' : '定时发布'}</td><td>{new Date(String(r.publish_at)).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}</td>
        <td>{stateLabel[String(r.state)] || String(r.state)}{r.state === 'enabled' && r.manual_domestic_start === true &&
          <small> · {new Date(String(r.publish_at)).getTime() > Date.now() ? '到点后人工确认' : '等待人工确认'}</small>}{r.manual_douyin_start === true && !douyinReady && <small> · 抖音执行服务尚未启用</small>}{r.state === 'completed' &&
          <small> · 成功 {String(r.published_count || 0)} / 失败 {String(r.failed_count || 0)}
            {Number(r.missed_count) > 0 && '（含错过 ' + String(r.missed_count) + ' 条）'}</small>}</td><td>
          <a href={'/workspace/'+encodeURIComponent(company)+'/social/records?plan='+encodeURIComponent(r.id)}>查看记录</a>
          {canEdit && r.manual_youtube_start === true && <button disabled={busy || !youtubeManualReady || new Date(String(r.publish_at)).getTime() > Date.now()} onClick={() => {
            const target = Array.isArray(r.target_accounts) ? r.target_accounts.find(a => a.platform === 'youtube') : undefined
            if (!window.confirm('确认公开发布“' + String(r.name) + '”到 YouTube ' + String(target?.nickname || '') +
              '（' + String(target?.externalId || '') + '）？\n儿童受众：' + (r.youtube_audience === 'youtube_audience:children' ? '是' : r.youtube_audience === 'youtube_audience:general' ? '否' : '未声明') +
              '\n文案：' + String(r.caption))) return
            void act(async () => { await post({action:'start-youtube-plan',id:r.id,confirmed:true}); await refresh() })
          }}>确认 YouTube 发布</button>}
          {canEdit && r.manual_domestic_start === true && <button disabled={busy || !domesticManualReady || new Date(String(r.publish_at)).getTime() > Date.now()} onClick={() => {
            const targets = Array.isArray(r.target_accounts) ? r.target_accounts.filter(a => ['kuaishou','xiaohongshu'].includes(String(a.platform))) : []
            if (!window.confirm('确认公开发布“' + String(r.name) + '”到 ' + targets.map(a => platformName(a.platform) + ' · ' + String(a.nickname) + '（' + String(a.externalId) + '）').join('、') +
              '？\n时间：' + new Date(String(r.publish_at)).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}) + '\n素材：' + String(r.asset_id) + '\n文案：' + String(r.caption) + (domesticAutoReady ? '\n服务将在核对后提交发布。' : '\n请在平台窗口核对并点击发布。'))) return
            void act(async () => { await post({action:'start-domestic-plan',id:r.id,confirmed:true,...(domesticAutoReady ? {autoSubmit:true} : {})}); await refresh()
              setNotice(domesticAutoReady ? '已确认公开发布，请查看发布记录。' : '已确认辅助发布安排，请在平台窗口完成发表。') })
          }}>{domesticAutoReady ? '确认快手 / 小红书公开发布' : '确认快手 / 小红书辅助发布'}</button>}
          {canEdit && r.manual_domestic_start !== true && Array.isArray(r.domestic_start_targets) &&
            r.domestic_start_targets.map(target => <button key={String(target.id)} disabled={busy || !domesticManualReady} onClick={() => {
              if (!window.confirm('确认将“' + String(r.name) + '”公开发布到' + platformName(target.platform) + ' · ' +
                String(target.nickname) + '（' + String(target.externalId) + '）？\n素材：' + String(r.asset_id) +
                '\n文案：' + String(r.caption) + (domesticAutoReady ? '\n服务将在核对后提交发布。' : '\n请在平台窗口核对并点击发布。'))) return
              void act(async () => { await post({action:'start-domestic-target',id:target.id,confirmed:true,...(domesticAutoReady ? {autoSubmit:true} : {})}); await refresh()
                setNotice(domesticAutoReady ? '已确认公开发布，请查看发布记录。' : '已确认该平台辅助发布，请在平台窗口完成发表。') })
            }}>确认{platformName(target.platform)}{domesticAutoReady ? '公开发布' : '辅助发布'}</button>)}
          {canEdit && r.manual_channels_start === true && <button disabled={busy || !channelsManualReady} onClick={() => {
            const targets = Array.isArray(r.target_accounts) ? r.target_accounts.filter(a => a.platform === 'wechat') : []
            if (!window.confirm('确认公开发布“' + String(r.name) + '”到视频号 ' + targets.map(a => String(a.nickname) + '（' + String(a.externalId) + '）').join('、') +
              '？\n时间：' + (!r.immediate && new Date(String(r.publish_at)).getTime() <= Date.now() ? '已错过原定时间，确认后立即补发' : new Date(String(r.publish_at)).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})) +
              '\n素材：' + String(r.asset_id) + '\n文案：' + String(r.caption))) return
            void act(async () => { await post({action:'start-channels-plan',id:r.id,confirmed:true}); await refresh()
              setNotice('已确认视频号发布安排，请查看发布记录。') })
          }}>{!r.immediate && new Date(String(r.publish_at)).getTime() <= Date.now() ? '确认视频号补发' : '确认视频号发布'}</button>}
          {canEdit && r.manual_meta_start === true && <button disabled={busy || !metaManualReady} onClick={() => {
            if (!window.confirm('确认' + (new Date(String(r.publish_at)).getTime() > Date.now() ? '在北京时间 ' + new Date(String(r.publish_at)).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}) : '立即') + '公开发布“' + String(r.name) + '”到 ' + (Array.isArray(r.target_accounts) ? r.target_accounts.filter(a => ['facebook','instagram'].includes(String(a.platform))).map(a => String(a.nickname) + '（' + String(a.externalId) + '）').join('、') : String(r.manual_account_name)) +
              (!r.immediate && new Date(String(r.publish_at)).getTime() <= Date.now() ? '（已错过原定时间，立即补发）' : '') +
              '？\n素材：' + String(r.asset_id) + '\n文案：' + String(r.caption))) return
            void act(async () => { await post({action:'start-meta-plan',id:r.id,confirmed:true}); await refresh()
              setNotice('已确认本次发布，请查看发布记录。') })
          }}>{!r.immediate && new Date(String(r.publish_at)).getTime() <= Date.now() ? '确认 Meta 补发' : '确认 Meta 发布'}</button>}
          {canEdit && r.manual_meta_start !== true && Array.isArray(r.meta_start_targets) &&
            r.meta_start_targets.map(target => <button key={String(target.id)} disabled={busy || !metaManualReady} onClick={() => {
              const time = new Date(String(r.publish_at)).getTime()
              if (!window.confirm('确认' + (time > Date.now() ? '在北京时间 ' + new Date(time).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}) : '立即') +
                '公开发布“' + String(r.name) + '”到 ' + platformName(target.platform) + ' · ' +
                String(target.nickname) + '（' + String(target.externalId) + '）？\n素材：' + String(r.asset_id) + '\n文案：' + String(r.caption))) return
              void act(async () => { await post({action:'start-meta-target',id:target.id,confirmed:true}); await refresh()
                setNotice('已确认该平台发布，请查看发布记录。') })
            }}>确认{platformName(target.platform)}发布</button>)}
          {canEdit && ['draft','closed','enabled'].includes(String(r.state)) &&
          <button disabled={busy || (r.manual_douyin_start === true && !douyinReady) ||
            ((r.manual_meta_start === true || r.manual_channels_start === true) && r.state !== 'enabled') ||
            (r.manual_domestic_start === true && r.state !== 'enabled' && new Date(String(r.publish_at)).getTime() <= Date.now())} onClick={() => {
            if (r.state === 'enabled' && r.manual_douyin_start !== true &&
              !window.confirm('关闭计划后，尚未执行的目标将暂停。已进入平台提交阶段的任务可能继续，请查看结果。确定关闭？')) return
            const douyinTarget = Array.isArray(r.target_accounts) ? r.target_accounts.find(a => a.platform === 'douyin') : undefined
            if (r.manual_douyin_start === true && !window.confirm('确认立即将“' + String(r.name) + '”发布到抖音账号“' +
              String(douyinTarget?.nickname || r.manual_account_name) + '”（' + String(douyinTarget?.externalId || r.manual_external_id) +
              '）？\n素材：' + String(r.asset_id) + '\n文案：' + String(r.caption))) return
            void act(async () => {
              const result = await post(r.manual_douyin_start === true
                ? {action:'start-douyin-plan',id:r.id,confirmed:true}
                : {action:r.state==='enabled'?'close':'enable',id:r.id})
              await refresh()
              if (r.manual_douyin_start === true) setNotice('已交给抖音执行服务，请查看发布记录。')
              else if (result.missed) setNotice('已错过发布时间。请在对应发布记录中逐条确认补发。')
            })
          }}>{r.manual_douyin_start === true ? (r.immediate ? '确认并发布' : '到点确认发布') : r.state==='enabled'?'关闭':'开启'}</button>}
          {canEdit && r.state === 'enabled' && r.manual_douyin_start === true && <button disabled={busy} onClick={() => {
            if (window.confirm('关闭计划后，尚未执行的目标将暂停。已进入平台提交阶段的任务可能继续，请查看结果。确定关闭？'))
              void act(async () => { await post({action:'close',id:r.id}); await refresh() })
          }}>关闭</button>}
          {canEdit && (['draft','closed','enabled'].includes(String(r.state)) || (r.state==='completed' && Number(r.failed_count)>0)) && <button disabled={busy}
            onClick={() => { if (window.confirm('确定取消此计划？剩余任务将停止补发，已发布作品和历史记录会保留。')) void act(async () => { await post({action:'cancel-plan',id:r.id}); await refresh() }) }}>取消计划</button>}</td></tr>
        : <tr key={r.id}><td>{String(r.name)}</td><td>{platforms.find(p => p[0]===r.platform)?.[1] || String(r.platform)} · {String(r.nickname || '—')}
          {r.external_id && !String(r.external_id).startsWith('pending:') ?
            <small className="social-account-id">账号编号 · {String(r.external_id)}</small> : null}</td>
          <td>{new Date(String(r.next_at)).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}</td><td>{recordStatus(r)}{r.state === 'unknown' && ['kuaishou','xiaohongshu'].includes(String(r.platform)) &&
            <small>平台尚未返回可确认的发布结果。请使用「核实平台结果」查询作品列表，或到平台核对内容和可见范围后人工核实。核实前请勿重复发布。</small>}
            {r.state === 'waiting' && (r.awaiting_domestic_confirmation === true || r.awaiting_manual_confirmation === true) && canEdit &&
            <small> · <a href={'/workspace/'+encodeURIComponent(company)+'/social/plans' + (r.plan_id ? '?plan='+encodeURIComponent(String(r.plan_id)) : '')}>前往发布计划确认</a></small>}{r.state === 'running' && ((r.error === '等待本人在平台窗口确认发布' || String(r.error || '').startsWith('等待本人核对') && String(r.error).includes('确认发布'))
            ? <small>请在弹出的{platformName(r.platform)}窗口核对文案、可见范围及平台要求的 AI 声明后点击发布。
              {['kuaishou','xiaohongshu'].includes(String(r.platform)) ? ' 完成后在此点击结束辅助窗口。' : ' 随后关闭窗口。'}</small>
            : r.error === '等待核实账号身份' ? <small>请在弹出的{platformName(r.platform)}窗口核对登录账号。身份核实后会继续，请暂勿点击发布。无法核实时可取消辅助窗口。</small>
            : r.error === '等待本人修正平台标题或文案' ? <div className="social-muted">
              请在{platformName(r.platform)}窗口按计划修正标题和文案，核对通过后会继续。请暂勿点击发布。
              {canEdit && typeof r.caption === 'string' && <details><summary>查看计划文案</summary><pre>{r.caption}</pre></details>}
            </div> : String(r.error || '').includes('等待本人') && <small>请在弹出的{platformName(r.platform)}窗口完成验证，原任务会继续。</small>)}</td>
          <td>{r.work_url && String(r.work_url).startsWith('https://') ? <a href={String(r.work_url)} target="_blank" rel="noreferrer">查看作品</a>
            : r.state==='published' && managementLinks[String(r.platform)] ? <a href={managementLinks[String(r.platform)]} target="_blank" rel="noreferrer">{platformName(r.platform)}作品管理</a> : String(r.error || '—')}
          {!!r.external_job && <small>{r.state === 'published' ? '平台作品编号' : '平台任务编号'} · {String(r.external_job)}</small>}
          {r.platform === 'douyin' && r.state === 'failed' && !douyinReady && <small>抖音执行服务尚未启用</small>}
          {r.state === 'failed' && r.account_snapshot_valid === false && <small>原账号身份无法核实，请重新创建计划。</small>}
          {canManage && r.state==='unknown' && candidateWork?.id === r.id && <small style={{display:'block',margin:'6px 0'}}>
            <a href={candidateWork.url} target="_blank" rel="noopener noreferrer">打开候选作品核对</a> · 尚未确认发布</small>}
          {canManage && r.state==='unknown' && !!managementLinks[String(r.platform)] && <button disabled={busy}
            onClick={() => { setReview(null); setManualTarget(r.id); setManualOutcome(''); setManualURL(candidateWork?.id === r.id ? candidateWork.url : ''); setManualConfirmed(false) }}>人工核实</button>}
          {canEdit && r.state==='running' && ['kuaishou','xiaohongshu'].includes(String(r.platform)) &&
            (r.error === '等待本人修正平台标题或文案' || r.error === '等待核实账号身份' || /^等待本人.*确认发布$/.test(String(r.error || ''))) && <button disabled={busy} onClick={() => {
              if (!window.confirm(r.error === '等待核实账号身份' ? '取消辅助窗口？账号尚未核实，结束后请核实平台状态。' : r.error === '等待本人修正平台标题或文案'
                ? '结束本次辅助窗口？标题和文案尚未核对，结束后请核实平台状态。'
                : '确认结束平台辅助窗口？请先在平台完成发布或取消，之后仍需核实作品。')) return
              void act(async () => { await post({action:'finish-domestic-handoff',id:r.id,confirmed:true})
                setNotice('已请求结束辅助窗口，请稍后核实平台作品。') })
            }}>{['等待本人修正平台标题或文案','等待核实账号身份'].includes(String(r.error)) ? '取消辅助窗口' : '结束辅助窗口'}</button>}
          {canManage && r.state==='unknown' && r.platform==='douyin' && <button disabled={busy}
            onClick={() => void act(async () => { const result = await post({action:'inspect-douyin-result',id:r.id}); setNotice(String(result.message || '请人工核实。')) })}>核实平台结果</button>}
          {canManage && r.state==='unknown' && r.platform==='wechat' && <button disabled={busy}
            onClick={() => void act(async () => { const result = await post({action:'inspect-channels-result',id:r.id}); setNotice(String(result.message || '请人工核实。')) })}>核实平台结果</button>}
          {canManage && r.state==='unknown' && r.platform==='xiaohongshu' && <button disabled={busy}
            onClick={() => void act(async () => { setCandidateWork(null); const result = await post({action:'inspect-xiaohongshu-result',id:r.id}); setCandidateWork(typeof result.candidateUrl === 'string' ? {id:r.id,url:result.candidateUrl} : null); setNotice(String(result.message || '请人工核实。')) })}>核实平台结果</button>}
          {canManage && r.state==='unknown' && r.platform==='kuaishou' && <button disabled={busy}
            onClick={() => void act(async () => { setCandidateWork(null); const result = await post({action:'inspect-kuaishou-result',id:r.id}); setCandidateWork(typeof result.candidateUrl === 'string' ? {id:r.id,url:result.candidateUrl} : null); setNotice(String(result.message || '请人工核实。')) })}>核实平台结果</button>}
          {canEdit && r.state==='unknown' && r.platform==='youtube' && !!r.external_job &&
            <button disabled={busy || !youtubeManualReady} onClick={() => {
              if (window.confirm('核实“' + String(r.name) + '”的原 YouTube 作品，并将原视频首帧设为封面？不会重新上传。'))
                void act(async () => { await post({action:'finish-youtube-cover',id:r.id,confirmed:true}); await refresh()
                  setNotice('原作品已核实，首帧封面已设置。') })
            }}>核实并设置首帧封面</button>}
          {canEdit && r.state==='unknown' && ['facebook','instagram'].includes(String(r.platform)) && <button disabled={busy}
            onClick={() => void act(async () => { await post({action:'reconcile',id:r.id}); await refresh() })}>核实平台结果</button>}
          {canEdit && r.state==='failed' && r.can_retry === true && ['douyin','wechat','facebook','instagram','kuaishou','xiaohongshu','youtube'].includes(String(r.platform)) && <button disabled={busy || (r.platform==='youtube' && !youtubeManualReady) || (r.platform==='douyin' && !douyinReady) || (r.platform==='wechat' && !channelsManualReady && r.scoped_channels_ready !== true) || (['facebook','instagram'].includes(String(r.platform)) && !metaManualReady) || (['kuaishou','xiaohongshu'].includes(String(r.platform)) && !domesticManualReady)} onClick={() => {
            if (!window.confirm('确认将“' + String(r.name) + '”重新加入发布队列？仅补发至' +
              String(platforms.find(p => p[0]===r.platform)?.[1] || r.platform) + '账号“' + String(r.nickname) + '”（' + String(r.external_id) + '）。\n素材：' + String(r.asset_id) +
              '\n文案：' + String(r.caption) + (['kuaishou','xiaohongshu'].includes(String(r.platform)) && !domesticAutoReady ? '\n请在平台窗口核对并点击发布。' : '\n立即公开发布。') +
              (r.platform === 'wechat' && r.error === '视频号 AI 内容声明尚未核实' ? '\n平台允许时不选择可选 AI 标注。' : ''))) return
            void act(async () => {
              await post(r.platform === 'youtube' ? {action:'retry-youtube',id:r.id,confirmed:true} : r.platform === 'douyin' ? {action:'retry-douyin',id:r.id,confirmed:true} : r.platform === 'wechat' ? {action:'retry-channels',id:r.id,confirmed:true,skipOptionalAiDeclaration:r.error === '视频号 AI 内容声明尚未核实'} : ['kuaishou','xiaohongshu'].includes(String(r.platform)) ? {action:'retry-domestic',id:r.id,confirmed:true,...(domesticAutoReady ? {autoSubmit:true} : {})} : {action:'retry-meta',id:r.id,confirmed:true}); await refresh()
              setNotice('已加入补发队列。请在发布记录查看结果。')
            })
          }}>{r.missed ? '确认补发' : '重新发布'}</button>}
          <RecordHistory key={[base,r.id,r.state,r.attempts,r.error].join('|')} base={base} target={r.id} />
          </td></tr>)}</tbody>
    </table>{!items.length && <p className="social-muted">暂无记录</p>}</div>}
    {section==='plans' && (planPage > 1 || nextPlanCursor) && <div className="social-form">
      <button disabled={busy || planPage <= 1} onClick={() => void act(() => turnPlanPage('previous'))}>上一页</button>
      <span>第 {planPage} 页</span>
      <button disabled={busy || !nextPlanCursor} onClick={() => void act(() => turnPlanPage('next'))}>下一页</button>
    </div>}
    {section==='records' && (recordPage > 1 || nextRecordCursor) && <div className="social-form">
      <button disabled={busy || recordPage <= 1} onClick={() => void act(() => turnRecordPage('previous'))}>上一页</button>
      <span>第 {recordPage} 页</span>
      <button disabled={busy || !nextRecordCursor} onClick={() => void act(() => turnRecordPage('next'))}>下一页</button>
    </div>}
    {section==='records' && manualTarget && <div role="dialog" aria-label="核实平台作品" className="social-form">
      <p>计划 · {String(items.find(item => item.id === manualTarget)?.name || '')}　账号 · {String(items.find(item => item.id === manualTarget)?.nickname || '')}
        {' · '}{String(items.find(item => item.id === manualTarget)?.external_id || '')}</p>
      <p>请先到{platformName(manualPlatform)}作品管理核对账号、内容、审核状态和可见范围。审核中的作品请暂时保留待核实。</p>
      {['kuaishou','xiaohongshu'].includes(manualPlatform) && (review?.target !== manualTarget ? <p role="status">正在读取原发布内容…</p>
        : review.error ? <p role="status">原发布内容读取失败，请关闭后重新打开核实。</p>
        : <div>
          <p>原发布文案</p><pre style={{whiteSpace:'pre-wrap'}}>{review.caption}</pre>
          {review.submittedAt && <p>开始准备时间 · {new Date(review.submittedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}</p>}
          {typeof review.url === 'string' && review.url.startsWith('/') && !review.url.startsWith('//') &&
            <video controls preload="metadata" src={review.url} aria-label="原发布视频"
              style={{width:'100%',maxWidth:360,maxHeight:240,objectFit:'contain',background:'#111'}} />}
          {(!review.url || !review.url.startsWith('/') || review.url.startsWith('//')) && <p>原视频暂不可预览，请按文案和时间核对。</p>}
        </div>)}
      <a href={managementLinks[manualPlatform]} target="_blank" rel="noopener noreferrer">打开{platformName(manualPlatform)}作品管理</a>
      <label>核实结果<select value={manualOutcome} onChange={e => { setManualOutcome(e.target.value); setManualConfirmed(false) }}>
        <option value="">请选择</option><option value="published">已公开发布</option><option value="not-published">确认未发布</option>
      </select></label>
      {manualOutcome==='published' && <label>作品链接（选填）<input value={manualURL} onChange={e => setManualURL(e.target.value)}
        placeholder={platformName(manualPlatform) + '作品链接'} /></label>}
      <label><input type="checkbox" checked={manualConfirmed} onChange={e => setManualConfirmed(e.target.checked)} />
        我已核对{platformName(manualPlatform)}账号、作品、审核状态及可见范围{manualOutcome === 'published' && '，确认公开可见'}</label>
      <button disabled={busy || !manualOutcome || !manualConfirmed ||
        (['kuaishou','xiaohongshu'].includes(manualPlatform) && (review?.target !== manualTarget || review.error === true))}
        onClick={() => void act(async () => {
          await post({action:manualPlatform === 'wechat' ? 'resolve-channels' : manualPlatform === 'douyin' ? 'resolve-douyin' : manualPlatform === 'youtube' ? 'resolve-youtube' : ['kuaishou','xiaohongshu'].includes(manualPlatform) ? 'resolve-domestic' : 'resolve-meta',id:manualTarget,outcome:manualOutcome,url:manualURL.trim(),confirmed:manualConfirmed})
          setManualTarget(''); await refresh(); setNotice('已保存人工核实结果。')
        })}>保存核实结果</button>
      <button disabled={busy} onClick={() => setManualTarget('')}>关闭</button>
    </div>}
  </div>
}
