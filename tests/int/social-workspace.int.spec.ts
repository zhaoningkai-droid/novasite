import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createElement } from 'react'
import { SocialWorkspace } from '@/platform/components/SocialWorkspace/SocialWorkspace'
import { VIDEO_CHUNK_BYTES } from '@/platform/storage/video-chunks'

afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); window.history.replaceState(null,'','/') })

function stubSocialFetch(handler:(...args:any[])=>any) {
  vi.stubGlobal('fetch', (...args:any[]) => {
    const options = args[1] as RequestInit | undefined
    if (options?.method === 'POST' && typeof options.body === 'string') {
      const body = JSON.parse(String(options.body))
      if (body.action === 'check-domestic-video' || body.action === 'check-platform-video')
        return Promise.resolve(Response.json({items:body.accountIds.map((id:string) => ({id,issue:null}))}))
    }
    return handler(...args)
  })
}

it('发布页展示国内服务阻碍和管理员处理提示',async () => {
  stubSocialFetch(vi.fn(async () => Response.json({items:[],integrityReady:true,worker:'offline',
    domesticServiceGuidance:['本地社媒执行服务未在线，请联系管理员启动服务。','抖音、视频号、快手、小红书的发送尚未启用，请联系管理员核对发布设置。']})))
  render(createElement(SocialWorkspace,{company:'test',section:'publish',canManage:true,canEdit:true}))
  await screen.findByText(/本地社媒执行服务未在线/)
  expect(screen.getByText(/抖音、视频号、快手、小红书的发送尚未启用/)).toBeTruthy()
})

it('加载期间不误报社媒数据尚未初始化',async () => {
  let finish!:() => void
  const pending=new Promise<void>(resolve => { finish=resolve })
  stubSocialFetch(vi.fn(async () => { await pending; return Response.json({items:[],integrityReady:true}) }))
  render(createElement(SocialWorkspace,{company:'test',section:'publish',canManage:true,canEdit:true}))
  expect(screen.getByText('正在加载社媒工作台。')).toBeTruthy()
  expect(screen.queryByText(/社媒数据暂不可用/)).toBeNull()
  await act(async () => { finish(); await pending })
  await waitFor(() => expect(screen.queryByText('正在加载社媒工作台。')).toBeNull())
})

it('账号连接状态与发布服务状态分开显示',async () => {
  stubSocialFetch(vi.fn(async () => Response.json({
    items:[
      {id:'dy',platform:'douyin',nickname:'抖音测试',external_id:'dy1',state:'connected',updated_at:'2026-12-18T01:00:00Z'},
      {id:'ks',platform:'kuaishou',nickname:'快手测试',external_id:'ks1',state:'connected'},
      {id:'pending',platform:'xiaohongshu',nickname:'待核实',state:'expired',identity_pending:true},
    ],douyinManualReady:false,domesticManualReady:true,
  })))
  render(createElement(SocialWorkspace,{company:'test',section:'accounts',canManage:true,canEdit:true}))
  const douyin=await screen.findByRole('row',{name:/抖音测试/})
  expect(within(douyin).getByText('已连接')).toBeTruthy()
  expect(within(douyin).getByText(/发布尚未启用/)).toBeTruthy()
  expect(within(douyin).getByText(/最近更新/)).toBeTruthy()
  const kuaishou=screen.getByRole('row',{name:/快手测试/})
  expect(within(kuaishou).getByText(/可发起发布/)).toBeTruthy()
  expect(within(screen.getByRole('row',{name:/待核实/})).queryByText(/可发起发布/)).toBeNull()
})

it('授权冲突后重新读取已保存的账号并关闭扫码弹窗',async () => {
  let connected=false
  stubSocialFetch(vi.fn(async (_url:string,options?:RequestInit) => {
    if (options?.method === 'POST') {
      connected=true
      return Response.json({message:'账号绑定已变更，请刷新后重试。'},{status:409})
    }
    return Response.json({items:connected ? [
      {id:'xhs',platform:'xiaohongshu',nickname:'King',external_id:'123',state:'connected'},
    ] : []})
  }))
  render(createElement(SocialWorkspace,{company:'test',section:'accounts',canManage:true,canEdit:true}))
  const row=await screen.findByRole('row',{name:/小红书/})
  fireEvent.click(within(row).getByRole('button',{name:'添加账号'}))
  fireEvent.click(screen.getByRole('button',{name:'打开授权浏览器'}))
  await screen.findByText(/King/)
  expect(screen.getByText('已连接')).toBeTruthy()
  expect(screen.queryByRole('dialog',{name:'账号授权'})).toBeNull()
})

it('切回账号页面时同步其他窗口保存的绑定',async () => {
  let connected=false
  stubSocialFetch(vi.fn(async () => Response.json({items:connected ? [
    {id:'xhs',platform:'xiaohongshu',nickname:'King',external_id:'123',state:'connected'},
  ] : []})))
  render(createElement(SocialWorkspace,{company:'test',section:'accounts',canManage:true,canEdit:true}))
  await screen.findByRole('row',{name:/小红书/})
  connected=true
  fireEvent(window,new Event('focus'))
  await screen.findByText(/King/)
})

it('国内待核实账号先展示身份，取消不保存，确认后重新核对',async () => {
  const posts:Record<string,unknown>[]=[]
  const confirm=vi.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  try {
    stubSocialFetch(vi.fn(async (_url:string,options?:RequestInit) => {
      if (options?.method==='POST') {
        const body=JSON.parse(String(options.body)); posts.push(body)
        return Response.json(body.action==='check-account'
          ? {identityPending:true,candidate:{nickname:'测试快手',externalId:'ks123'}} : {identityPending:false})
      }
      return Response.json({items:[{id:'account',platform:'kuaishou',state:'expired',identity_pending:true}]})
    }))
    render(createElement(SocialWorkspace,{company:'test',section:'accounts',canManage:true,canEdit:true}))
    fireEvent.click(await screen.findByRole('button',{name:'检查状态'}))
    await screen.findByText('身份尚未确认，原绑定已保留。')
    expect(posts.map(p=>p.action)).toEqual(['check-account'])
    fireEvent.click(screen.getByRole('button',{name:'检查状态'}))
    await screen.findByText('账号身份和授权检查通过。')
    expect(confirm.mock.calls[1][0]).toContain('测试快手')
    expect(confirm.mock.calls[1][0]).toContain('ks123')
    expect(posts[2]).toMatchObject({action:'confirm-domestic-identity',id:'account',platform:'kuaishou',externalId:'ks123'})
  } finally {confirm.mockRestore()}
})


it('从当前公司视频库搜索、翻页并登记所选视频',async () => {
  const requests:string[] = [], posts:unknown[] = []
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    requests.push(url)
    if (url.includes('/media?')) {
      const params = new URL(url,'http://localhost').searchParams
      return Response.json({docs:[{id:params.get('page')==='2'?42:41,filename:params.get('page')==='2'?'园林.mp4':'示例.mp4'}],
        hasNextPage:params.get('page')==='1'})
    }
    if (options?.method==='POST') {
      posts.push(JSON.parse(String(options.body)))
      return Response.json({id:'asset'})
    }
    return Response.json({items:url.includes('section=assets') && posts.length ?
      [{id:'asset',filename:'园林.mp4',url:'/api/media/file/园林.mp4'}] : [],integrityReady:true})
  }))
  render(createElement(SocialWorkspace,{company:'sample',section:'publish',canManage:true,canEdit:true}))
  fireEvent.click(await screen.findByRole('button',{name:'从公司视频库选择'}))
  await screen.findByRole('button',{name:'选择 · 示例.mp4'})
  fireEvent.change(screen.getByLabelText('搜索公司视频'),{target:{value:'园林'}})
  fireEvent.click(screen.getByRole('button',{name:'搜索视频'}))
  await waitFor(() => expect(requests.some(url=>url.includes('query=%E5%9B%AD%E6%9E%97'))).toBe(true))
  await waitFor(() => expect((screen.getByRole('button',{name:'下一页'}) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByRole('button',{name:'下一页'}))
  fireEvent.click(await screen.findByRole('button',{name:'选择 · 园林.mp4'}))
  await screen.findByText('已选择公司视频。')
  expect(posts).toEqual([{action:'register-asset',mediaId:42}])
  expect(requests.filter(url=>url.includes('/media?')).every(url=>url.startsWith('/api/workspace/sample/media?'))).toBe(true)
  expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('asset')
  expect(screen.getByLabelText('所选视频预览')).toBeTruthy()
})

it('公司视频登记失败时保留原选择并显示原因',async () => {
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    if (url.includes('/media?')) return Response.json({docs:[{id:9,filename:'未终审.mp4'}],hasNextPage:false})
    if (options?.method==='POST') return Response.json({message:'请从云剪成片中选择已终审的版本。'},{status:409})
    return Response.json({items:url.includes('section=assets')?[{id:'old',filename:'原视频.mp4'}]:[],integrityReady:true})
  }))
  render(createElement(SocialWorkspace,{company:'sample',section:'publish',canManage:true,canEdit:true}))
  await screen.findByText('原视频.mp4')
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'old'}})
  fireEvent.click(screen.getByRole('button',{name:'从公司视频库选择'}))
  fireEvent.click(await screen.findByRole('button',{name:'选择 · 未终审.mp4'}))
  await screen.findByText('请从云剪成片中选择已终审的版本。')
  expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('old')
})

it.each([false,true])('大视频分段上传，失败时停止登记 · 失败 %s',async fail => {
  const parts:FormData[] = [], actions:unknown[] = []
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    if (url.endsWith('/media')) {
      const form = options?.body as FormData
      parts.push(form)
      if (fail && parts.length === 2) return Response.json({message:'上传失败，请重试。'},{status:409})
      return parts.length === 1 ? Response.json({message:'视频分段已接收。'},{status:202})
        : Response.json({media:{id:42}},{status:201})
    }
    if (options?.method === 'POST') {
      actions.push(JSON.parse(String(options.body)))
      return Response.json({id:'asset'})
    }
    return Response.json({items:[],integrityReady:true})
  }))
  const {container} = render(createElement(SocialWorkspace,{company:'sample',section:'publish',canManage:true,canEdit:true}))
  const input = container.querySelector('input[type=file]') as HTMLInputElement
  await waitFor(() => expect(input.disabled).toBe(false))
  const file = new File([new Uint8Array(VIDEO_CHUNK_BYTES+1)],'园林.mp4',{type:'video/mp4'})
  fireEvent.change(input,{target:{files:[file]}})
  await screen.findByText(fail ? '上传失败，请重试。' : '视频已保存至当前公司素材。')
  expect(parts.map(p=>String(p.get('chunkIndex')))).toEqual(['0','1'])
  expect(parts.map(p=>(p.get('file') as File).size)).toEqual([VIDEO_CHUNK_BYTES,1])
  expect(parts.map(p=>p.get('alt'))).toEqual(['园林.mp4','园林.mp4'])
  expect(parts[0].get('videoUploadId')).toBe(parts[1].get('videoUploadId'))
  expect(actions).toEqual(fail ? [] : [{action:'register-asset',mediaId:42}])
})

