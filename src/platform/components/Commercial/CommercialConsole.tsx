'use client'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { yuanToFen, buildReceiptsTotal } from '@/platform/commercial/currency'
import { planLabel, receiptKindLabel } from '@/platform/commercial/rules'
import { localeOptions } from '@/platform/site-locales'
import Link from 'next/link'
import './commercial.css'
import { ConsoleForm } from './ConsoleForm'
import {
  Building2, Rocket, ShieldCheck, Wallet, LayoutGrid, Settings2,
  ArrowUpRight, ChevronRight, Globe2, Layers3,
} from 'lucide-react'
type Template = { id: number; key: string; name: string }
export function CommercialConsole({ templates }: { templates: Template[] }) {
  const [data, setData] = useState<any>(null)
  const [loadState, setLoadState] = useState<'loading'|'ready'|'failed'>('loading')
  const [message, setMessage] = useState('')
  const [template, setTemplate] = useState('')
  const [cover, setCover] = useState('')
  const [logo, setLogo] = useState('')
  const [qrAsset, setQrAsset] = useState('')
  const [editing, setEditing] = useState<any>(null)
  const [client, setClient] = useState<any>(null)
  const [clientTenant, setClientTenant] = useState('')
  const [tab, setTab] = useState('客户档案')
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState('')
  const [exportTenantId, setExportTenantId] = useState('')
  const [service, setService] = useState('')
  const [kind, setKind] = useState('build')
  const [reversal, setReversal] = useState('')
  const [uploading, setUploading] = useState(false)
  const [clientQuery, setClientQuery] = useState('')
  const [clientStatusFilter, setClientStatusFilter] = useState('')
  const request = useRef({ key: '', id: '' })
  const currency = (fen: number) =>
    '¥' + (Number(fen) / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2 })
  const choose = (id: string) => {
    setSelected(id)
    setOutput('')
    setReversal('')
    setService('')
    setKind('build')
    setMessage('')
  }
  const current = data?.clients.find((c: any) => String(c.tenant_id) === selected)
  const exportTarget = exportTenantId || selected || String(data?.companies?.[0]?.id || '')
  const primary = data?.domains.find((d: any) => String(d.tenant_id) === selected && d.kind === 'primary' && d.state === 'active')
  const stateLabel = (value: string) => ({pending:'待核验',verified:'已核验，待发布',active:'已启用',disabled:'已停用',queued:'处理中',submitted:'已提交，收录待确认',failed:'失败',unknown:'结果未知，需核实'} as Record<string,string>)[value] || value
  const entries = data?.ledger.filter((r: any) => String(r.tenant_id) === selected) || []
  const original = entries.find((r: any) => r.id === reversal)
  const tenantField = <input type="hidden" name="tenant" value={selected} />
  const languageNames: Record<string, string> = Object.fromEntries(localeOptions.map((item) => [item.code, item.label]))
  const tabs = ['客户档案', '开通客户网站', '账号、域名与服务', '登记收款', '模板目录', '展示设置']
  const show = (name: string) => {
    setTab(name)
    setMessage('')
    setOutput('')
    window.scrollTo(0, 0)
  }

  const [output, setOutput] = useState('')
  const [busy, setBusy] = useState(false)
  const financialRequests = useRef(new Map<string, { id: string; pending: boolean }>())

  const load = async () => {
    setLoadState('loading')
    try {
      const r = await fetch('/api/platform/commercial', { cache: 'no-store' })
      const d = await r.json()
      if (!r.ok) {
        setMessage(d.message || '管理数据读取失败')
        setLoadState('failed')
        return false
      }
      setData(d)
      setLoadState('ready')
      return true
    } catch {
      setMessage('读取中断，请检查连接后重试')
      setLoadState('failed')
      return false
    }
  }
  useEffect(() => {
    const query = new URLSearchParams(location.search)
    if (query.get('gsc') === 'connected') {
      setTab('账号、域名与服务')
      setSelected(query.get('tenant') || '')
      setMessage('Google 授权成功，可提交站点地图')
    }
    void load().catch(() => setMessage('读取失败，请刷新重试'))
  }, [])
  const readOutput = async (path: string, body?: object) => {
    if (busy) return
    setBusy(true)
    setOutput('')
    setMessage('')
    try {
      const r = await fetch(
        path,
        body
          ? {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(body),
            }
          : { cache: 'no-store' },
      )
      const d = await r.json()
      if (!r.ok) {
        setMessage(d.message || '操作失败')
        return
      }
      if (d.path) {
        setOutput(new URL(d.path, location.origin).href)
        setMessage('设密链接 24 小时内有效，请仅发送给对应客户')
        await load()
      } else if (d.text) {
        setOutput(d.text)
        if(d.missing?.length) setMessage('交付信息仍有缺项，请按待办核实后再交给客户')
      }
      else
        setOutput(
          d.rows
            .map(
              (row: any) =>
                (data.clients.find((c: any) => c.tenant_id === row.tenant)?.name || row.tenant) +
                ' · ' +
                row.end +
                ' · ' +
                ((
                  {
                    active: '有效',
                    remind30: '30 天提醒',
                    remind7: '7 天提醒',
                    expired: '今日到期',
                    grace: '宽限期',
                    pause: '已超过宽限期',
                  } as Record<string, string>
                )[row.state] || row.state),
            )
            .join('\n') || '暂无启用期限管理的客户',
        )
      window.scrollTo(0, 0)
    } catch {
      setMessage('请求中断，请检查操作结果后重试')
    } finally {
      setBusy(false)
    }
  }
  const save = async (body: any) => {
    setBusy(true)
    setOutput('')
    try {
      const r = await fetch('/api/platform/commercial', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const d = await r.json()
      if (r.ok && d.txtValue) setOutput('TXT ' + d.txtName + '\n' + d.txtValue)
      setMessage(
        r.ok
          ? d.status === 'submitted'
            ? '已提交 Google，收录结果待确认'
            : d.status || d.state
              ? '操作结果：' + stateLabel(d.status || d.state) + (d.error ? ' · ' + d.error : '')
              : '已保存'
          : d.message || '保存失败',
      )
      if (r.ok) {
        if (body.action === 'catalog') {
          setEditing(null)
          setCover('')
          setTemplate('')
        }
        if (body.action === 'client') { setClient(null); setClientTenant('') }
        if(!await load()) setMessage('已保存，但列表刷新失败，请点击重新读取；无需重复保存')
      }
      return r.ok
    } catch {
      setMessage('网络错误，请重试')
      return false
    } finally {
      setBusy(false)
    }
  }
  const saveFinancial = async (body: Record<string, unknown>) => {
    const fingerprint = JSON.stringify(body)
    let entry = financialRequests.current.get(fingerprint)
    if (entry?.pending) return
    if (!entry) {
      entry = { id: crypto.randomUUID(), pending: false }
      financialRequests.current.set(fingerprint, entry)
    }
    entry.pending = true
    const saved = await save({ ...body, requestId: entry.id })
    entry.pending = false
    if (saved) {
      financialRequests.current.delete(fingerprint)
      setKind('build')
      setReversal('')
      setService('')
      setRevision((v) => v + 1)
    }
  }
  const fields = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    return new FormData(e.currentTarget)
  }
  const upload = async (file?: File, target: 'cover' | 'logo' | 'qr' = 'cover') => {
    if (!file) return
    setUploading(true)
    try {
      const form = new FormData()
      form.set('file', file)
      const r = await fetch('/api/platform/commercial/assets', { method: 'POST', body: form })
      const d = await r.json()
      if (r.ok) {
        if (target === 'logo') setLogo(d.id)
        else if (target === 'qr') setQrAsset(d.id)
        else setCover(d.id)
      } else setMessage(d.message)
    } catch {
      setMessage('上传失败，请重试')
    } finally {
      setUploading(false)
    }
  }
  return (
    <main className="commercial-console">
      <aside className="console-sidebar">
        <Link className="console-brand" href="/workspace/companies">
          <span><Layers3 size={21}/></span>NovaSite<small>工作空间</small>
        </Link>
        <p className="console-nav-label">平台管理</p>
        <nav aria-label="超级管理员">
          {tabs.map((name,i)=>{
            const Icon=[Building2,Rocket,ShieldCheck,Wallet,LayoutGrid,Settings2][i]
            return <button key={name} aria-pressed={tab===name} onClick={()=>show(name)}>
              <Icon size={18}/><span>{name}</span><ChevronRight size={14}/>
            </button>
          })}
        </nav>
        <div className="console-sidebar-bottom">
          <Link href="/showcase" target="_blank"><Globe2 size={17}/>模板展示中心<ArrowUpRight size={15}/></Link>
          <Link href="/workspace/companies"><Building2 size={17}/>返回公司列表</Link>
          <span><i/>超级管理员</span>
        </div>
      </aside>
      <div className="console-content">
        <header className="console-topbar">
          <span>NovaSite <ChevronRight size={13}/> 超级管理员</span>
          <Link href="/workspace/companies">进入公司工作台 <ArrowUpRight size={14}/></Link>
        </header>
        <div className="console-page-heading">
          <div><p>工作空间 / 平台管理</p><h1>{tab}</h1>
          <span>{{
            '客户档案':'从客户建档到交付，清楚掌握每一个网站的进度。',
            '开通客户网站':'选择模板，为新客户创建网站和专属管理账号。',
            '账号、域名与服务':'管理客户账号、正式域名、网站收录和服务期限。',
            '登记收款':'如实记录建站款与续费款，随时查看收款明细。',
            '模板目录':'维护模板截图、行业分类和公开展示状态。',
            '展示设置':'让客户看到统一的品牌、套餐与联系方式。',
          }[tab]}</span></div>
          <Link className="console-preview-link" href="/showcase" target="_blank">
            查看模板中心 <ArrowUpRight size={16}/>
          </Link>
        </div>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {!data && loadState==='loading' && <p className="console-loading" role="status">正在读取管理数据…</p>}
      {loadState==='failed' && <div className="console-loading" role="region" aria-label="管理数据加载失败" aria-live="polite">
        <p>{data?'当前显示上次读取的数据，请刷新后再继续操作。':'管理数据尚未加载，请重试。'}</p>
        <button type="button" onClick={()=>void load()}>重新读取</button>
      </div>}
      {data && (
        <>
          <div className="metrics">
            {[
              ['本月实收', currency(data.summary.month)],
              ['累计实收', currency(data.summary.total)],
              ['已建档客户', data.summary.clients],
              ['30 天内到期', data.summary.expiring],
            ].map(([title, value]) => (
              <div key={title}>
                <span>{title}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          {output && (
            <section className="result">
              <textarea
                aria-label="操作结果"
                readOnly
                value={output}
                rows={output.includes('\n') ? 7 : 2}
                onFocus={(e) => e.target.select()}
              />
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(output)
                    setMessage('已复制')
                  } catch {
                    setMessage('请选中文本手动复制')
                  }
                }}
              >
                复制
              </button>
              <button onClick={() => setOutput('')}>关闭</button>
            </section>
          )}
          {(tab === tabs[2] || tab === tabs[3]) && (
            <section>
              <label>
                当前客户{' '}
                <select disabled={busy} value={selected} onChange={(e) => choose(e.target.value)}>
                  <option value="">请选择公司</option>
                  {data.clients.map((c: any) => (
                    <option key={c.tenant_id} value={c.tenant_id}>
                      {c.name} · {c.slug}
                    </option>
                  ))}
                </select>
              </label>
              {current && (
                <p>
                  {current.email || '待开通账号'} · {current.primary_domain || '尚未发布正式域名'} ·{' '}
                  {current.end_on || '无期限'}
                </p>
              )}
            </section>
          )}
          <section hidden={tab !== tabs[4]}>
            <h2>模板目录</h2>
            <Link href="/showcase" target="_blank">
              查看展示中心
            </Link>
            <p className="console-catalog-caption">已登记 {data.catalog.length} 套模板，可预览、编辑或调整展示状态。</p>
            <ConsoleForm
              id="template-catalog-editor"
              hidden={!editing && templates.every(t=>data.catalog.some((c:any)=>c.template_id===t.id))}
              key={editing?.id || 'new'}
              onSubmit={(e) => {
                const f = fields(e)
                void save({
                  action: 'catalog',
                  templateId: Number(f.get('templateId')),
                  code: f.get('code'),
                  name: f.get('name'),
                  category: f.get('category'),
                  summary: f.get('summary'),
                  locale: f.get('locale'),
                  coverId: cover || editing?.cover_id,
                  visible: f.has('visible'),
                  featured: f.has('featured'),
                  sortOrder: Number(f.get('sortOrder')),
                })
              }}
            >
              <select
                name="templateId"
                required
                value={template}
                onChange={(e) => setTemplate(e.target.value)}
              >
                <option value="">选择已实现模板</option>
                {templates
                  .filter((t) =>
                    editing
                      ? t.id === editing.template_id
                      : !data.catalog.some((i: any) => i.template_id === t.id),
                  )
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
              <input
                name="code"
                placeholder="三位编号"
                pattern="[0-9]{3}"
                required
                defaultValue={editing?.code}
                readOnly={Boolean(editing)}
              />
              <input
                name="name"
                placeholder="公开名称"
                required
                defaultValue={editing?.display_name}
              />
              <input
                name="category"
                placeholder="行业分类"
                required
                defaultValue={editing?.category}
              />
              <input name="summary" placeholder="公开说明" defaultValue={editing?.summary} />
              <select name="locale" defaultValue={editing?.locale || 'zh'}>
                {['zh', 'en', 'es', 'ar', 'id', 'de'].map((l) => (
                  <option key={l} value={l}>{languageNames[l] || l}</option>
                ))}
              </select>
              <input name="sortOrder" type="number" defaultValue={editing?.sort_order || 0} />
              <label>
                已确认素材授权的截图{' '}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void upload(e.target.files?.[0])}
                />
              </label>
              <label>
                <input type="checkbox" name="featured" defaultChecked={editing?.featured} /> 推荐
              </label>
              <label>
                <input type="checkbox" name="visible" defaultChecked={editing?.visible} />{' '}
                已核验并上架
              </label>
              <button disabled={busy || uploading}>保存目录</button>
              {editing && (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null)
                    setTemplate('')
                    setCover('')
                  }}
                >
                  取消编辑
                </button>
              )}
            </ConsoleForm>
            <div className="console-catalog-grid">{data.catalog.map((i: any) => (
              <div className="console-template-card" key={i.id}>
                <Link href={'/showcase/'+i.code} target="_blank" aria-label={'预览 '+i.display_name}>
                  <img src={'/showcase/assets/'+i.cover_id} alt={i.display_name} width="440" height="280" loading="lazy"/>
                </Link>
                <div className="console-template-copy">
                <small>#{i.code} · {i.category}<span>{i.visible ? '已上架' : '已下架'}</span></small>
                <h3>{i.display_name}</h3>
                <div className="console-template-actions">
                <Link href={'/showcase/'+i.code} target="_blank">预览 <ArrowUpRight size={13}/></Link>
                <button disabled={busy}
                  onClick={() => {
                    setEditing(i)
                    setTemplate(String(i.template_id))
                    setCover('')
                    requestAnimationFrame(()=>document.getElementById('template-catalog-editor')?.scrollIntoView({behavior:'smooth',block:'start'}))
                  }}
                >
                  编辑
                </button>
                <button disabled={busy}
                  onClick={() =>
                    void save({
                      action: 'catalog',
                      templateId: i.template_id,
                      code: i.code,
                      name: i.display_name,
                      category: i.category,
                      summary: i.summary,
                      locale: i.locale,
                      coverId: i.cover_id,
                      featured: i.featured,
                      sortOrder: i.sort_order,
                      visible: !i.visible,
                    })
                  }
                >
                  {i.visible ? '下架' : '上架'}
                </button>
                </div></div>
              </div>
            ))}</div>
          </section>
          <section hidden={tab !== tabs[5]}>
            <h2>展示设置</h2>
            <ConsoleForm
              onSubmit={(e) => {
                const f = fields(e)
                void save({
                  action: 'settings',
                  brandName: f.get('brand'),
                  logoId: logo || data.settings.logo_id,
                  contactQrAssetId: qrAsset || data.settings.contact_qr_asset_id,
                  taobaoUrl: f.get('taobao'),
                  contactText: f.get('contact'),
                  showPrices: f.has('prices'),
                  basicPrice: yuanToFen(f.get('basic')),
                  proPrice: yuanToFen(f.get('pro')),
                  proDescription: f.get('description'),
                  plansConfig: {
                    basic: yuanToFen(f.get('basic')),
                    standard: yuanToFen(f.get('standard')),
                    export: yuanToFen(f.get('export')),
                    growth: yuanToFen(f.get('growth')),
                  },
                })
              }}
            >
              <label>
                公开标识{' '}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void upload(e.target.files?.[0], 'logo')}
                />
              </label>
              <label>
                客服微信二维码{' '}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void upload(e.target.files?.[0], 'qr')}
                />
              </label>
              <input name="brand" required defaultValue={data.settings.brand_name} />
              <input
                name="contact"
                placeholder="公开联系方式（微信号/电话）"
                defaultValue={data.settings.contact_text}
              />
              <input
                name="taobao"
                type="url"
                placeholder="淘宝/拼多多店铺链接（选填）"
                defaultValue={data.settings.taobao_url || ''}
              />
              <input
                name="basic"
                type="number"
                min="0"
                step=".01"
                required
                aria-label="A 档启航双语版价格"
                defaultValue={(data.settings.plans_config?.basic ?? data.settings.basic_price_fen ?? 39900) / 100}
              />
              <input
                name="standard"
                type="number"
                min="0"
                step=".01"
                required
                aria-label="B 档出海多语版价格"
                defaultValue={(data.settings.plans_config?.standard ?? 66600) / 100}
              />
              <input
                name="export"
                type="number"
                min="0"
                step=".01"
                required
                aria-label="C 档全域 GEO 旗舰版价格"
                defaultValue={(data.settings.plans_config?.export ?? 89900) / 100}
              />
              <input
                name="growth"
                type="number"
                min="0"
                step=".01"
                required
                aria-label="D 档全案尊享定制版价格"
                defaultValue={(data.settings.plans_config?.growth ?? 168000) / 100}
              />
              <input
                name="pro"
                type="number"
                min="0"
                step=".01"
                required
                aria-label="E 档定制版起步价"
                defaultValue={(data.settings.pro_price_fen ?? 98000) / 100}
              />
              <input name="description" required defaultValue={data.settings.pro_description} />
              <label>
                <input type="checkbox" name="prices" defaultChecked={data.settings.show_prices} />
                显示价格
              </label>
              <button disabled={busy || uploading}>保存</button>
            </ConsoleForm>
            <div className="release-checklist">
              <h3>上线前检查</h3>
              <p>这里检查配置格式和收件字段。正式域名、邮件收件、Google 授权和备份恢复需要在服务器实际验收。</p>
              <p><strong>询盘收件字段 · {data.recipientReady?'已就绪':'待迁移'}</strong> {!data.recipientReady && '请先备份并完成数据库迁移，再逐站确认收件邮箱。'}</p>
              {data.readiness?.map((item: any)=><div key={item.id}>
                <div><strong>{item.label}</strong><p>{item.detail}</p>
                  {item.issues?.length > 0 && <details><summary>查看待办（{item.issues.length}）</summary>
                    <ul>{item.issues.map((issue:string)=><li key={issue}>{issue}</li>)}</ul></details>}</div>
                <span className={item.configured?'configured':'not-configured'}>{item.configured?'已配置，待实际验收':'待配置'}</span>
              </div>)}
            </div>
          </section>
          <section hidden={tab !== tabs[1]}>
            <h2>开通客户网站</h2>
            <ConsoleForm
              onSubmit={async (e) => {
                const f = fields(e)
                const form = e.currentTarget
                if (busy) return
                const key = JSON.stringify([...f])
                if (request.current.key !== key) request.current = { key, id: crypto.randomUUID() }
                const id = request.current.id
                setBusy(true)
                setOutput('')
                try {
                  const preset = String(f.get('modulePreset') || 'basic_site')
                  const modules =
                    preset === 'site_geo'
                      ? ['website', 'geo', 'knowledge']
                      : preset === 'site_video'
                        ? ['website', 'video']
                        : ['website']
                  const r = await fetch('/api/platform/commercial', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({
                      action: 'provision',
                      requestId: id,
                      name: f.get('name'),
                      slug: f.get('slug'),
                      customerAccount: f.get('customerAccount'),
                      customerPassword: f.get('customerPassword'),
                      email: f.get('email'),
                      templateId: Number(f.get('template')),
                      plan: f.get('plan') || 'basic',
                      modules,
                      dealFen: yuanToFen(f.get('deal') || null),
                      contactName: f.get('contactName'),
                      contactMethod: f.get('contact'),
                      source: f.get('source'),
                      locales: f.getAll('locale').length ? f.getAll('locale') : ['zh'],
                      startOn: f.get('start'),
                      endOn: f.get('end'),
                    }),
                  })
                  const d = await r.json()
                  if (r.ok) {
                    form.reset()
                    request.current = { key: '', id: '' }
                    choose(String(d.tenantId))
                    if (d.credentials) {
                      setOutput(
                        `后台地址：${location.origin}/login\n登录账号：${d.credentials.account}\n登录密码：已按您设置生效`,
                      )
                      setMessage('网站与客户账号已开通，可直接将后台地址和账号密码发给客户登录')
                    } else {
                      setOutput(d.invitation ? new URL(d.invitation.path, location.origin).href : '')
                      setMessage(
                        d.invitation
                          ? '网站和账号已创建，网站仍在建设中。请单独复制设密链接，24 小时内有效'
                          : '已开通过，如未收到链接请重发',
                      )
                    }
                    await load()
                  } else setMessage(d.message || '开通失败，可用同一请求重试')
                } catch {
                  setMessage('连接中断，请先查阅客户档案，再按原资料重试')
                } finally {
                  setBusy(false)
                }
              }}
            >
              <input name="name" required placeholder="公司名称（必填）" />
              <input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="站点标识，如 dexin-gujian（必填）" />
              <select name="template" required>
                <option value="">选择模板（必填）</option>
                {templates
                  .filter((t) =>
                    data.catalog.some(
                      (c: any) => c.template_id === t.id && c.visible && c.reviewed_at,
                    ),
                  )
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
              <select name="modulePreset" defaultValue="basic_site">
                <option value="basic_site">客户后台功能：仅独立站管理</option>
                <option value="site_geo">客户后台功能：独立站 + GEO优化 + 企业知识库</option>
                <option value="site_video">客户后台功能：独立站 + AI云剪辑</option>
              </select>
              <input name="customerAccount" required placeholder="客户登录账号（用户名或邮箱，必填）" />
              <input name="customerPassword" required minLength={6} placeholder="客户初始密码（至少6位，由您自定）" />
              <label>
                到期日（默认可留空）
                <input name="end" type="date" />
              </label>
              <details style={{ gridColumn: '1 / -1', marginTop: 4 }}>
                <summary style={{ cursor: 'pointer', fontWeight: 600 }}>更多选填信息（语言版本 / 联系人 / 成交额 / 激活链接方式）</summary>
                <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
                  <input name="email" type="email" placeholder="客户邮箱（仅用于发送设密链接时填写，可留空）" />
                  <select name="plan" defaultValue="basic">
                    <option value="basic">内部记录档：基础启航</option>
                    <option value="standard">内部记录档：双语标准</option>
                    <option value="export">内部记录档：多语获客</option>
                    <option value="growth">内部记录档：全域增长</option>
                    <option value="custom">内部记录档：定制</option>
                  </select>
                  <input name="deal" type="number" min="0" step=".01" placeholder="成交金额（元，选填）" />
                  <input name="contactName" placeholder="联系人（选填）" />
                  <input name="contact" placeholder="联系方式（选填）" />
                  <input name="source" placeholder="来源，如 淘宝 / 微信（选填）" />
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    {localeOptions.map(({ code: l, label }, i) => (
                      <label key={l}>
                        <input name="locale" type="checkbox" value={l} defaultChecked={i === 0} />
                        {label}
                      </label>
                    ))}
                  </div>
                  <label>
                    开通日
                    <input name="start" type="date" />
                  </label>
                </div>
              </details>
              <button disabled={busy}>一键开通客户网站与账号</button>
            </ConsoleForm>
          </section>
          <section hidden={tab !== tabs[0]}>
            <h2>客户档案</h2>
            <div className="console-filter-bar">
              <input
                aria-label="搜索客户名称、标识或联系人"
                placeholder="搜索公司名 / 标识 / 域名…"
                type="search"
                value={clientQuery}
                onChange={(e) => setClientQuery(e.target.value)}
              />
              <select
                aria-label="按站点状态筛选"
                value={clientStatusFilter}
                onChange={(e) => setClientStatusFilter(e.target.value)}
              >
                <option value="">全部状态</option>
                <option value="building">建设中</option>
                <option value="published">已发布</option>
                <option value="suspended">已暂停</option>
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  readOutput('/api/platform/commercial', { action: 'lifecycle-preview' })
                }
              >
                期限只读试算
              </button>
            </div>
            <div className="client-list">
              {data.clients
                .filter((c: any) => {
                  if (clientStatusFilter && c.status !== clientStatusFilter) return false
                  const q = clientQuery.trim().toLowerCase()
                  if (!q) return true
                  return [c.name, c.slug, c.primary_domain, c.contact_name, c.email]
                    .join(' ')
                    .toLowerCase()
                    .includes(q)
                })
                .map((c: any) => {
                const paid = buildReceiptsTotal(data.ledger.filter((r: any) => r.tenant_id === c.tenant_id))
                return (
                  <article key={c.tenant_id}>
                    <div>
                      <strong>
                        {c.name}{' '}
                        <span className={`console-badge badge-${c.status || 'building'}`}>
                          {c.status === 'published' ? '已发布' : c.status === 'suspended' ? '已暂停' : '建设中'}
                        </span>
                      </strong>
                      <small>
                        #{c.tenant_id} · {c.slug} · {planLabel(c.plan)}
                      </small>
                      <small>
                        {c.code ? '#' + c.code + ' ' + c.display_name : '未关联目录'} ·{' '}
                        {c.primary_domain || '待绑定域名'}
                        {data.usage?.[c.tenant_id] ? (
                          <> · AI翻译 {data.usage[c.tenant_id].translationCalls}次/{data.usage[c.tenant_id].translationChars}字 · GEO {data.usage[c.tenant_id].geoArticles}篇</>
                        ) : null}
                      </small>
                    </div>
                    <div>
                      {
                        (
                          {
                            preparing: '准备',
                            building: '搭建',
                            review: '看稿',
                            delivered: '交付',
                          } as Record<string, string>
                        )[c.project_stage]
                      }{' '}
                      ·{' '}
                      {c.status === 'published'
                        ? '已发布'
                        : c.status === 'suspended'
                          ? '已暂停'
                          : '建设中'}
                      <small className={c.lifecycle_enabled && c.remaining <= 30 ? 'warning' : ''}>
                        {c.end_on ? c.end_on + ' 到期' : '无期限'}{' '}
                        {c.lifecycle_enabled
                          ? c.remaining === 0
                            ? '今天到期'
                            : c.remaining < 0
                              ? '已过期 ' + -c.remaining + ' 天'
                              : c.remaining <= 30
                                ? '还有 ' + c.remaining + ' 天'
                                : ''
                          : '未启用自动管理'}
                      </small>
                      <small>
                        建站实收 {currency(paid)} / 成交 {currency(c.deal_fen)} · {c.deal_fen===0?'无需收款':paid>=c.deal_fen?'已收齐':paid>0?'部分收款':'未收款'}
                      </small>
                    </div>
                    <div>
                      <a
                        href={'/workspace/' + c.slug + '/website/analytics'}
                        onClick={() => {
                          document.cookie =
                            'payload-tenant=' +
                            c.tenant_id +
                            '; Max-Age=31536000; Path=/; SameSite=Lax' +
                            (location.protocol === 'https:' ? '; Secure' : '')
                        }}
                      >
                        工作台
                      </a>{' '}
                      <a
                        target="_blank"
                        rel="noreferrer"
                        href={'/s/' + c.slug + '/' + c.default_locale}
                      >
                        预览
                      </a>
                      <button
                        onClick={() => {
                          setClient(c)
                          requestAnimationFrame(() =>
                            document.getElementById('client-editor')?.scrollIntoView(),
                          )
                        }}
                      >
                        编辑
                      </button>
                      {[2, 3].map((i) => (
                        <button
                          key={i}
                          onClick={() => {
                            choose(String(c.tenant_id))
                            show(tabs[i])
                          }}
                        >
                          {i === 2 ? '管理服务' : '收款'}
                        </button>
                      ))}
                    </div>
                  </article>
                )
              })}
            </div>
            {!data.clients.length && <p>已有 {data.companies.length} 家公司可继续管理。请在下方选择公司补充客户档案，或使用“开通客户网站”创建新客户。</p>}
            <h3 id="client-editor">{client ? '编辑 ' + client.name : '为已有公司建档'}</h3>
            <ConsoleForm
              key={client?.tenant_id || 'new-'+clientTenant}
              onSubmit={(e) => {
                const f = fields(e)
                void save({
                  action: 'client',
                  revision: client?.revision,
                  tenantId: Number(f.get('tenant')),
                  contactName: f.get('name'),
                  contactMethod: f.get('contact'),
                  source: f.get('source'),
                  plan: f.get('plan'),
                  dealFen: yuanToFen(f.get('deal')),
                  stage: f.get('stage'),
                  note: f.get('note'),
                  startOn: f.get('start'),
                  endOn: f.get('end'),
                  deliveredOn: f.get('delivered'),
                  lifecycleEnabled: f.has('enabled'),
                })
              }}
            >
              <select name="tenant" required value={client ? String(client.tenant_id) : clientTenant} aria-label="选择已有公司"
                onChange={(e) => { setClientTenant(e.target.value); setClient(data.clients.find((c: any) => c.tenant_id === Number(e.target.value)) || null) }}>
                <option value="">选择要建档的公司</option>
                {data.companies.map((company: any) => <option key={company.id} value={company.id}>{company.name} · {company.slug}</option>)}
              </select>
              <input name="name" placeholder="客户姓名" defaultValue={client?.contact_name} />
              <input name="contact" placeholder="联系方式" defaultValue={client?.contact_method} />
              <input name="source" placeholder="来源" defaultValue={client?.source} />
              <select name="plan" defaultValue={client?.plan || 'basic'}>
                <option value="basic">基础启航版</option>
                <option value="standard">中英双语标准版</option>
                <option value="export">外贸多语获客版</option>
                <option value="growth">外贸全域增长版</option>
                <option value="custom">参考站定制版</option>
                <option value="pro">专业版 (旧)</option>
              </select>
              <input
                name="deal"
                type="number"
                min="0"
                step=".01"
                required
                defaultValue={(client?.deal_fen || 0) / 100}
              />
              <select name="stage" defaultValue={client?.project_stage || 'preparing'}>
                {['preparing', 'building', 'review', 'delivered'].map((s, i) => (
                  <option key={s} value={s}>
                    {['准备', '搭建', '看稿', '交付'][i]}
                  </option>
                ))}
              </select>
              {(['start', 'end', 'delivered'] as const).map((s, i) => (
                <label key={s}>
                  {['开通日', '到期日', '交付日'][i]}
                  <input
                    type="date"
                    name={s}
                    defaultValue={String(client?.[s + '_on'] || '').slice(0, 10)}
                  />
                </label>
              ))}
              <input name="note" placeholder="内部备注" defaultValue={client?.internal_note} />
              <label>
                <input type="checkbox" name="enabled" defaultChecked={client?.lifecycle_enabled} />
                启用期限管理
              </label>
              <button>保存档案</button>
            </ConsoleForm>
            {client && <button onClick={() => { setClient(null); setClientTenant('') }}>取消编辑</button>}
          </section>
          <section hidden={tab !== tabs[2] || !current} key={selected + '2'}>
            <h2>账号、域名与服务</h2>
            {current ? (
              <div className="console-stepper" aria-label="上线交付进度">
                {[
                  { label: '1. 账号开通', done: Boolean(current.email) },
                  { label: '2. 询盘收件确认', done: Boolean(current.notification_confirmed_at) },
                  { label: '3. 正式域名发布', done: Boolean(primary && current.status === 'published') },
                  { label: '4. 登记交付日期', done: Boolean(current.delivered_on) },
                  { label: '5. 标记已交付', done: current.project_stage === 'delivered' },
                ].map((step) => (
                  <span key={step.label} className={step.done ? 'is-done' : ''}>
                    {step.done ? '✓ ' : '○ '}
                    {step.label}
                  </span>
                ))}
              </div>
            ) : null}
            <div className="console-card-grid">
              <div className="console-subcard">
                <h3>1. 客户账号密码与后台功能权限</h3>
                <ConsoleForm
                  key={'creds-' + selected}
                  onSubmit={async (e) => {
                    const f = fields(e)
                    const account = String(f.get('account') || '').trim()
                    const password = String(f.get('password') || '')
                    const r = await fetch('/api/platform/commercial', {
                      method: 'POST',
                      headers: { 'content-type': 'application/json' },
                      body: JSON.stringify({
                        action: 'set-credentials',
                        tenantId: Number(f.get('tenant')),
                        account,
                        password,
                      }),
                    })
                    const d = await r.json()
                    if (r.ok) {
                      setOutput(`后台地址：${location.origin}/login\n登录账号：${d.account}\n登录密码：已更新为您设置的值`)
                      setMessage(`客户账号已${d.updated ? '更新' : '创建'}，可直接发给客户登录`)
                      await load()
                    } else {
                      setMessage(d.message || '账号设置失败')
                    }
                  }}
                >
                  {tenantField}
                  <input name="account" required placeholder="客户登录账号（用户名或邮箱）" defaultValue={current?.email || ''} />
                  <input name="password" required minLength={6} placeholder="设置/重置密码（至少6位）" />
                  <button disabled={busy}>保存客户账号与密码</button>
                </ConsoleForm>
                <ConsoleForm
                  key={'mods-' + selected + '-' + JSON.stringify(current?.modules || [])}
                  onSubmit={(e) => {
                    const f = fields(e)
                    const preset = String(f.get('modulePreset') || 'basic_site')
                    const modules =
                      preset === 'site_geo'
                        ? ['website', 'geo', 'knowledge']
                        : preset === 'site_video'
                          ? ['website', 'video']
                          : ['website']
                    void save({
                      action: 'update-modules',
                      tenantId: Number(f.get('tenant')),
                      modules,
                    })
                  }}
                >
                  {tenantField}
                  <select
                    name="modulePreset"
                    defaultValue={
                      Array.isArray(current?.modules) && current.modules.includes('video')
                        ? 'site_video'
                        : Array.isArray(current?.modules) && (current.modules.includes('geo') || current.modules.includes('knowledge'))
                          ? 'site_geo'
                          : 'basic_site'
                    }
                  >
                    <option value="basic_site">仅独立站管理后台</option>
                    <option value="site_geo">独立站 + GEO优化 + 企业知识库</option>
                    <option value="site_video">独立站 + AI云剪辑</option>
                  </select>
                  <button disabled={busy}>保存后台功能档位</button>
                </ConsoleForm>
                <details style={{ marginTop: 10 }}>
                  <summary style={{ cursor: 'pointer', fontSize: 13 }}>低频选项：询盘收件确认 / 24h 设密链接</summary>
                  <div style={{ marginTop: 10, display: 'grid', gap: 10 }}>
                    {!data.recipientReady ? <p className="console-subcard-note">收件地址暂不可保存。请先完成询盘收件字段迁移，网站公开邮箱保持不变。</p> : <>
                    <ConsoleForm key={'recipient-'+current?.revision} onSubmit={e=>{
                      const f=fields(e)
                      void save({action:'notification-recipient',tenantId:Number(selected),revision:current?.revision,email:f.get('recipient'),confirmed:f.has('confirmed')})
                    }}>
                      <input name="recipient" type="email" aria-label="询盘收件邮箱（超管确认）" required defaultValue={current?.notification_email || ''}/>
                      <label><input name="confirmed" type="checkbox" required/>已与客户核对该收件邮箱</label>
                      <button disabled={busy}>确认收件地址</button>
                    </ConsoleForm>
                    <p className="console-subcard-note">{current?.notification_confirmed_at?'收件地址已由超管确认，客户修改网站公开邮箱不会改变通知收件人。':'询盘通知收件人待超管确认；确认地址不会立即发送邮件。'}</p></>}
                    <ConsoleForm
                      onSubmit={async (e) => {
                        const f = fields(e)
                        await readOutput('/api/platform/commercial', {
                          action: 'invite',
                          tenantId: Number(f.get('tenant')),
                          email: f.get('email'),
                        })
                      }}
                    >
                      {tenantField}
                      <input
                        name="email"
                        type="email"
                        required
                        placeholder="登录邮箱"
                        defaultValue={current?.email}
                      />
                      <button disabled={busy}>生成或重发设密链接</button>
                    </ConsoleForm>
                  </div>
                </details>
              </div>

              <div className="console-subcard">
                <h3>2. 正式域名与 Google 收录</h3>
                <ConsoleForm
                  onSubmit={(e) => {
                    const f = fields(e)
                    void save({
                      action: f.get('action'),
                      tenantId: Number(f.get('tenant')),
                      hostname: f.get('host'),
                      kind: f.get('kind'),
                    })
                  }}
                >
                  {tenantField}
                  <input name="host" required placeholder="正式域名" />
                  <select name="kind">
                    <option value="primary">主域</option>
                    <option value="alias">别名</option>
                  </select>
                  <select name="action">
                    {[
                      'domain-add',
                      'domain-verify',
                      'domain-publish',
                      'domain-alias',
                      'domain-disable',
                    ].map((a, i) => (
                      <option key={a} value={a}>
                        {['登记', '核验', '发布主域', '启用别名', '停用绑定'][i]}
                      </option>
                    ))}
                  </select>
                  <button disabled={busy}>执行</button>
                </ConsoleForm>
                <ConsoleForm
                  onSubmit={(e) => {
                    const f = fields(e)
                    const tenant = Number(f.get('tenant'))
                    if (f.get('action') === 'authorize') {
                      location.assign('/api/platform/search/authorize?tenant=' + tenant)
                      return
                    }
                    void save({
                      action: String(f.get('action')).startsWith('index-')
                        ? 'indexing'
                        : f.get('action'),
                      tenantId: tenant,
                      enabled: f.get('action') === 'index-on',
                      retryUnknown: f.has('retryUnknown'),
                    })
                  }}
                >
                  {tenantField}
                  <select name="action">
                    <option value="index-on">开启收录</option>
                    <option value="index-off">关闭收录</option>
                    <option value="authorize">Google 授权</option>
                    <option value="google-submit">提交站点地图</option>
                  </select>
                  <label>
                    <input type="checkbox" name="retryUnknown" />
                    已核实未知结果，允许重试
                  </label>
                  <button disabled={busy}>执行 SEO 操作</button>
                </ConsoleForm>
                {data.domains
                  .filter((row: any) => String(row.tenant_id) === selected)
                  .map((d: any) => (
                    <p className="console-subcard-note" key={d.hostname}>
                      {d.hostname} · {d.kind==='primary'?'主域名':'别名'} · {stateLabel(d.state)} {d.last_error}
                      {d.txt && (
                        <small style={{ display: 'block' }}>
                          TXT　_novasite-verify.{d.hostname}　{d.txt}
                        </small>
                      )}
                    </p>
                  ))}
                {data.connections
                  .filter((row: any) => String(row.tenant_id) === selected)
                  .map((c: any) => (
                    <p className="console-subcard-note" key={c.tenant_id}>
                      GSC 公司 {c.tenant_id} · {c.property_url}
                    </p>
                  ))}
                {data.submissions
                  .filter((row: any) => String(row.tenant_id) === selected)
                  .map((s: any, i: number) => (
                    <p className="console-subcard-note" key={i}>
                      地图 {s.sitemap_url} · {stateLabel(s.status)} · {String(s.submitted_at)} {s.error_summary}
                    </p>
                  ))}
                {primary && current?.status==='published' && <div className="sitemap-tools">
                  <h3>正式站点地图</h3>
                  <p>{'https://'+primary.hostname+'/sitemap.xml'}</p>
                  <button type="button" onClick={async()=>{
                    const address='https://'+primary.hostname+'/sitemap.xml'
                    try {await navigator.clipboard.writeText(address);setMessage('站点地图地址已复制')}
                    catch {setOutput(address);setMessage('请选中上方地址手动复制')}
                  }}>复制站点地图地址</button>
                  <a href={'https://'+primary.hostname+'/sitemap.xml'} target="_blank" rel="noreferrer">查看站点地图</a>
                  <p>开启收录后检查地图内容，再提交 Google。提交成功后，是否收录仍由 Google 决定。</p>
                </div>}
                {current && <p className="console-subcard-note">{current.seo_indexing_enabled ? '已允许搜索引擎收录' : '尚未允许搜索引擎收录'}</p>}
              </div>

              <div className="console-subcard">
                <h3>3. 服务期限与续费</h3>
                <ConsoleForm
                  onSubmit={(e) => {
                    const f = fields(e)
                    if (service === 'pause' && !confirm('确认暂停 ' + current.name + ' 的公开网站？'))
                      return
                    void saveFinancial({
                      action: f.get('action'),
                      tenantId: Number(f.get('tenant')),
                      endOn: f.get('end'),
                      paidAt: f.get('paid'),
                      amountFen: yuanToFen(f.get('amount')),
                    })
                  }}
                >
                  {tenantField}
                  <select
                    required
                    name="action"
                    value={service}
                    onChange={(e) => setService(e.target.value)}
                  >
                    <option value="">选择服务操作</option>
                    <option value="pause">暂停</option>
                    <option value="resume">恢复</option>
                    <option value="renew">续费</option>
                  </select>
                  {service === 'renew' && (
                    <>
                      <input required name="end" type="date" aria-label="新到期日" />
                      <input name="paid" type="date" aria-label="收款日" required />
                      <input name="amount" type="number" min="0" step="0.01" required placeholder="续费金额" />
                    </>
                  )}
                  <button disabled={busy}>执行</button>
                </ConsoleForm>
              </div>

              <div className="console-subcard">
                <h3>4. 快速交付与资产工具</h3>
                <ConsoleForm
                  onSubmit={async (e) => {
                    const form = e.currentTarget
                    const f = new FormData(form)
                    setBusy(true)
                    setMessage('')
                    setOutput('')
                    try {
                      const res = await fetch('/api/platform/commercial/import-workbook', {
                        method: 'POST',
                        body: f,
                      })
                      const d = await res.json().catch(() => ({}))
                      if (res.ok) {
                        setOutput(
                          `导入完成：新建分类 ${d.createdCategories} 个，产品草稿 ${d.createdProducts} 个，FAQ ${d.createdFaqs} 条` +
                            (d.warnings?.length ? `\n\n提示：\n${d.warnings.join('\n')}` : ''),
                        )
                        form.reset()
                      } else {
                        setMessage(d.message || 'Excel 导入失败')
                      }
                    } catch {
                      setMessage('导入请求失败，请检查网络或文件格式')
                    } finally {
                      setBusy(false)
                    }
                  }}
                >
                  <input type="hidden" name="tenantId" value={selected} />
                  <label>
                    一键导入《客户建站资料收集表.xlsx》
                    <input name="file" type="file" accept=".xlsx" required />
                  </label>
                  <button disabled={busy}>解析并导入产品与 FAQ 草稿</button>
                </ConsoleForm>
                <div className="console-export-box">
                  <div>
                    <strong>任意客户网站源码导出（不限套餐）</strong>
                    <small>超级管理员可自由选择平台任意公司，一键导出独立静态网站源码包 (.zip)。</small>
                    <select
                      aria-label="选择要导出的公司"
                      value={exportTarget}
                      onChange={(e) => setExportTenantId(e.target.value)}
                      style={{ marginTop: 8, maxWidth: 320 }}
                    >
                      {(data.companies || []).map((co: any) => (
                        <option key={co.id} value={String(co.id)}>
                          {co.name} ({co.slug})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <a
                      className="console-preview-link"
                      href={`/api/platform/commercial/export-source?tenant=${exportTarget}`}
                    >
                      导出客户网站源码 (.zip)
                    </a>
                  </div>
                </div>
                <ConsoleForm
                  onSubmit={async (e) => {
                    const f = fields(e)
                    await readOutput('/api/platform/commercial/delivery?tenant=' + f.get('tenant'))
                  }}
                >
                  {tenantField}
                  <button>预览交付信息</button>
                </ConsoleForm>
              </div>
            </div>
          </section>
          <section hidden={tab !== tabs[3] || !current} key={selected + '3' + revision}>
            <h2>登记收款</h2>
            <ConsoleForm
              onSubmit={(e) => {
                const f = fields(e)
                void saveFinancial({
                  action: 'receipt',
                  tenantId: Number(f.get('tenant')),
                  kind: f.get('kind'),
                  amountFen: yuanToFen(f.get('amount')),
                  paidAt: f.get('date'),
                  reversalOf: f.get('reversal'),
                })
              }}
            >
              {tenantField}
              <select
                name="kind"
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value)
                  setReversal('')
                }}
              >
                <option value="build">建站款</option>
                <option value="renewal">续费款</option>
                <option value="addon">加项款</option>
                <option value="reversal">冲正</option>
              </select>
              <input
                key={kind + reversal}
                defaultValue={original ? original.amount_fen / 100 : ''}
                readOnly={kind === 'reversal'}
                name="amount"
                type="number"
                min="0.01"
                step="0.01"
                required
                placeholder="金额"
              />
              <input name="date" aria-label="收款日期" type="date" required />
              {kind === 'reversal' && (
                <select
                  required
                  name="reversal"
                  value={reversal}
                  onChange={(e) => setReversal(e.target.value)}
                >
                  <option value="">请选择原收款</option>
                  {entries
                    .filter(
                      (r: any) =>
                        r.kind !== 'reversal' && !entries.some((v: any) => v.reversal_of === r.id),
                    )
                    .map((r: any) => (
                      <option key={r.id} value={r.id}>
                        {r.paid_at} · {currency(r.amount_fen)} · {r.id.slice(0, 8)}
                      </option>
                    ))}
                </select>
              )}
              <button disabled={busy}>登记</button>
            </ConsoleForm>
            <h3>收款记录</h3>
            {entries.length === 0 && <p>暂无收款记录</p>}
            {entries.map((r: any) => (
              <p key={r.id}>
                {r.paid_at}　
                {receiptKindLabel(r.kind)}　
                {currency(r.amount_fen)}　{r.id.slice(0, 8)}
              </p>
            ))}
          </section>
        </>
      )}
      </div>
    </main>
  )
}