it('发布计划页在执行完成后自动更新状态',async () => {
  vi.useFakeTimers()
  try {
    let completed = false
    const fetchMock = vi.fn(async (url:string) => Response.json({items:url.includes('section=plans') ?
      [{id:'plan',name:'模拟计划',state:completed?'completed':'enabled',immediate:true,
        publish_at:new Date().toISOString(),active_count:completed?0:1,running_count:completed?0:1,published_count:completed?1:0}] : []}))
    stubSocialFetch(fetchMock)
    await act(async () => { render(createElement(SocialWorkspace,{company:'sample',section:'plans',canManage:false,canEdit:true})) })
    expect(screen.getByText('已开启')).toBeTruthy()
    completed = true
    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(screen.getByText('已完成')).toBeTruthy()
  } finally { vi.useRealTimers() }
})
it('发布计划可以翻到较早记录并返回，刷新保留当前页',async () => {
  const urls:string[]=[]
  stubSocialFetch(vi.fn(async (url:string) => {
    urls.push(url)
    const params=new URL(url,'http://localhost').searchParams
    if (params.get('section') !== 'plans') return Response.json({items:[]})
    return Response.json(params.has('cursor')
      ? {items:[{id:'old',name:'较早计划',state:'completed',publish_at:'2026-01-01T00:00:00Z'}],nextCursor:null}
      : {items:[{id:'new',name:'最新计划',state:'completed',publish_at:'2026-12-01T00:00:00Z'}],nextCursor:'older-page'})
  }))
  render(createElement(SocialWorkspace,{company:'test',section:'plans',canManage:true,canEdit:true}))
  await screen.findByText('最新计划')
  fireEvent.click(screen.getByRole('button',{name:'下一页'}))
  await screen.findByText('较早计划')
  expect(screen.getByText('第 2 页')).toBeTruthy()
  expect(urls.some(url=>url.includes('cursor=older-page'))).toBe(true)
  fireEvent.click(screen.getByRole('button',{name:'上一页'}))
  await screen.findByText('最新计划')
  expect(screen.getByText('第 1 页')).toBeTruthy()
})
it('发布记录翻页保留筛选，重新筛选回到第一页',async () => {
  const requests:URL[]=[]
  stubSocialFetch(vi.fn(async (url:string) => {
    const parsed=new URL(url,'http://localhost')
    if (parsed.searchParams.get('section') !== 'records') return Response.json({items:[]})
    requests.push(parsed)
    const older=parsed.searchParams.has('cursor')
    return Response.json({items:[{id:older?'old':'new',name:older?'较早记录':'最新记录',platform:'kuaishou',
      state:'published',next_at:'2026-12-18T01:00:00Z'}],nextCursor:older?null:'older-records'})
  }))
  render(createElement(SocialWorkspace,{company:'test',section:'records',canManage:false,canEdit:false}))
  await screen.findByText('最新记录')
  fireEvent.change(screen.getByLabelText('平台'),{target:{value:'kuaishou'}})
  fireEvent.click(screen.getByRole('button',{name:'筛选记录'}))
  await waitFor(()=>expect(requests.at(-1)?.searchParams.get('platform')).toBe('kuaishou'))
  fireEvent.click(screen.getByRole('button',{name:'下一页'}))
  await screen.findByText('较早记录')
  expect(requests.at(-1)?.searchParams.get('platform')).toBe('kuaishou')
  expect(requests.at(-1)?.searchParams.get('cursor')).toBe('older-records')
  fireEvent.change(screen.getByLabelText('状态'),{target:{value:'published'}})
  fireEvent.click(screen.getByRole('button',{name:'筛选记录'}))
  await screen.findByText('最新记录')
  expect(requests.at(-1)?.searchParams.get('cursor')).toBeNull()
  expect(requests.at(-1)?.searchParams.get('state')).toBe('published')
  expect(screen.getByText('第 1 页')).toBeTruthy()
})
it('记录计划筛选可加载更多并保留链接指定计划',async () => {
  window.history.replaceState(null,'','/?plan=old')
  stubSocialFetch(vi.fn(async (url:string) => {
    const params=new URL(url,'http://localhost').searchParams
    if (params.get('section') !== 'record-plans') return Response.json({items:[]})
    if (params.has('cursor')) return Response.json({items:[{id:'middle',name:'中间计划'},{id:'old',name:'旧计划'}]})
    expect(params.get('selected')).toBe('old')
    return Response.json({items:[{id:'old',name:'旧计划'},{id:'new',name:'新计划'}],nextCursor:'more'})
  }))
  render(createElement(SocialWorkspace,{company:'test',section:'records',canManage:false,canEdit:false}))
  await screen.findByRole('option',{name:'旧计划'})
  expect((screen.getByLabelText('计划') as HTMLSelectElement).value).toBe('old')
  fireEvent.click(screen.getByRole('button',{name:'加载更多计划'}))
  await screen.findByRole('option',{name:'中间计划'})
  expect(screen.getAllByRole('option',{name:'旧计划'})).toHaveLength(1)
  expect(screen.queryByRole('button',{name:'加载更多计划'})).toBeNull()
})
describe('社媒发布页面', () => {
  it('提交回执丢失时找回原计划，刷新后禁止重复创建',async () => {
    let created = false
    const posts:unknown[] = []
    stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
      if (options?.method === 'POST') {
        posts.push(JSON.parse(String(options.body))); created = true
        throw new Error('网络连接中断')
      }
      const params = new URL(url,'http://localhost').searchParams
      if (params.get('section') === 'submission-status') return Response.json({plan:created ? {id:'plan-id',name:'原计划'} : null})
      const items = params.get('section') === 'accounts' ? [{id:'account',platform:'douyin',state:'connected',external_id:'douyin-test-123'}]
        : params.get('section') === 'assets' ? [{id:'asset',filename:'video.mp4'}] : []
      return Response.json({items,integrityReady:true})
    }))
    const view = render(createElement(SocialWorkspace,{company:'test',section:'publish',canManage:true,canEdit:true}))
    await waitFor(() => expect((screen.getByLabelText('抖音') as HTMLInputElement).disabled).toBe(false))
    fireEvent.change(screen.getByPlaceholderText('输入计划名称'),{target:{value:'原计划'}})
    fireEvent.change(screen.getByPlaceholderText('填写文案，话题标签直接写在文案内'),{target:{value:'正文'}})
    fireEvent.change(screen.getByRole('combobox'),{target:{value:'asset'}})
    fireEvent.click(screen.getByLabelText('抖音'))
    fireEvent.click(screen.getByText('保存并排队'))
    await screen.findByText(/上次计划 · 原计划/)
    expect(posts).toHaveLength(1)
    expect((screen.getByText('保存并排队') as HTMLButtonElement).disabled).toBe(true)
    view.unmount()
    render(createElement(SocialWorkspace,{company:'test',section:'publish',canManage:true,canEdit:true}))
    await screen.findByText(/上次计划 · 原计划/)
    expect(posts).toHaveLength(1)
    fireEvent.click(screen.getByRole('button',{name:'开始新计划'}))
    expect(sessionStorage.getItem('novasite-social-submission:test')).toBeNull()
  })
  it('只允许选择已连接账号并提交同一份文案', async () => {
    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === 'POST') return new Response(JSON.stringify({id:'plan'}),{status:201})
      const section = url.split('section=')[1]
      const items = section === 'accounts' ? [{id:'account',platform:'douyin',state:'connected',external_id:'douyin-test-123'}]
        : section === 'assets' ? [{id:'asset',filename:'video.mp4'}] : []
      return new Response(JSON.stringify({items,integrityReady:true}),{status:200})
    })
    stubSocialFetch(fetchMock)
    render(createElement(SocialWorkspace,{company:'test',section:'publish',canManage:true,canEdit:true}))
    await waitFor(() => expect((screen.getByLabelText('抖音') as HTMLInputElement).disabled).toBe(false))
    expect((screen.getByLabelText('视频号') as HTMLInputElement).disabled).toBe(true)
    fireEvent.change(screen.getByPlaceholderText('输入计划名称'),{target:{value:'工厂宣传'}})
    fireEvent.change(screen.getByPlaceholderText('填写文案，话题标签直接写在文案内'),{target:{value:'正文 #工厂'}})
    fireEvent.change(screen.getByRole('combobox'),{target:{value:'asset'}})
    fireEvent.click(screen.getByLabelText('抖音'))
    fireEvent.click(screen.getByText('保存并排队'))
    await waitFor(() => expect(fetchMock.mock.calls.some(([,o]) => o?.method === 'POST')).toBe(true))
    const call = fetchMock.mock.calls.find(([,o]) => o?.method === 'POST')!
    expect(JSON.parse(String(call[1]?.body))).toMatchObject({name:'工厂宣传',caption:'正文 #工厂',assetId:'asset',accountIds:['account'],enabled:true})
  })
  it('从云剪带入不在最近列表内的已审批成片，确认发布前不写入计划',async () => {
    window.history.replaceState(null,'','/?project=clip-id')
    const fetchMock = vi.fn(async (url:string,options?:RequestInit) => {
      if (options?.method === 'POST') {
        const body = JSON.parse(String(options.body))
        return Response.json({id:body.action === 'register-asset' ? 'asset-id' : 'plan-id'})
      }
      const params = new URL(url,'http://localhost').searchParams
      const section = params.get('section')
      const items = section === 'accounts' ? [{id:'account',platform:'douyin',state:'connected',external_id:'douyin-test-123'}]
        : section === 'clips' && params.get('project') === 'clip-id'
          ? [{id:'clip-id',media_id:42,approved_revision:5,short_title:'审核成片',url:'/api/media/file/clip.mp4'}] : []
      return Response.json({items,integrityReady:true})
    })
    stubSocialFetch(fetchMock)
    render(createElement(SocialWorkspace,{company:'test',section:'publish',canManage:true,canEdit:true}))
    await screen.findByText('已选择云剪成片 · 审核成片')
    expect(fetchMock.mock.calls.some(([url]) => url.includes('project=clip-id'))).toBe(true)
    expect(fetchMock.mock.calls.some(([,o]) => o?.method === 'POST')).toBe(false)
    fireEvent.change(screen.getByPlaceholderText('输入计划名称'),{target:{value:'计划'}})
    fireEvent.change(screen.getByPlaceholderText('填写文案，话题标签直接写在文案内'),{target:{value:'正文'}})
    fireEvent.click(screen.getByLabelText('抖音'))
    fireEvent.click(screen.getByText('保存并排队'))
    await waitFor(() => expect(fetchMock.mock.calls.filter(([,o]) => o?.method === 'POST')).toHaveLength(2))
    const bodies = fetchMock.mock.calls.filter(([,o]) => o?.method === 'POST').map(([,o]) => JSON.parse(String(o?.body)))
    expect(bodies[0]).toMatchObject({action:'register-asset',projectId:'clip-id',mediaId:42,approvedRevision:5})
    expect(bodies[1]).toMatchObject({action:'create-plan',assetId:'asset-id',immediate:true})
  })
  it('云剪链接的成片不可访问时提示重新选片，不自动选其他视频',async () => {
    window.history.replaceState(null,'','/?project=unavailable')
    const fetchMock = vi.fn(async (url:string,_options?:RequestInit) => {
      const params = new URL(url,'http://localhost').searchParams
      if (params.get('project') === 'unavailable') return Response.json({message:'云剪项目编号无效。'},{status:422})
      return Response.json({items:params.get('section') === 'clips'
        ? [{id:'other',media_id:12,approved_revision:1,short_title:'其他成片'}] : [],integrityReady:true})
    })
    stubSocialFetch(fetchMock)
    render(createElement(SocialWorkspace,{company:'test',section:'publish',canManage:true,canEdit:true}))
    await screen.findByText('此云剪成片不可用，请选择当前公司已终审的成片或上传视频。')
    expect(screen.queryByText(/已选择云剪成片/)).toBeNull()
    expect(fetchMock.mock.calls.every(([,options]) => options?.method !== 'POST')).toBe(true)
  })
  it('缺少视频版本校验时禁止创建计划', async () => {
    stubSocialFetch(vi.fn(async () => new Response(JSON.stringify({items:[],integrityReady:false}),{status:200})))
    render(createElement(SocialWorkspace,{company:'test',section:'publish',canManage:true,canEdit:true}))
    await screen.findByText('视频版本校验尚未初始化，暂不能创建发布计划。')
    expect((screen.getByText('保存并排队') as HTMLButtonElement).disabled).toBe(true)
  })
  it('数据未初始化时禁止发布', async () => {
    stubSocialFetch(vi.fn(async () => new Response(JSON.stringify({message:'社媒数据尚未初始化'}),{status:503})))
    render(createElement(SocialWorkspace,{company:'test',section:'publish',canManage:true,canEdit:true}))
    await screen.findByText('社媒数据尚未初始化')
    expect((screen.getByText('保存并排队') as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('抖音账号管理', () => {
  it('管理员检查失效后可对原账号重新授权',async () => {
    let state = 'connected'
    const actions:string[] = []
    stubSocialFetch(vi.fn(async (_url:string,options?:RequestInit) => {
      if (options?.method === 'POST') {
        const body = JSON.parse(String(options.body))
        expect(body.id).toBe('bound-account')
        actions.push(body.action)
        if (body.action === 'check-account') {
          state='expired'
          return Response.json({message:'登录已失效，请重新授权。'},{status:409})
        }
        state='connected'
        return Response.json({ok:true,identityPending:false})
      }
      return Response.json({items:[{id:'bound-account',nickname:'模拟主页',platform:'douyin',state}]})
    }))
    render(createElement(SocialWorkspace,{company:'test',section:'accounts',canManage:true,canEdit:true}))
    fireEvent.click(await screen.findByText('检查状态'))
    await screen.findByText('登录已失效，请重新授权。')
    expect(screen.getByText('登录失效')).toBeTruthy()
    fireEvent.click(screen.getByText('重新授权'))
    await screen.findByText(/请使用原抖音号/)
    fireEvent.click(screen.getByText('打开授权浏览器'))
    await screen.findByText('账号身份已核实，授权已保存。')
    expect(screen.getByText('已连接')).toBeTruthy()
    expect(actions).toEqual(['check-account','connect-sau'])
  })
  it('只读角色无法触发授权、检查或解绑',async () => {
    stubSocialFetch(vi.fn(async () => Response.json({items:[
      {id:'bound-account',nickname:'模拟主页',platform:'douyin',state:'connected'}]})))
    render(createElement(SocialWorkspace,{company:'test',section:'accounts',canManage:false,canEdit:false}))
    await screen.findByText('模拟主页')
    expect(screen.queryByText(/检查状态|重新授权|解绑/)).toBeNull()
  })
})

describe('视频号检查状态',() => {
  it('登录有效不代表身份通过，保持待核实',async () => {
    const actions:string[] = []
    stubSocialFetch(vi.fn(async (_url:string,options?:RequestInit) => {
      if (options?.method === 'POST') {
        actions.push(JSON.parse(String(options.body)).action)
        return Response.json({ok:true,identityPending:true})
      }
      return Response.json({items:[{id:'pending',nickname:'示例视频号',platform:'wechat',state:'expired',identity_pending:true}]})
    }))
    render(createElement(SocialWorkspace,{company:'test',section:'accounts',canManage:true,canEdit:true}))
    fireEvent.click(await screen.findByText('检查状态'))
    await screen.findByText('视频号已登录，身份待核实，暂不能发布。')
    expect(screen.getByText('待核实身份')).toBeTruthy()
    expect(actions).toEqual(['check-account'])
  })
})

describe('发布方式和计划记录联动',() => {
  it.each([
    [true,true,'保存并排队'],[false,true,'保存定时计划'],
    [true,false,'保存计划'],[false,false,'保存计划'],
  ] as const)('立即 %s 开启 %s',async (immediate,enabled,label) => {
    const posts:Record<string,unknown>[]=[]
    stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
      if (options?.method==='POST') {
        posts.push(JSON.parse(String(options.body)))
        return Response.json({id:'plan'})
      }
      const items=url.includes('section=accounts')?[{id:'account',platform:'douyin',state:'connected',external_id:'douyin-test-123'}]
        : url.includes('section=assets')?[{id:'asset',filename:'sample.mp4'}]:[]
      return Response.json({items,integrityReady:true,worker:'offline'})
    }))
    render(createElement(SocialWorkspace,{company:'sample',section:'publish',canManage:true,canEdit:true}))
    await screen.findByText('sample.mp4')
    fireEvent.click(screen.getByLabelText('抖音'))
    fireEvent.change(screen.getByRole('combobox'),{target:{value:'asset'}})
    fireEvent.change(screen.getByPlaceholderText('输入计划名称'),{target:{value:'模拟发布'}})
    fireEvent.change(screen.getByLabelText('发布文案'),{target:{value:'第一行\n正文 #话题'}})
    expect(screen.getByText('抖音标题预览 · 第一行')).toBeTruthy()
    if (!immediate) {
      fireEvent.click(screen.getByLabelText('定时发布'))
      fireEvent.change(screen.getByLabelText('定时发布时间（北京时间）'),{target:{value:'2099-05-01T09:30'}})
    }
    if (!enabled) fireEvent.click(screen.getByLabelText('暂不开启'))
    fireEvent.click(screen.getByRole('button',{name:label}))
    await screen.findByText(enabled?'计划已保存，未检测到发布服务，尚未发布。':'计划已保存，暂未开启。')
    const records = screen.queryByRole('link',{name:'查看本次发布记录'})
    if (enabled && immediate) expect(records?.getAttribute('href')).toBe('/workspace/sample/social/records?plan=plan')
    else expect(records).toBeNull()
    expect(posts).toHaveLength(1)
    expect(posts[0]).toMatchObject({immediate,enabled,caption:'第一行\n正文 #话题'})
    if (!immediate) expect(posts[0].publishAt).toBe('2099-05-01T01:30:00.000Z')
  })
  it('查看记录只请求链接指定的计划',async () => {
    window.history.replaceState(null,'','/?plan=one')
    const requests:string[]=[]
    stubSocialFetch(vi.fn(async (url:string) => {
      requests.push(url)
      return Response.json({items:url.includes('section=record-plans')?[{id:'one',name:'指定计划'}]:[]})
    }))
    render(createElement(SocialWorkspace,{company:'sample',section:'records',canManage:false,canEdit:false}))
    await screen.findByText('指定计划')
    expect((screen.getByLabelText('计划') as HTMLSelectElement).value).toBe('one')
    expect(requests.filter(x=>x.includes('section=records'))).toEqual(['/api/workspace/sample/social?plan=one&section=records'])
  })
})

describe('错过定时的人工补发', () => {
  it('只允许补发可用目标，取消不提交，确认后仅发送对应编号',async () => {
    const requests:unknown[]=[]
    stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
      if (options?.method==='POST') {
        requests.push(JSON.parse(String(options.body)))
        return Response.json({ok:true})
      }
      const items = url.includes('section=records') ? ['eligible','deleted'].map(id=>({
        id,name:'模拟计划',platform:'douyin',nickname:'示例',next_at:'2026-01-01T00:00:00Z',
        state:'failed',missed:true,can_retry:id==='eligible',
      })) : []
      return Response.json({items,douyinManualReady:true})
    }))
    const confirm=vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
    vi.stubGlobal('confirm',confirm)
    render(createElement(SocialWorkspace,{company:'sample',section:'records',canManage:false,canEdit:true}))
    const retry=await screen.findByRole('button',{name:'确认补发'})
    expect(screen.getAllByText('已错过，等待补发')).toHaveLength(2)
    fireEvent.click(retry)
    expect(requests).toHaveLength(0)
    fireEvent.click(retry)
    await screen.findByText('已加入补发队列。请在发布记录查看结果。')
    expect(requests).toEqual([{action:'retry-douyin',id:'eligible',confirmed:true}])
  })
})

describe('单条发布处理历史', () => {
  it('只读用户展开指定目标后才请求历史，不触发补发或核实',async () => {
    const requests:string[]=[]
    stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
      requests.push((options?.method || 'GET')+' '+url)
      const items = url.includes('section=records') ?
        [{id:'one',name:'示例',platform:'douyin',state:'failed',can_retry:true,next_at:'2026-12-16T01:30:00Z'}]
        : url.includes('section=history') ?
        [{id:'4',created_at:'2026-12-16T01:30:00Z',label:'未点击发布，失败步骤：选择自主声明'}] : []
      return Response.json({items})
    }))
    render(createElement(SocialWorkspace,{company:'sample',section:'records',canManage:false,canEdit:false}))
    const summary=await screen.findByText('处理历史')
    expect(requests.some(x=>x.includes('section=history'))).toBe(false)
    fireEvent.click(summary)
    const event=await screen.findByText(/未点击发布，失败步骤：选择自主声明/)
    expect(event.textContent).toContain('09:30:00')
    expect(requests.filter(x=>x.includes('section=history'))).toEqual(['GET /api/workspace/sample/social?section=history&target=one'])
    expect(requests.every(x=>x.startsWith('GET '))).toBe(true)
    expect(screen.queryByRole('button',{name:'重新发布'})).toBeNull()
  })
})

describe('抖音辅助验证状态', () => {
  it('在执行中只读刷新，出现验证提示后等待最终结果，待核实后停止刷新',async () => {
    let count=0
    const requests:string[]=[]
    stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
      requests.push(options?.method || 'GET')
      if (!url.includes('section=records')) return Response.json({items:[]})
      count++
      return Response.json({items:[{id:'target',platform:'douyin',name:'辅助发布',state:count<3?'running':'unknown',
        next_at:'2026-12-16T01:30:00Z',error:count===2?'等待本人在抖音窗口完成安全验证':null}]})
    }))
    const {act}=await import('@testing-library/react')
    vi.useFakeTimers()
    try {
      await act(async () => {render(createElement(SocialWorkspace,{company:'sample',section:'records',canEdit:false,canManage:false}))})
      await act(async () => {await vi.advanceTimersByTimeAsync(5000)})
      expect(screen.getByText('等待本人在抖音窗口完成安全验证')).toBeTruthy()
      await act(async () => {await vi.advanceTimersByTimeAsync(5000)})
      expect(screen.getByText('发布中 · 待核实',{selector:'td'})).toBeTruthy()
      await act(async () => {await vi.advanceTimersByTimeAsync(20000)})
      expect(count).toBe(3)
      expect(requests.every(method=>method==='GET')).toBe(true)
    } finally { vi.useRealTimers() }
  })
})


it('身份待核实及未接入平台不能选择发布',async () => {
  stubSocialFetch(vi.fn(async (url:string) => Response.json({integrityReady:true,items:
    url.includes('section=accounts') ? [
      {id:'pending',platform:'instagram',state:'connected',identity_pending:true},
      {id:'wechat',platform:'wechat',state:'connected',identity_pending:true},
      {id:'other',platform:'kuaishou',state:'connected',identity_pending:true},
    ] : []})))
  render(createElement(SocialWorkspace,{company:'test',section:'publish',canManage:true,canEdit:true}))
  await screen.findByText(/快手、小红书使用辅助发布/)
  for (const label of ['Instagram','视频号','快手'])
    expect((screen.getByLabelText(label) as HTMLInputElement).disabled).toBe(true)
})

it('显示选中目标账号的公开编号，隐藏待核实占位符',async () => {
  stubSocialFetch(vi.fn(async (url:string) => Response.json({integrityReady:true,items:
    url.includes('section=accounts') ? [{id:'a',platform:'douyin',state:'connected',nickname:'工厂',external_id:'123456'}] : []})))
  render(createElement(SocialWorkspace,{company:'test',section:'publish',canManage:true,canEdit:true}))
  await waitFor(() => expect((screen.getByLabelText('抖音') as HTMLInputElement).disabled).toBe(false))
  fireEvent.click(screen.getByLabelText('抖音'))
  expect(screen.getByText(/发布目标 · 工厂 · 123456/)).toBeTruthy()
})

it('待核实抖音提供作品管理入口且打开核实不提交',async () => {
  const fetchMock=vi.fn(async (url:string) => Response.json({items:url.includes('section=records') ?
    [{id:'target',name:'园林',platform:'douyin',state:'unknown',next_at:'2026-12-16T01:30:00Z'}] : []}))
  stubSocialFetch(fetchMock)
  render(createElement(SocialWorkspace,{company:'test',section:'records',canManage:true,canEdit:true}))
  fireEvent.click(await screen.findByRole('button',{name:'人工核实'}))
  expect(screen.getByRole('link',{name:'打开抖音作品管理'}).getAttribute('href'))
    .toBe('https://creator.douyin.com/creator-micro/content/manage')
  expect((screen.getByRole('button',{name:'保存核实结果'}) as HTMLButtonElement).disabled).toBe(true)
  expect(fetchMock.mock.calls.every(([,options])=>!options || !(options as RequestInit).method)).toBe(true)
})

it('核对已发布作品后可不填链接保存',async () => {
  const fetchMock=vi.fn(async (url:string,options?:RequestInit) => options?.method==='POST'
    ? Response.json({ok:true})
    : Response.json({items:url.includes('section=records')
      ? [{id:'target',name:'园林',platform:'douyin',state:'unknown',next_at:'2026-12-16T01:30:00Z'}] : []}))
  stubSocialFetch(fetchMock)
  render(createElement(SocialWorkspace,{company:'test',section:'records',canManage:true,canEdit:true}))
  fireEvent.click(await screen.findByRole('button',{name:'人工核实'}))
  fireEvent.change(screen.getByRole('combobox',{name:'核实结果'}),{target:{value:'published'}})
  fireEvent.click(screen.getByRole('checkbox',{name:/我已核对抖音账号、作品、审核状态及可见范围/}))
  fireEvent.click(screen.getByRole('button',{name:'保存核实结果'}))
  await waitFor(() => expect(fetchMock.mock.calls.some(([,o])=>o?.method==='POST')).toBe(true))
  const request=fetchMock.mock.calls.find(([,o])=>o?.method==='POST')!
  expect(JSON.parse(String(request[1]?.body))).toMatchObject({action:'resolve-douyin',outcome:'published',url:'',confirmed:true})
})

it('区分人工确认、平台成功、计划已关闭和逾期未执行，不对旧计划发起操作',async () => {
  const rows = [
    {state:'published',manually_confirmed:true}, {state:'published'},
    {state:'waiting',overdue:true,attempts:0}, {state:'waiting',overdue:true,attempts:1},
    {state:'waiting',paused:true},
  ].map((row,index)=>({...row,id:String(index),platform:'douyin',name:'样例'+index,next_at:'2026-01-01T00:00:00Z'}))
  const requests:string[]=[]
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    requests.push(options?.method || 'GET')
    return Response.json({items:url.includes('section=records') ? rows : []})
  }))
  const {act}=await import('@testing-library/react')
  vi.useFakeTimers()
  try {
    await act(async()=>{render(createElement(SocialWorkspace,{company:'test',section:'records',canManage:true,canEdit:true}))})
    for (const label of ['发布成功 · 人工确认','发布成功','已超时 · 未执行','已错过重试时间','计划已关闭'])
      expect(screen.getByText(label,{selector:'td'})).toBeTruthy()
    expect(screen.queryByRole('button',{name:/补发|重新发布/})).toBeNull()
    const count=requests.length
    await act(async()=>{await vi.advanceTimersByTimeAsync(15000)})
    expect(requests).toHaveLength(count)
    expect(requests.every(method=>method==='GET')).toBe(true)
  } finally { vi.useRealTimers() }
})

describe('视频号草稿入口检查', () => {
  it('仅检查当前公司绑定的账号并展示结果',async () => {
    const actions:unknown[] = []
    stubSocialFetch(vi.fn(async (_url:string,options?:RequestInit) => {
      if (options?.method === 'POST') {
        actions.push(JSON.parse(String(options.body)))
        return Response.json({state:'ready',reason:'已找到视频上传、描述和保存草稿入口；尚未上传或保存'})
      }
      return Response.json({items:[{id:'wechat-account',nickname:'模拟视频号',platform:'wechat',state:'connected'}]})
    }))
    render(createElement(SocialWorkspace,{company:'test',section:'accounts',canManage:true,canEdit:true}))
    fireEvent.click(await screen.findByText('检查草稿入口'))
    await screen.findByText(/已找到视频上传、描述和保存草稿入口/)
    expect(actions).toEqual([{action:'check-channels-draft',id:'wechat-account'}])
  })
})

it('Instagram 已绑定但视频传输未配置时禁止选择',async () => {
  stubSocialFetch(vi.fn(async (url:string) => Response.json({integrityReady:true,instagramMediaConfigured:false,
    items:url.includes('section=accounts') ? [{id:'ig',platform:'instagram',state:'connected'}] : []})))
  render(createElement(SocialWorkspace,{company:'test',section:'publish',canManage:true,canEdit:true}))
  await screen.findByText(/Instagram 视频传输尚未配置/)
  expect((screen.getByLabelText('Instagram') as HTMLInputElement).disabled).toBe(true)
})

it('只读人员仅加载发布记录与计划筛选项',async () => {
  const requests:string[] = []
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    requests.push(url)
    expect(options?.method || 'GET').toBe('GET')
    const section = new URL(url,'https://example.test').searchParams.get('section')
    return Response.json({items:section === 'records' ? [
      {id:'record',name:'测试计划',platform:'douyin',state:'published',next_at:'2026-12-17T00:00:00Z'},
    ] : section === 'record-plans' ? [{id:'plan',name:'测试计划'}] : []})
  }))
  render(createElement(SocialWorkspace,{company:'test',section:'records',canManage:false,canEdit:false}))
  await screen.findByText('发布成功')
  expect(requests.every(url => /section=(records|record-plans)/.test(url))).toBe(true)
  expect(screen.queryByText('重新发布')).toBeNull()
  expect(screen.queryByText('人工核实')).toBeNull()
})

it('Facebook 和 Instagram 公开发布前展示目标和文案，取消后不提交',async () => {
  const posts:Record<string,unknown>[] = []
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    if (options?.method === 'POST') {
      posts.push(JSON.parse(String(options.body)))
      return Response.json({id:'plan'})
    }
    const items = url.includes('section=accounts') ? [
      {id:'fb',platform:'facebook',nickname:'主页',external_id:'123',state:'connected'},
      {id:'ig',platform:'instagram',nickname:'专业账号',external_id:'456',state:'connected'},
    ] : url.includes('section=assets') ? [{id:'asset',filename:'sample.mp4'}] : []
    return Response.json({items,integrityReady:true,instagramMediaConfigured:true,metaManualReady:true,worker:'manual'})
  }))
  const confirm = vi.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  render(createElement(SocialWorkspace,{company:'sample',section:'publish',canManage:true,canEdit:true}))
  await screen.findByText('sample.mp4')
  fireEvent.click(screen.getByLabelText('Facebook'))
  fireEvent.click(screen.getByLabelText('Instagram'))
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'asset'}})
  fireEvent.change(screen.getByPlaceholderText('输入计划名称'),{target:{value:'测试'}})
  fireEvent.change(screen.getByLabelText('发布文案'),{target:{value:'正文 #话题'}})
  fireEvent.click(screen.getByText('确认并发布'))
  await waitFor(() => expect(confirm).toHaveBeenCalled())
  expect(posts).toHaveLength(0)
  expect(confirm.mock.calls[0][0]).toMatch(/主页.*123.*专业账号.*456/s)
  expect(confirm.mock.calls[0][0]).toContain('正文 #话题')
  await waitFor(() => expect((screen.getByText('确认并发布') as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByText('确认并发布'))
  await screen.findByText('已确认本次发布安排，请在发布记录查看各平台结果。')
  expect(posts[0]).toMatchObject({confirmedMeta:true,accountIds:['fb','ig'],caption:'正文 #话题'})
  confirm.mockRestore()
})

it('视频号发布确认包含账号、素材和文案',async () => {
  const posts:Record<string,unknown>[] = []
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    if (options?.method === 'POST') {
      posts.push(JSON.parse(String(options.body))); return Response.json({id:'plan'})
    }
    const items = url.includes('section=accounts') ? [{id:'wx',platform:'wechat',nickname:'测试视频号',external_id:'channel123',state:'connected'}]
      : url.includes('section=assets') ? [{id:'asset',filename:'sample.mp4'}] : []
    return Response.json({items,integrityReady:true,channelsManualReady:true})
  }))
  const confirm = vi.spyOn(window,'confirm').mockReturnValue(true)
  render(createElement(SocialWorkspace,{company:'sample',section:'publish',canManage:true,canEdit:true}))
  await screen.findByText('sample.mp4')
  fireEvent.click(screen.getByLabelText('视频号'))
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'asset'}})
  fireEvent.change(screen.getByPlaceholderText('输入计划名称'),{target:{value:'测试'}})
  fireEvent.change(screen.getByLabelText('发布文案'),{target:{value:'江南园林介绍视频\n#砖雕'}})
  fireEvent.click(screen.getByText('确认并发布'))
  await screen.findByText('已确认本次发布安排，请在发布记录查看各平台结果。')
  expect(confirm.mock.calls[0][0]).toMatch(/视频号.*channel123.*sample.mp4.*江南园林介绍视频/s)
  expect(posts[0]).toMatchObject({confirmedChannels:true,accountIds:['wx']})
  confirm.mockRestore()
})

it('混合平台只确认已就绪的账号并提示其余目标',async () => {
  const posts:Record<string,unknown>[] = []
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    if (options?.method === 'POST') {
      posts.push(JSON.parse(String(options.body))); return Response.json({id:'plan'})
    }
    const items = url.includes('section=accounts') ? [
      {id:'dy',platform:'douyin',nickname:'抖音账号',external_id:'dy123',state:'connected'},
      {id:'fb',platform:'facebook',nickname:'主页',external_id:'123',state:'connected'},
      {id:'wx',platform:'wechat',nickname:'视频号',external_id:'wx123',state:'connected'},
    ] : url.includes('section=assets') ? [{id:'asset',filename:'sample.mp4'}] : []
    return Response.json({items,integrityReady:true,douyinManualReady:true,metaManualReady:true,channelsManualReady:false})
  }))
  const confirm = vi.spyOn(window,'confirm').mockReturnValue(true)
  render(createElement(SocialWorkspace,{company:'sample',section:'publish',canManage:true,canEdit:true}))
  await screen.findByText('sample.mp4')
  for (const label of ['抖音','Facebook','视频号']) fireEvent.click(screen.getByLabelText(label))
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'asset'}})
  fireEvent.change(screen.getByPlaceholderText('输入计划名称'),{target:{value:'测试'}})
  fireEvent.change(screen.getByLabelText('发布文案'),{target:{value:'江南园林介绍视频'}})
  fireEvent.click(screen.getByText('确认并发布'))
  await screen.findByText(/待确认平台：视频号/)
  expect(confirm.mock.calls[0][0]).toMatch(/主页.*抖音账号.*视频号/s)
  expect(posts[0]).toMatchObject({confirmedDouyin:true,confirmedMeta:true,confirmedChannels:false})
  confirm.mockRestore()
})

it('视频号待核实身份取消确认不会绑定',async () => {
  const actions:string[] = []
  stubSocialFetch(vi.fn(async (_url:string,options?:RequestInit) => {
    if (options?.method === 'POST') {
      actions.push(JSON.parse(String(options.body)).action)
      return Response.json({identityPending:true,candidate:{nickname:'测试主页',externalId:'channel123'}})
    }
    return Response.json({items:[{id:'pending',nickname:'示例视频号',platform:'wechat',state:'expired',identity_pending:true}]})
  }))
  const confirm = vi.spyOn(window,'confirm').mockReturnValue(false)
  render(createElement(SocialWorkspace,{company:'test',section:'accounts',canManage:true,canEdit:true}))
  fireEvent.click(await screen.findByText('检查状态'))
  await screen.findByText('身份尚未确认，原绑定已保留。')
  expect(confirm.mock.calls[0][0]).toMatch(/测试主页.*channel123/s)
  expect(actions).toEqual(['check-account'])
  confirm.mockRestore()
})

it('Facebook AI 视频提示 Reels 要求并传递声明',async () => {
  const posts:unknown[] = []
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    if (options?.method === 'POST') { posts.push(JSON.parse(String(options.body))); return Response.json({id:'plan'}) }
    const items = url.includes('section=accounts') ? [{id:'fb',platform:'facebook',external_id:'123',state:'connected'}]
      : url.includes('section=assets') ? [{id:'asset',filename:'sample.mp4'}] : []
    return Response.json({items,integrityReady:true,metaManualReady:true})
  }))
  render(createElement(SocialWorkspace,{company:'sample',section:'publish',canManage:true,canEdit:true}))
  await screen.findByText('sample.mp4')
  const confirm = vi.spyOn(window,'confirm').mockReturnValue(true)
  fireEvent.click(screen.getByLabelText('Facebook'))
  fireEvent.click(screen.getByLabelText(/视频含 AI 生成内容/))
  expect(screen.getByText(/Facebook 将使用支持 AI 声明的 Reels 发布/)).toBeTruthy()
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'asset'}})
  fireEvent.change(screen.getByPlaceholderText('输入计划名称'),{target:{value:'测试'}})
  fireEvent.change(screen.getByLabelText('发布文案'),{target:{value:'正文'}})
  fireEvent.click(screen.getByText('确认并发布'))
  await screen.findByText('已确认本次发布安排，请在发布记录查看各平台结果。')
  expect(posts[0]).toMatchObject({aiGenerated:true,confirmedMeta:true,accountIds:['fb']})
  confirm.mockRestore()
})

it('混合平台有一个短标题不合格时仍可保存计划',async () => {
  const posts:unknown[] = []
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    if (options?.method === 'POST') { posts.push(JSON.parse(String(options.body))); return Response.json({id:'plan'}) }
    const items = url.includes('section=accounts') ? [
      {id:'wx',platform:'wechat',external_id:'wx123',state:'connected'},
      {id:'fb',platform:'facebook',external_id:'123',state:'connected'},
    ] : url.includes('section=assets') ? [{id:'asset',filename:'sample.mp4'}] : []
    return Response.json({items,integrityReady:true,worker:'offline'})
  }))
  render(createElement(SocialWorkspace,{company:'sample',section:'publish',canManage:true,canEdit:true}))
  await screen.findByText('sample.mp4')
  fireEvent.click(screen.getByLabelText('视频号'))
  fireEvent.click(screen.getByLabelText('Facebook'))
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'asset'}})
  fireEvent.change(screen.getByPlaceholderText('输入计划名称'),{target:{value:'测试'}})
  fireEvent.change(screen.getByLabelText('发布文案'),{target:{value:'短'}})
  expect(screen.getByText(/其他平台继续执行/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'保存并排队'}))
  await screen.findByText('计划已保存，未检测到发布服务，尚未发布。')
  expect(posts[0]).toMatchObject({accountIds:['wx','fb'],caption:'短'})
})

it('Instagram 待核实可打开作品管理并保存人工结果',async () => {
  const posts:unknown[] = []
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    if (options?.method === 'POST') { posts.push(JSON.parse(String(options.body))); return Response.json({ok:true}) }
    return Response.json({items:url.includes('section=records')
      ? [{id:'target',platform:'instagram',state:'unknown',name:'测试'}] : []})
  }))
  render(createElement(SocialWorkspace,{company:'sample',section:'records',canManage:true,canEdit:true}))
  fireEvent.click(await screen.findByRole('button',{name:'人工核实'}))
  expect(screen.getByRole('link',{name:'打开Instagram作品管理'}).getAttribute('href')).toBe('https://www.instagram.com/')
  fireEvent.change(screen.getByLabelText('核实结果'),{target:{value:'published'}})
  fireEvent.change(screen.getByPlaceholderText('Instagram作品链接'),{target:{value:'https://www.instagram.com/reel/fixture/'}})
  fireEvent.click(screen.getByLabelText(/我已核对Instagram/))
  fireEvent.click(screen.getByRole('button',{name:'保存核实结果'}))
  await screen.findByText('已保存人工核实结果。')
  expect(posts[0]).toMatchObject({action:'resolve-meta',id:'target',outcome:'published',confirmed:true})
})

it('执行服务在线但发送关闭时显示各平台状态',async () => {
  stubSocialFetch(vi.fn(async () => Response.json({items:[],integrityReady:true,worker:'manual',
    douyinManualReady:false,channelsManualReady:false,metaManualReady:false})))
  render(createElement(SocialWorkspace,{company:'sample',section:'publish',canManage:true,canEdit:true}))
  await screen.findByText(/本地执行服务在线.*抖音发送未启用.*视频号发送未启用.*Facebook \/ Instagram发送未启用/)
  expect(screen.queryByText(/未检测到发布服务/)).toBeNull()
})

it('单独发布抖音必须核对目标并确认，取消不创建计划',async () => {
  const posts:Record<string,unknown>[]=[]
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    if (options?.method==='POST') { posts.push(JSON.parse(String(options.body))); return Response.json({id:'plan'}) }
    const items=url.includes('section=accounts') ? [{id:'dy',platform:'douyin',nickname:'测试账号',external_id:'dy123',state:'connected'}]
      : url.includes('section=assets') ? [{id:'asset',filename:'sample.mp4'}] : []
    return Response.json({items,integrityReady:true,worker:'manual',douyinManualReady:true})
  }))
  const confirm=vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
  vi.stubGlobal('confirm',confirm)
  render(createElement(SocialWorkspace,{company:'sample',section:'publish',canManage:true,canEdit:true}))
  await screen.findByText('sample.mp4')
  fireEvent.click(screen.getByLabelText('抖音'))
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'asset'}})
  fireEvent.change(screen.getByPlaceholderText('输入计划名称'),{target:{value:'园林'}})
  fireEvent.change(screen.getByLabelText('发布文案'),{target:{value:'江南园林 #砖雕'}})
  fireEvent.click(screen.getByRole('button',{name:'确认并发布'}))
  await waitFor(() => expect(confirm).toHaveBeenCalled())
  expect(confirm.mock.calls[0][0]).toMatch(/立即公开发布.*公司：sample.*抖音.*测试账号.*dy123.*sample.mp4.*江南园林/s)
  expect(posts).toHaveLength(0)
  fireEvent.click(await screen.findByRole('button',{name:'确认并发布'}))
  await waitFor(()=>expect(posts).toHaveLength(1))
  expect(posts[0]).toMatchObject({confirmedDouyin:true,accountIds:['dy'],caption:'江南园林 #砖雕'})
})

it('已结束但有失败目标的计划可取消补发资格，成功计划不可取消',async () => {
  const posts:Record<string,unknown>[]=[]
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    if (options?.method==='POST') { posts.push(JSON.parse(String(options.body))); return Response.json({ok:true}) }
    const items=url.includes('section=plans') ? [
      {id:'failed-plan',name:'部分失败',state:'completed',failed_count:1,published_count:1,publish_at:'2026-12-18T00:00:00Z'},
      {id:'success-plan',name:'全部成功',state:'completed',failed_count:0,published_count:1,publish_at:'2026-12-18T00:00:00Z'},
    ] : []
    return Response.json({items,integrityReady:true})
  }))
  const confirm=vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
  vi.stubGlobal('confirm',confirm)
  render(createElement(SocialWorkspace,{company:'sample',section:'plans',canManage:true,canEdit:true}))
  await screen.findByText('部分失败')
  expect(screen.getAllByRole('button',{name:'取消计划'})).toHaveLength(1)
  fireEvent.click(screen.getByRole('button',{name:'取消计划'}))
  expect(posts).toHaveLength(0)
  expect(confirm.mock.calls[0][0]).toMatch(/剩余任务将停止补发.*已发布作品和历史记录会保留/)
  fireEvent.click(screen.getByRole('button',{name:'取消计划'}))
  await waitFor(()=>expect(posts).toEqual([{action:'cancel-plan',id:'failed-plan'}]))
})

it.each([['kuaishou','快手',false],['xiaohongshu','小红书',false],['kuaishou','快手',true],['xiaohongshu','小红书',true]] as const)('%s 辅助发布需确认目标和文案，AI %s',async (platform,label,ai) => {
  const posts:Record<string,unknown>[] = []
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    if (options?.method === 'POST') {
      posts.push(JSON.parse(String(options.body))); return Response.json({id:'plan'})
    }
    const items = url.includes('section=accounts') ? [{id:'account',platform,nickname:'测试账号',external_id:'id123',state:'connected'}]
      : url.includes('section=assets') ? [{id:'asset',filename:'sample.mp4'}] : []
    return Response.json({items,integrityReady:true,domesticManualReady:true})
  }))
  const confirm = vi.spyOn(window,'confirm').mockReturnValue(true)
  try {
    render(createElement(SocialWorkspace,{company:'sample',section:'publish',canManage:true,canEdit:true}))
    await screen.findByText('sample.mp4')
    fireEvent.click(screen.getByLabelText(label))
    fireEvent.change(screen.getByRole('combobox'),{target:{value:'asset'}})
    fireEvent.change(screen.getByPlaceholderText('输入计划名称'),{target:{value:'测试'}})
    fireEvent.change(screen.getByLabelText('发布文案'),{target:{value:'园林 #砖雕'}})
    if (ai) fireEvent.click(screen.getByLabelText(/视频含 AI 生成内容/))
    fireEvent.click(screen.getByText('确认并发布'))
    await screen.findByText('已确认本次发布安排，请在发布记录查看各平台结果。')
    expect(confirm.mock.calls[0][0]).toContain(label + ' · 测试账号 · id123')
    expect(posts[0]).toMatchObject({confirmedDomestic:true,accountIds:['account'],caption:'园林 #砖雕',aiGenerated:ai})
  } finally { confirm.mockRestore() }
})

it('国内视频预检失败时不创建计划，修改文案后旧结果失效',async () => {
  const actions:string[] = []
  vi.stubGlobal('fetch',vi.fn(async (url:string,options?:RequestInit) => {
    if (options?.method === 'POST') {
      const body = JSON.parse(String(options.body))
      actions.push(body.action)
      return Response.json({items:[{id:'wx',issue:'视频号 · 请修改短标题'}]})
    }
    const items = url.includes('section=accounts')
      ? [{id:'wx',platform:'wechat',nickname:'视频号',external_id:'wx123',state:'connected'}]
      : url.includes('section=assets') ? [{id:'asset',filename:'sample.mp4'}] : []
    return Response.json({items,integrityReady:true,channelsManualReady:true})
  }))
  render(createElement(SocialWorkspace,{company:'sample',section:'publish',canManage:true,canEdit:true}))
  await screen.findByText('sample.mp4')
  fireEvent.click(screen.getByLabelText('视频号'))
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'asset'}})
  fireEvent.change(screen.getByPlaceholderText('输入计划名称'),{target:{value:'测试'}})
  fireEvent.change(screen.getByLabelText('发布文案'),{target:{value:'江南园林视频介绍'}})
  fireEvent.click(screen.getByText('确认并发布'))
  await screen.findAllByText(/视频号 · 请修改短标题/)
  expect(actions).toEqual(['check-domestic-video'])
  fireEvent.change(screen.getByLabelText('发布文案'),{target:{value:'江南园林青砖花窗介绍'}})
  expect(screen.queryByText(/视频号 · 请修改短标题/)).toBeNull()
})

it('海外与国内混选时可在发布前查看各平台预检结果',async () => {
  const actions:string[]=[]
  vi.stubGlobal('fetch',vi.fn(async (url:string,options?:RequestInit) => {
    if (options?.method === 'POST') {
      const body=JSON.parse(String(options.body)); actions.push(body.action)
      expect(body.accountIds).toEqual(['dy','ig'])
      return Response.json({items:[{id:'dy',issue:null},{id:'ig',issue:'Instagram 视频传输尚未配置'}]})
    }
    const items=url.includes('section=accounts') ? [
      {id:'dy',platform:'douyin',state:'connected',external_id:'dy123'},
      {id:'ig',platform:'instagram',state:'connected',external_id:'ig123'},
    ] : url.includes('section=assets') ? [{id:'asset',filename:'sample.mp4'}] : []
    return Response.json({items,integrityReady:true,instagramMediaConfigured:true})
  }))
  render(createElement(SocialWorkspace,{company:'sample',section:'publish',canManage:true,canEdit:true}))
  await screen.findByText('sample.mp4')
  fireEvent.click(screen.getByLabelText('抖音'))
  fireEvent.click(screen.getByLabelText('Instagram'))
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'asset'}})
  fireEvent.change(screen.getByLabelText('发布文案'),{target:{value:'园林介绍'}})
  fireEvent.click(screen.getByRole('button',{name:'检查各平台视频和文案'}))
  await screen.findByText(/Instagram · Instagram 视频传输尚未配置/)
  expect(actions).toEqual(['check-platform-video'])
  fireEvent.change(screen.getByLabelText('发布文案'),{target:{value:'更新的园林介绍'}})
  expect(screen.queryByText(/Instagram · Instagram 视频传输尚未配置/)).toBeNull()
})

it.each(['kuaishou','xiaohongshu'])('核实 %s 时显示原视频、文案和准备时间',async platform => {
  const posts:unknown[] = []
  stubSocialFetch(async (url:string,options?:RequestInit) => {
    if (options?.method === 'POST') { posts.push(JSON.parse(String(options.body))); return Response.json({ok:true}) }
    if (url.includes('section=review')) return Response.json({
      caption:'江南园林\n#砖雕',submittedAt:'2026-12-18T03:00:00Z',url:'/api/media/file/test.mp4',
    })
    return Response.json({items:url.includes('section=records') ? [
      {id:'target',platform,name:'园林计划',nickname:'测试账号',external_id:'123',state:'unknown'},
    ] : []})
  })
  render(createElement(SocialWorkspace,{company:'sample',section:'records',canManage:true,canEdit:true}))
  fireEvent.click(await screen.findByText('人工核实'))
  const video = await screen.findByLabelText('原发布视频')
  expect(video.getAttribute('src')).toBe('/api/media/file/test.mp4')
  expect(video.parentElement?.querySelector('pre')?.textContent).toBe('江南园林\n#砖雕')
  expect(screen.getByText(/开始准备时间/)).toBeTruthy()
  expect(posts).toHaveLength(0)
})

it('原发布内容读取失败时禁止保存人工核实',async () => {
  stubSocialFetch(async (url:string) => {
    if (url.includes('section=review')) return Response.json({}, {status:503})
    return Response.json({items:url.includes('section=records') ? [
      {id:'target',platform:'kuaishou',name:'计划',state:'unknown'},
    ] : []})
  })
  render(createElement(SocialWorkspace,{company:'sample',section:'records',canManage:true,canEdit:true}))
  fireEvent.click(await screen.findByText('人工核实'))
  await screen.findByText(/原发布内容读取失败/)
  fireEvent.change(screen.getByLabelText('核实结果'),{target:{value:'not-published'}})
  fireEvent.click(screen.getByRole('checkbox'))
  expect((screen.getByText('保存核实结果') as HTMLButtonElement).disabled).toBe(true)
})

it.each(['accounts','publish'])('TikTok 在 %s 页面说明内部直发限制',async section => {
  stubSocialFetch(async () => Response.json({items:[],integrityReady:true}))
  render(createElement(SocialWorkspace,{company:'sample',section,canManage:true,canEdit:true}))
  await screen.findByText(/TikTok 官方直发不支持仅供内部团队使用/)
  expect(screen.getByRole('link',{name:'查看官方规则'}).getAttribute('href'))
    .toBe('https://developers.tiktok.com/docs/en/content-sharing-guidelines')
  if (section === 'accounts') expect((screen.getByText('内部直发受限') as HTMLButtonElement).disabled).toBe(true)
  else expect((screen.getByLabelText('TikTok') as HTMLInputElement).disabled).toBe(true)
})

it('抖音单条补发前显示原素材和完整文案，取消不提交',async () => {
  const posts:unknown[] = []
  stubSocialFetch(async (url:string,options?:RequestInit) => {
    if (options?.method === 'POST') { posts.push(JSON.parse(String(options.body))); return Response.json({ok:true}) }
    return Response.json({items:url.includes('section=records') ? [
      {id:'target',platform:'douyin',name:'园林计划',nickname:'测试账号',external_id:'dy123',
        asset_id:'video-123',caption:'江南园林\n#砖雕',state:'failed',can_retry:true},
    ] : [],douyinManualReady:true})
  })
  const confirm=vi.spyOn(window,'confirm').mockReturnValue(false)
  try {
    render(createElement(SocialWorkspace,{company:'sample',section:'records',canManage:true,canEdit:true}))
    const retry=await screen.findByRole('button',{name:'重新发布'})
    await waitFor(()=>expect((retry as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(retry)
    expect(confirm.mock.calls[0][0]).toMatch(/抖音.*dy123.*video-123.*江南园林.*#砖雕/s)
    expect(posts).toHaveLength(0)
  } finally { confirm.mockRestore() }
})

it('国内混合计划仅确认尚未执行的单个平台',async () => {
  const posts:unknown[]=[]
  stubSocialFetch(async (url:string,options?:RequestInit) => {
    if (options?.method==='POST') { posts.push(JSON.parse(String(options.body))); return Response.json({ok:true}) }
    return Response.json({domesticManualReady:true,items:url.includes('section=plans') ? [
      {id:'plan',name:'园林计划',state:'enabled',publish_at:'2020-01-01T00:00:00Z',asset_id:'video',
        caption:'江南园林 #砖雕',manual_domestic_start:false,
        domestic_start_targets:[{id:'xhs-target',platform:'xiaohongshu',nickname:'测试账号',externalId:'xhs123'}]},
    ] : []})
  })
  const confirm=vi.spyOn(window,'confirm').mockReturnValue(true)
  try {
    render(createElement(SocialWorkspace,{company:'sample',section:'plans',canManage:true,canEdit:true}))
    const button=await screen.findByRole('button',{name:'确认小红书辅助发布'})
    await waitFor(()=>expect((button as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(button)
    await waitFor(()=>expect(posts).toEqual([{action:'start-domestic-target',id:'xhs-target',confirmed:true}]))
    expect(confirm.mock.calls[0][0]).toMatch(/小红书.*xhs123.*video.*江南园林/s)
    expect(screen.queryByRole('button',{name:'确认快手辅助发布'})).toBeNull()
  } finally { confirm.mockRestore() }
})

it('Meta 混合计划可单独确认尚未执行的 Instagram',async () => {
  const posts:unknown[]=[]
  stubSocialFetch(async (url:string,options?:RequestInit) => {
    if (options?.method==='POST') { posts.push(JSON.parse(String(options.body))); return Response.json({ok:true}) }
    return Response.json({metaManualReady:true,items:url.includes('section=plans') ? [
      {id:'plan',name:'园林计划',state:'enabled',publish_at:'2099-01-01T00:00:00Z',asset_id:'video',
        caption:'江南园林 #砖雕',manual_meta_start:false,
        meta_start_targets:[{id:'ig-target',platform:'instagram',nickname:'测试专业账号',externalId:'ig123'}]},
    ] : []})
  })
  const confirm=vi.spyOn(window,'confirm').mockReturnValue(true)
  try {
    render(createElement(SocialWorkspace,{company:'sample',section:'plans',canManage:true,canEdit:true}))
    const button=await screen.findByRole('button',{name:'确认Instagram发布'})
    await waitFor(()=>expect((button as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(button)
    await waitFor(()=>expect(posts).toEqual([{action:'start-meta-target',id:'ig-target',confirmed:true}]))
    expect(confirm.mock.calls[0][0]).toMatch(/北京时间.*Instagram.*ig123.*video.*江南园林/s)
    expect(screen.queryByRole('button',{name:'确认Facebook发布'})).toBeNull()
  } finally { confirm.mockRestore() }
})

it('国内定时辅助计划到点前禁止确认，并在记录中提示人工确认',async () => {
  const future=new Date(Date.now()+3600000).toISOString(), past=new Date(Date.now()-60000).toISOString()
  stubSocialFetch(vi.fn(async (url:string) => {
    if (url.includes('section=accounts')) return Response.json({items:[],domesticManualReady:true})
    if (url.includes('section=plans')) return Response.json({items:[
      {id:'future',name:'未来计划',state:'enabled',publish_at:future,manual_domestic_start:true},
      {id:'due',name:'到点计划',state:'enabled',publish_at:past,manual_domestic_start:true},
    ]})
    if (url.includes('section=records')) return Response.json({items:[
      {id:'record',name:'到点计划',platform:'kuaishou',state:'waiting',next_at:past,awaiting_domestic_confirmation:true,overdue:true}
    ]})
    return Response.json({items:[]})
  }))
  const {within}=await import('@testing-library/react')
  const view=render(createElement(SocialWorkspace,{company:'sample',section:'plans',canManage:true,canEdit:true}))
  const futureRow=await screen.findByRole('row',{name:/未来计划/})
  const dueRow=screen.getByRole('row',{name:/到点计划/})
  expect((within(futureRow).getByRole('button',{name:'确认快手 / 小红书辅助发布'}) as HTMLButtonElement).disabled).toBe(true)
  expect((within(dueRow).getByRole('button',{name:'确认快手 / 小红书辅助发布'}) as HTMLButtonElement).disabled).toBe(false)
  expect(within(futureRow).getByText(/到点后人工确认/)).toBeTruthy()
  view.unmount()
  render(createElement(SocialWorkspace,{company:'sample',section:'records',canManage:true,canEdit:true}))
  await screen.findByText(/等待人工确认/)
  expect(screen.getByRole('link',{name:'前往发布计划确认'}).getAttribute('href')).toBe('/workspace/sample/social/plans')
  expect(screen.queryByText('已超时 · 未执行')).toBeNull()
})

it('抖音与 YouTube 等待确认时从发布记录引导到计划',async () => {
  const past=new Date(Date.now()-60000).toISOString()
  stubSocialFetch(vi.fn(async (url:string) => Response.json(url.includes('section=records') ? {items:[
    {id:'dy',name:'抖音计划',platform:'douyin',state:'waiting',next_at:past,awaiting_manual_confirmation:true,overdue:true},
    {id:'yt',name:'频道计划',platform:'youtube',state:'waiting',next_at:past,awaiting_manual_confirmation:true,overdue:true},
  ]} : {items:[]})))
  render(createElement(SocialWorkspace,{company:'sample',section:'records',canManage:true,canEdit:true}))
  await screen.findAllByText('等待人工确认')
  expect(screen.getAllByRole('link',{name:'前往发布计划确认'})).toHaveLength(2)
  expect(screen.queryByText('已超时 · 未执行')).toBeNull()
})

it('等待确认入口定位到记录所属计划，计划页按编号读取',async () => {
  const urls:string[]=[]
  const past=new Date(Date.now()-60000).toISOString()
  stubSocialFetch(vi.fn(async (url:string) => {
    urls.push(url)
    return Response.json(url.includes('section=records') ? {items:[
      {id:'target',plan_id:'123e4567-e89b-12d3-a456-426614174000',name:'旧计划',platform:'douyin',state:'waiting',next_at:past,awaiting_manual_confirmation:true},
    ]} : {items:[]})
  }))
  const view=render(createElement(SocialWorkspace,{company:'sample',section:'records',canManage:true,canEdit:true}))
  const link=await screen.findByRole('link',{name:'前往发布计划确认'})
  expect(link.getAttribute('href')).toBe('/workspace/sample/social/plans?plan=123e4567-e89b-12d3-a456-426614174000')
  view.unmount()
  window.history.replaceState(null,'','/workspace/sample/social/plans?plan=123e4567-e89b-12d3-a456-426614174000')
  render(createElement(SocialWorkspace,{company:'sample',section:'plans',canManage:true,canEdit:true}))
  await waitFor(()=>expect(urls.some(url=>url.includes('section=plans') && url.includes('plan=123e4567-e89b-12d3-a456-426614174000'))).toBe(true))
})

it('国内定时草稿可提前开启，但到点前不能确认辅助发布',async()=>{
  const posts:unknown[]=[]
  const future=new Date(Date.now()+3600000).toISOString()
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit)=>{
    if(options?.method==='POST') {
      posts.push(JSON.parse(String(options.body)))
      return Response.json({ok:true})
    }
    if(url.includes('section=accounts')) return Response.json({items:[],domesticManualReady:true})
    if(url.includes('section=plans')) return Response.json({items:[
      {id:'future',name:'定时草稿',state:'draft',publish_at:future,manual_domestic_start:true}]})
    return Response.json({items:[]})
  }))
  render(createElement(SocialWorkspace,{company:'sample',section:'plans',canManage:true,canEdit:true}))
  const row=await screen.findByRole('row',{name:/定时草稿/})
  expect((within(row).getByRole('button',{name:'确认快手 / 小红书辅助发布'}) as HTMLButtonElement).disabled).toBe(true)
  const enable=within(row).getByRole('button',{name:'开启'}) as HTMLButtonElement
  expect(enable.disabled).toBe(false)
  fireEvent.click(enable)
  await waitFor(()=>expect(posts).toEqual([{action:'enable',id:'future'}]))
})

it('国内定时草稿到点刷新确认入口',async()=>{
  const scheduled=new Date(Date.now()+300).toISOString()
  let loads=0
  stubSocialFetch(vi.fn(async(url:string)=>{
    if(url.includes('section=accounts')) return Response.json({items:[],domesticManualReady:true})
    if(url.includes('section=plans')) {
      loads++
      return Response.json({items:[{id:'future',name:'定时草稿',state:'draft',immediate:false,
        publish_at:scheduled,manual_domestic_start:true}]})
    }
    return Response.json({items:[]})
  }))
  render(createElement(SocialWorkspace,{company:'sample',section:'plans',canManage:true,canEdit:true}))
  await screen.findByRole('row',{name:/定时草稿/})
  await waitFor(()=>expect(loads).toBeGreaterThan(1),{timeout:3000})
})

it('视频号待核实可只读查询并保留人工确认入口',async () => {
  const posts:unknown[] = []
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    if (options?.method === 'POST') {
      posts.push(JSON.parse(String(options.body)))
      return Response.json({ok:true,message:'找到时间和文案匹配的公开作品。请核对作品后人工确认，勿重复发布。'})
    }
    return Response.json({items:url.includes('section=records') ? [
      {id:'target',platform:'wechat',name:'测试计划',state:'unknown',nickname:'测试账号'}] : [],integrityReady:true})
  }))
  render(createElement(SocialWorkspace,{company:'sample',section:'records',canManage:true,canEdit:true}))
  fireEvent.click(await screen.findByRole('button',{name:'核实平台结果'}))
  await screen.findByText(/找到时间和文案匹配的公开作品/)
  expect(posts).toEqual([{action:'inspect-channels-result',id:'target'}])
  expect(screen.getByRole('button',{name:'人工核实'})).toBeTruthy()
})

it('抖音待核实查询只提示候选并保留人工确认',async () => {
  const posts:unknown[] = []
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    if (options?.method === 'POST') {
      posts.push(JSON.parse(String(options.body)))
      return Response.json({ok:true,message:'找到标题和时间匹配的候选作品，请到平台核对完整内容和可见范围，勿重复发布。'})
    }
    return Response.json({items:url.includes('section=records') ? [
      {id:'target',platform:'douyin',name:'测试计划',state:'unknown',nickname:'测试账号'}] : [],integrityReady:true})
  }))
  render(createElement(SocialWorkspace,{company:'sample',section:'records',canManage:true,canEdit:true}))
  fireEvent.click(await screen.findByRole('button',{name:'核实平台结果'}))
  await screen.findByText(/找到标题和时间匹配的候选作品/)
  expect(posts).toEqual([{action:'inspect-douyin-result',id:'target'}])
  expect(screen.getByRole('button',{name:'人工核实'})).toBeTruthy()
})

it('候选作品仅供核对并带入人工核实，不自动确认发布',async () => {
  const posts:unknown[] = []
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    if (options?.method === 'POST') {
      posts.push(JSON.parse(String(options.body)))
      return Response.json({message:'找到候选作品，请人工确认。',candidateUrl:'https://www.kuaishou.com/short-video/abc123'})
    }
    return Response.json({items:url.includes('section=records') ? [
      {id:'target',platform:'kuaishou',name:'测试计划',state:'unknown',caption:'测试文案'}] : [],integrityReady:true})
  }))
  render(createElement(SocialWorkspace,{company:'sample',section:'records',canManage:true,canEdit:true}))
  fireEvent.click(await screen.findByRole('button',{name:'核实平台结果'}))
  const link = await screen.findByRole('link',{name:'打开候选作品核对'})
  expect(link.getAttribute('href')).toBe('https://www.kuaishou.com/short-video/abc123')
  fireEvent.click(screen.getByRole('button',{name:'人工核实'}))
  fireEvent.change(screen.getByLabelText('核实结果'),{target:{value:'published'}})
  expect((screen.getByPlaceholderText('快手作品链接') as HTMLInputElement).value).toBe('https://www.kuaishou.com/short-video/abc123')
  expect(posts).toEqual([{action:'inspect-kuaishou-result',id:'target'}])
  expect((screen.getByRole('button',{name:'保存核实结果'}) as HTMLButtonElement).disabled).toBe(true)
})

it('辅助发布交接或修正文案时可结束窗口，上传中不可结束',async () => {
  const posts:unknown[] = []
  vi.spyOn(window,'confirm').mockReturnValue(true)
  try {
    stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
      if (options?.method === 'POST') {
        posts.push(JSON.parse(String(options.body)))
        return Response.json({ok:true})
      }
      return Response.json({items:url.includes('section=records') ? [
        {id:'target',platform:'kuaishou',name:'测试计划',state:'running',error:'等待本人核对 AI 声明并确认发布'},
        {id:'review',platform:'xiaohongshu',name:'修正计划',state:'running',caption:'原文案',error:'等待本人修正平台标题或文案'},
        {id:'identity',platform:'kuaishou',name:'身份计划',state:'running',error:'等待核实账号身份'},
        {id:'upload',platform:'xiaohongshu',name:'上传中',state:'running',error:'上传视频'}] : [],integrityReady:true})
    }))
    render(createElement(SocialWorkspace,{company:'sample',section:'records',canManage:true,canEdit:true}))
    const button = await screen.findByRole('button',{name:'结束辅助窗口'})
    expect(screen.getAllByRole('button',{name:'结束辅助窗口'})).toHaveLength(1)
    fireEvent.click(button)
    await screen.findByText('已请求结束辅助窗口，请稍后核实平台作品。')
    const identityRow = screen.getByRole('row',{name:/身份计划/})
    expect(within(identityRow).getByText(/身份核实后会继续，请暂勿点击发布/)).toBeTruthy()
    fireEvent.click(within(identityRow).getByRole('button',{name:'取消辅助窗口'}))
    const reviewCancel = within(screen.getByRole('row',{name:/修正计划/})).getByRole('button',{name:'取消辅助窗口'})
    await waitFor(() => expect(posts).toHaveLength(2))
    await waitFor(() => expect((reviewCancel as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(reviewCancel)
    await waitFor(() => expect(posts).toHaveLength(3))
    expect(posts).toEqual([{action:'finish-domestic-handoff',id:'target',confirmed:true},
      {action:'finish-domestic-handoff',id:'identity',confirmed:true}, {action:'finish-domestic-handoff',id:'review',confirmed:true}])
  } finally { vi.restoreAllMocks() }
})

it('添加国内账号无需手填昵称，由平台读取身份',async () => {
  const posts:unknown[] = []
  stubSocialFetch(vi.fn(async (_url:string,options?:RequestInit) => {
    if (options?.method === 'POST') {
      posts.push(JSON.parse(String(options.body)))
      return Response.json({ok:true,identityPending:false})
    }
    return Response.json({items:[]})
  }))
  render(createElement(SocialWorkspace,{company:'sample',section:'accounts',canManage:true,canEdit:true}))
  const row = (await screen.findByText('快手')).closest('tr')!
  fireEvent.click(within(row).getByRole('button',{name:'添加账号'}))
  await screen.findByText('登录后将从平台读取账号昵称和编号。')
  fireEvent.click(screen.getByRole('button',{name:'打开授权浏览器'}))
  await screen.findByText('账号身份已核实，授权已保存。')
  expect(posts).toEqual([{action:'connect-sau',platform:'kuaishou'}])
})

it('授权等待期间提示扫码位置并防止重复打开',async () => {
  let complete:(response:Response)=>void = () => {}
  const pending = new Promise<Response>(resolve => { complete=resolve })
  stubSocialFetch(vi.fn(async (_url:string,options?:RequestInit) =>
    options?.method === 'POST' ? pending : Response.json({items:[]})))
  render(createElement(SocialWorkspace,{company:'sample',section:'accounts',canManage:true,canEdit:true}))
  const row = (await screen.findByText('小红书')).closest('tr')!
  fireEvent.click(within(row).getByRole('button',{name:'添加账号'}))
  fireEvent.click(screen.getByRole('button',{name:'打开授权浏览器'}))
  await screen.findByText(/正在等待本机授权浏览器/)
  expect((screen.getByRole('button',{name:'等待授权完成'}) as HTMLButtonElement).disabled).toBe(true)
  await act(async () => { complete(Response.json({ok:true,identityPending:true})); await pending })
  await screen.findByText(/登录已保存，账号身份仍需核实/)
})

it('YouTube 发布需明确儿童受众并确认频道和文案',async () => {
  const posts:Record<string,unknown>[] = []
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    if (options?.method === 'POST') { posts.push(JSON.parse(String(options.body))); return Response.json({id:'plan'}) }
    const items = url.includes('section=accounts') ? [{id:'yt',platform:'youtube',nickname:'测试频道',external_id:'UC'+'a'.repeat(22),state:'connected'}]
      : url.includes('section=assets') ? [{id:'asset',filename:'sample.mp4'}] : []
    return Response.json({items,integrityReady:true,youtubeManualReady:true})
  }))
  const confirm=vi.spyOn(window,'confirm').mockReturnValue(true)
  try {
    render(createElement(SocialWorkspace,{company:'sample',section:'publish',canManage:true,canEdit:true}))
    await screen.findByText('sample.mp4')
    fireEvent.click(screen.getByLabelText('YouTube'))
    fireEvent.change(screen.getAllByRole('combobox')[0],{target:{value:'asset'}})
    fireEvent.change(screen.getByPlaceholderText('输入计划名称'),{target:{value:'测试'}})
    fireEvent.change(screen.getByLabelText('发布文案'),{target:{value:'测试标题'}})
    fireEvent.click(screen.getByText('确认并发布'))
    await screen.findByText('请选择 YouTube 视频是否面向儿童。')
    expect(posts).toHaveLength(0)
    fireEvent.change(screen.getByLabelText('YouTube 儿童受众'),{target:{value:'general'}})
    fireEvent.click(screen.getByText('确认并发布'))
    await screen.findByText(/已确认本次发布安排/)
    expect(posts[0]).toMatchObject({confirmedYoutube:true,youtubeMadeForKids:false,accountIds:['yt']})
    expect(confirm.mock.calls[0][0]).toContain('儿童受众：否')
  } finally { confirm.mockRestore() }
})

it.each(['xiaohongshu','kuaishou'] as const)('%s 待核实查询保留人工核实入口',async (platform) => {
  const posts:unknown[] = []
  stubSocialFetch(vi.fn(async (url:string,options?:RequestInit) => {
    if (options?.method === 'POST') {
      posts.push(JSON.parse(String(options.body)))
      return Response.json({ok:true,message:'找到标题和时间匹配的候选作品，请到平台核对完整内容和可见范围，勿重复发布。'})
    }
    return Response.json({items:url.includes('section=records') ? [
      {id:'target',platform,name:'测试计划',state:'unknown',nickname:'测试账号'}] : [],integrityReady:true})
  }))
  render(createElement(SocialWorkspace,{company:'sample',section:'records',canManage:true,canEdit:true}))
  fireEvent.click(await screen.findByRole('button',{name:'核实平台结果'}))
  await screen.findByText(/找到标题和时间匹配的候选作品/)
  expect(posts).toEqual([{action:'inspect-' + platform + '-result',id:'target'}])
  expect(screen.getByRole('button',{name:'人工核实'})).toBeTruthy()
})
