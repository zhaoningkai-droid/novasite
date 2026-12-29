'use client'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { yuanToFen, buildReceiptsTotal } from '@/platform/commercial/currency'
import { OFFERS, offerIds, type OfferId, type PriceTier, isOfferId } from '@/platform/commercial/offers'
import { planLabel, receiptKindLabel } from '@/platform/commercial/rules'
import { localeOptions } from '@/platform/site-locales'
import Link from 'next/link'
import './commercial.css'
import { ConsoleForm } from './ConsoleForm'
import {
  Building2, Wallet, LayoutGrid, Settings2,
  ArrowUpRight, ChevronRight, Globe2, Layers3, Plus, SlidersHorizontal,
} from 'lucide-react'

type Template = { id: number; key: string; name: string }

export function CommercialConsole({ templates }: { templates: Template[] }) {
  const [data, setData] = useState<any>(null)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [message, setMessage] = useState('')
  const [template, setTemplate] = useState('')
  const [cover, setCover] = useState('')
  const [logo, setLogo] = useState('')
  const [qrAsset, setQrAsset] = useState('')
  const [editing, setEditing] = useState<any>(null)
  const [client, setClient] = useState<any>(null)
  const [clientTenant, setClientTenant] = useState('')
  const [tab, setTab] = useState('客户与站点')
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState('')
  const [showCreateBox, setShowCreateBox] = useState(false)
  const [createOffer, setCreateOffer] = useState<OfferId>('pro')
  const [quotedPrice, setQuotedPrice] = useState('')
  const [quotedRenewal, setQuotedRenewal] = useState('')
  const [createTier, setCreateTier] = useState<PriceTier>('activity')
  const [editOffer, setEditOffer] = useState<OfferId>('pro')
  const [editPrice, setEditPrice] = useState('')
  const [editRenewal, setEditRenewal] = useState('')
  const [editTier, setEditTier] = useState<PriceTier>('activity')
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
    setSelected((prev) => (prev === id ? '' : id))
    setOutput('')
    setReversal('')
    setService('')
    setKind('build')
    setMessage('')
  }

  const tabs = ['客户与站点', '模板目录', '展示站设置', '收款与到期']
  const show = (name: string) => {
    setTab(name)
    setMessage('')
    setOutput('')
    window.scrollTo(0, 0)
  }

  const stateLabel = (value: string) =>
    ({
      pending: '待核验',
      verified: '已核验，待发布',
      active: '已启用',
      disabled: '已停用',
      queued: '处理中',
      submitted: '已提交，收录待确认',
      failed: '失败',
      unknown: '结果未知，需核实',
    } as Record<string, string>)[value] || value

  const siteStatusLabel = (value: string) =>
    ({ published: '已发布', building: '搭建中', suspended: '已暂停' } as Record<string, string>)[value] || value

  const languageNames: Record<string, string> = Object.fromEntries(localeOptions.map((item) => [item.code, item.label]))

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
      setTab('客户与站点')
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
          ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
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
      }
    } catch {
      setMessage('请求失败，请检查网络连接后重试')
    } finally {
      setBusy(false)
    }
  }

  const save = async (body: object) => {
    if (busy) return false
    setBusy(true)
    setMessage('')
    setOutput('')
    try {
      const r = await fetch('/api/platform/commercial', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const d = await r.json()
      if (r.ok) {
        setMessage('已保存并立即生效')
        setEditing(null)
        setClient(null)
        setTemplate('')
        setCover('')
        setLogo('')
        setQrAsset('')
        return await load()
      }
      setMessage(d.message || '保存失败')
      return false
    } catch {
      setMessage('保存失败，请检查网络连接后重试')
      return false
    } finally {
      setBusy(false)
    }
  }

  const saveFinancial = async (body: Record<string, unknown>) => {
    if (busy) return
    const fingerprint = JSON.stringify({ ...body, paidAt: body.paidAt || null })
    const existing = financialRequests.current.get(fingerprint)
    if (existing?.pending) return
    const id = existing?.id || crypto.randomUUID()
    financialRequests.current.set(fingerprint, { id, pending: true })
    const saved = await save({ ...body, requestId: id })
    const entry = financialRequests.current.get(fingerprint)
    if (entry) entry.pending = false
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

  const companies: any[] = data?.companies || []
  const clients: any[] = data?.clients || []
  const entitlementsMap: Record<string, any> = data?.entitlements || {}
  const accountsMap: Record<string, Array<{ id: number; name: string; email: string }>> = data?.companyAccounts || {}
  const selectedCompany = companies.find((c) => String(c.id) === selected)
  const selectedClient = clients.find((c) => String(c.tenant_id) === selected)
  const selectedEntitlement = selected ? entitlementsMap[selected] || { enableGeo: false, enableVideo: false, enableSocial: false } : null
  const primary = data?.domains?.find((d: any) => String(d.tenant_id) === selected && d.kind === 'primary' && d.state === 'active')
  const entries = data?.ledger?.filter((r: any) => String(r.tenant_id) === selected) || []
  const original = entries.find((r: any) => r.id === reversal)

  const filteredCompanies = companies.filter((co) => {
    const q = clientQuery.trim().toLowerCase()
    const matchText = !q || [co.name, co.slug, co.primaryDomain].filter(Boolean).join(' ').toLowerCase().includes(q)
    const matchStatus = !clientStatusFilter || co.status === clientStatusFilter
    return matchText && matchStatus
  })

  return (
    <main className="commercial-console">
      <aside className="console-sidebar">
        <Link className="console-brand" href="/workspace/companies">
          <span><Layers3 size={21} /></span>NovaSite<small>平台管理</small>
        </Link>
        <p className="console-nav-label">超级管理员</p>
        <nav aria-label="超级管理员">
          {tabs.map((name, i) => {
            const Icon = [Building2, LayoutGrid, Settings2, Wallet][i]
            return (
              <button key={name} aria-pressed={tab === name} onClick={() => show(name)}>
                <Icon size={18} />
                <span>{name}</span>
                <ChevronRight size={14} />
              </button>
            )
          })}
        </nav>
        <div className="console-sidebar-bottom">
          <Link href="/showcase" target="_blank"><Globe2 size={17} />客户模板站<ArrowUpRight size={15} /></Link>
          <Link href="/test" target="_blank"><LayoutGrid size={17} />内部全量模板<ArrowUpRight size={15} /></Link>
          <Link href="/workspace/account"><Settings2 size={17} />账号与服务</Link>
          <Link href="/workspace/companies"><Building2 size={17} />返回公司列表</Link>
          <span><i />超级管理员</span>
        </div>
      </aside>

      <div className="console-content">
        <header className="console-topbar">
          <span>NovaSite <ChevronRight size={13} /> 超级管理员</span>
          <Link href="/workspace/companies">进入公司工作台 <ArrowUpRight size={14} /></Link>
        </header>

        <div className="console-page-heading">
          <div>
            <p>工作空间 / 平台管理</p>
            <h1>{tab}</h1>
            <span>
              {{
                '客户与站点': '管理全部客户站点的功能开通、语言版本、账号密码、域名收录与源码导出。',
                '模板目录': '维护平台内置模板截图、行业分类与上架状态。',
                '展示站设置': '配置启航品牌名称、Logo、微信二维码及对外展示套餐价格。',
                '收款与到期': '查看实收统计、到期提醒、登记建站收款及续费停站管理。',
              }[tab]}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {tab === '客户与站点' && (
              <button
                className="console-primary-btn"
                type="button"
                onClick={() => setShowCreateBox((v) => !v)}
              >
                <Plus size={16} />
                {showCreateBox ? '收起开站表单' : '开通新客户'}
              </button>
            )}
            <Link className="console-preview-link" href="/showcase" target="_blank">
              客户模板站 <ArrowUpRight size={16} />
            </Link>
          </div>
        </div>

        {message && (
          <p className="notice" role="status">
            {message}
          </p>
        )}

        {!data && loadState === 'loading' && <p className="console-loading" role="status">正在读取管理数据…</p>}
        {loadState === 'failed' && (
          <div className="console-loading" role="region" aria-label="管理数据加载失败" aria-live="polite">
            <p>{data ? '当前显示上次读取的数据，请刷新后再继续操作。' : '管理数据尚未加载，请重试。'}</p>
            <button type="button" onClick={() => void load()}>重新读取</button>
          </div>
        )}

        {data && (
          <>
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

            {/* 1. 客户与站点 */}
            <section hidden={tab !== '客户与站点'}>
              {showCreateBox && (
                <div className="console-create-panel">
                  <h3>开通新客户独立站</h3>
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
                      setMessage('')
                      try {
                        const r = await fetch('/api/platform/commercial', {
                          method: 'POST',
                          headers: { 'content-type': 'application/json' },
                          body: JSON.stringify({
                            action: 'provision',
                            requestId: id,
                            name: f.get('name'),
                            slug: f.get('slug'),
                            existingTenantId: f.get('existingTenantId') || undefined,
                            email: f.get('email'),
                            customerAccount: createOffer !== 'landing' && f.get('accountPwd') ? (f.get('accountName') || f.get('email')) : undefined,
                            customerPassword: createOffer !== 'landing' ? f.get('accountPwd') || undefined : undefined,
                            templateId: Number(f.get('template')),
                            plan: createOffer, tier: createTier,
                            renewalFen: quotedRenewal && (createOffer === 'export' || createOffer === 'custom') ? yuanToFen(quotedRenewal) : undefined,
                            dealFen: quotedPrice && (createOffer === 'export' || createOffer === 'custom') ? yuanToFen(quotedPrice) : OFFERS[createOffer][createTier],
                            contactName: f.get('contactName'),
                            contactMethod: f.get('contact'),
                            locales: f.getAll('locale'),
                          }),
                        })
                        const d = await r.json()
                        if (r.ok && d.tenantId) {
                          const tid = Number(d.tenantId)
                          form.reset()
                          request.current = { key: '', id: '' }
                          setShowCreateBox(false)
                          setSelected(String(tid))
                          if (d.invitation?.path) setOutput(new URL(d.invitation.path, location.origin).href)
                          setMessage(createOffer === 'landing' ? '单页档案已建立' : '客户档案及网站已建立')
                          await load()
                        } else {
                          setMessage(d.message || '开通失败，可用同一请求重试')
                        }
                      } catch {
                        setMessage('连接中断，请刷新查看后重试')
                      } finally {
                        setBusy(false)
                      }
                    }}
                  >
                    <input name="existingTenantId" inputMode="numeric" pattern="[0-9]*" placeholder="已有 AI 预览企业 ID（留空则新建企业）" />
                    <input name="name" required placeholder="公司名称（如：河北德信古建）" />
                    <input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="站点标识（小写英文+连字符）" />
                    <select name="template" required>
                      <option value="">选择建站模板</option>
                      {templates
                        .filter((t) => data.catalog.some((c: any) => c.template_id === t.id && c.visible && c.reviewed_at))
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                    </select>
                    <input name="email" required type="email" placeholder="客户联系/登录邮箱" />
                    {createOffer !== 'landing' && <>
                      <input name="accountName" placeholder="客户登录账号名（选填，不填用邮箱）" />
                      <input name="accountPwd" type="password" minLength={6} placeholder="直接设置初始密码（至少6位）" />
                    </>}
                    <input name="contactName" placeholder="联系人姓名（选填）" />
                    <input name="contact" placeholder="微信 / 电话（选填）" />
                    <label>建站套餐
                      <select value={createOffer} onChange={e => { if (isOfferId(e.target.value)) { setCreateOffer(e.target.value); setQuotedPrice(''); setQuotedRenewal('') } }}>
                        {offerIds.map(id => <option key={id} value={id}>{OFFERS[id].label}</option>)}
                      </select>
                    </label>
                    <label>价格档
                      <select value={createTier} onChange={e => setCreateTier(e.target.value as PriceTier)}>
                        <option value="activity">首批活动价</option><option value="regular">常规价</option>
                      </select>
                    </label>
                    {(createOffer === 'export' || createOffer === 'custom') && <label>约定成交金额（元）
                      <input type="number" min={OFFERS[createOffer][createTier]/100} step=".01" value={quotedPrice} onChange={e => setQuotedPrice(e.target.value)} placeholder={String(OFFERS[createOffer][createTier]/100)} />
                      <span>约定续费（元/年）</span>
                      <input type="number" min={OFFERS[createOffer].renewal/100} step=".01" value={quotedRenewal} onChange={e => setQuotedRenewal(e.target.value)} placeholder={String(OFFERS[createOffer].renewal/100)} />
                    </label>}
                    <p>{createOffer === 'export' || createOffer === 'custom' ? '起步价' : '成交价'} ¥{OFFERS[createOffer][createTier]/100}，续费 ¥{OFFERS[createOffer].renewal/100}/年。首次代传 {OFFERS[createOffer].products} 款，英文 GEO {OFFERS[createOffer].geo} 篇。赠文不开放 GEO 后台。</p>
                    <fieldset className="console-fieldset-full">
                      <legend>{createOffer === 'landing' ? '单页不开放客户后台' : '客户默认开放独立站后台'}</legend>
                    </fieldset>
                    <fieldset key={createOffer} className="console-fieldset-full">
                      <legend>开通网站语言</legend>
                      {localeOptions.map(({ code, label }) => (
                        <label key={code}>
                          <input type="checkbox" name="locale" value={code} defaultChecked={code === 'zh' || (code === 'en' && OFFERS[createOffer].languages > 1)} />
                          {label}
                        </label>
                      ))}
                    </fieldset>
                    <button disabled={busy}>立即开通并生成站点</button>
                  </ConsoleForm>
                </div>
              )}

              <div className="client-filters">
                <input
                  type="search"
                  placeholder="搜索公司名 / 站点标识 / 主域名..."
                  value={clientQuery}
                  onChange={(e) => setClientQuery(e.target.value)}
                />
                <select value={clientStatusFilter} onChange={(e) => setClientStatusFilter(e.target.value)}>
                  <option value="">全部站点状态</option>
                  <option value="published">已发布</option>
                  <option value="building">搭建中</option>
                  <option value="suspended">已暂停</option>
                </select>
                <span className="console-count-pill">共 {filteredCompanies.length} 家企业</span>
              </div>

              <div className="client-cards">
                {filteredCompanies.map((co) => {
                  const ent = entitlementsMap[String(co.id)] || { enableGeo: false, enableVideo: false, enableSocial: false }
                  const isSelected = selected === String(co.id)
                  const accs = accountsMap[String(co.id)] || []
                  const localesCount = Array.isArray(co.enabledLocales) ? co.enabledLocales.length : 1
                  return (
                    <article className={`client-card ${isSelected ? 'is-selected' : ''}`} key={co.id}>
                      <div>
                        <strong>
                          {co.name}
                          <span className={`stage-badge ${co.status === 'published' ? 'is-live' : ''}`}>
                            {siteStatusLabel(co.status)}
                          </span>
                        </strong>
                        <small>
                          #{co.id} · {co.slug} · {co.primaryDomain || `admin.o669.com/s/${co.slug}/${co.defaultLocale}`}
                        </small>
                        <div className="console-pill-row">
                          <span className="console-pill is-on">独立站</span>
                          <span className={`console-pill ${ent.enableGeo ? 'is-on' : ''}`}>GEO+知识库</span>
                          <span className={`console-pill ${ent.enableVideo ? 'is-on' : ''}`}>AI云剪</span>
                          <span className={`console-pill ${ent.enableSocial ? 'is-on' : ''}`}>社媒运营</span>
                          <span className="console-pill is-lang">{localesCount} 种语言</span>
                          {accs.length > 0 && <span className="console-pill">账号: {accs[0].name}</span>}
                        </div>
                      </div>
                      <div className="client-card-actions">
                        <button
                          className={isSelected ? 'is-active' : ''}
                          type="button"
                          onClick={() => choose(String(co.id))}
                        >
                          <SlidersHorizontal size={14} />
                          {isSelected ? '收起配置' : '权限与设置'}
                        </button>
                        <a
                          href={`/workspace/${co.slug}/website/analytics`}
                          onClick={() => {
                            document.cookie =
                              'payload-tenant=' +
                              co.id +
                              '; Max-Age=31536000; Path=/; SameSite=Lax' +
                              (location.protocol === 'https:' ? '; Secure' : '')
                          }}
                        >
                          进入后台 ↗
                        </a>
                        <a target="_blank" rel="noreferrer" href={`/s/${co.slug}/${co.defaultLocale || 'zh'}`}>
                          预览网站 ↗
                        </a>
                        <a href={`/api/platform/commercial/export-source?tenant=${co.id}`}>
                          导出源码
                        </a>
                      </div>
                    </article>
                  )
                })}
              </div>

              {selectedCompany && (
                <section className="console-company-drawer" key={`drawer-${selectedCompany.id}`}>
                  <div className="console-drawer-header">
                    <div>
                      <h3>正在配置：{selectedCompany.name}（#{selectedCompany.id} · {selectedCompany.slug}）</h3>
                      <p>修改模块权限或语言版本后，客户工作台顶部导航与网站语种将实时生效。</p>
                    </div>
                    <a
                      className="console-preview-link"
                      href={`/api/platform/commercial/export-source?tenant=${selectedCompany.id}`}
                    >
                      导出客户网站源码 (.zip)
                    </a>
                  </div>

                  <div className="console-card-grid">
                    {/* 卡片1：功能权限与语言开通 */}
                    <div className="console-subcard">
                      <h3>1. 功能模块与语言开通</h3>
                      <ConsoleForm
                        key={`ent-${selectedCompany.id}-${selectedCompany.enabledLocales?.join(',')}`}
                        onSubmit={(e) => {
                          const f = fields(e)
                          const locales = f.getAll('locale')
                          if (!locales.length) {
                            setMessage('请至少保留一种网站语言')
                            return
                          }
                          void save({
                            action: 'save-entitlements',
                            tenantId: selectedCompany.id,
                            enableGeo: f.has('enableGeo'),
                            enableVideo: f.has('enableVideo'),
                            enableSocial: f.has('enableSocial'),
                            enabledLocales: locales,
                            defaultLocale: f.get('defaultLocale'),
                            adminSourceLocale: f.get('adminSourceLocale') || null,
                          })
                        }}
                      >
                        <fieldset className="console-fieldset-full">
                          <legend>客户后台模块开关（独立站默认开启）</legend>
                          <label>
                            <input type="checkbox" name="enableGeo" defaultChecked={selectedEntitlement?.enableGeo} />
                            GEO优化 + 企业知识库
                          </label>
                          <label>
                            <input type="checkbox" name="enableVideo" defaultChecked={selectedEntitlement?.enableVideo} />
                            AI 云剪
                          </label>
                          <label>
                            <input type="checkbox" name="enableSocial" defaultChecked={selectedEntitlement?.enableSocial} />
                            社媒运营
                          </label>
                        </fieldset>
                        <fieldset className="console-fieldset-full">
                          <legend>开通的网站语言版本</legend>
                          {localeOptions.map(({ code, label }) => (
                            <label key={code}>
                              <input
                                type="checkbox"
                                name="locale"
                                value={code}
                                defaultChecked={selectedCompany.enabledLocales?.includes(code)}
                              />
                              {label}
                            </label>
                          ))}
                        </fieldset>
                        <label>
                          前端默认兜底语言（未匹配 IP 时进入）
                          <select name="defaultLocale" defaultValue={selectedCompany.defaultLocale || 'en'}>
                            {localeOptions.map(({ code, label }) => (
                              <option key={code} value={code}>{label}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          后台默认编辑语言（选填，不选默认中文）
                          <select name="adminSourceLocale" defaultValue={selectedEntitlement?.adminSourceLocale || ''}>
                            <option value="">默认中文 (zh)</option>
                            {localeOptions.map(({ code, label }) => (
                              <option key={code} value={code}>{label}</option>
                            ))}
                          </select>
                        </label>
                        <button disabled={busy}>保存权限与语言</button>
                      </ConsoleForm>
                    </div>

                    {/* 卡片2：客户登录账号与密码 */}
                    <div className="console-subcard">
                      <h3>2. 客户登录账号与密码</h3>
                      {(accountsMap[String(selectedCompany.id)] || []).length > 0 ? (
                        <p className="console-subcard-note">
                          当前已绑定账号：
                          {(accountsMap[String(selectedCompany.id)] || []).map((a) => `${a.name} (${a.email})`).join('、')}
                        </p>
                      ) : (
                        <p className="console-subcard-note">该公司暂未绑定独立客户账号，可在下方直接创建。</p>
                      )}
                      <ConsoleForm
                        key={`acc-${selectedCompany.id}`}
                        onSubmit={(e) => {
                          const f = fields(e)
                          void save({
                            action: 'set-client-account',
                            tenantId: selectedCompany.id,
                            accountName: f.get('accountName'),
                            email: f.get('email'),
                            password: f.get('password'),
                          })
                        }}
                      >
                        <input
                          name="accountName"
                          required
                          placeholder="客户登录账号名（如 o669test）"
                          defaultValue={accountsMap[String(selectedCompany.id)]?.[0]?.name || ''}
                        />
                        <input
                          name="email"
                          type="email"
                          placeholder="邮箱（选填，不填自动生成）"
                          defaultValue={accountsMap[String(selectedCompany.id)]?.[0]?.email || ''}
                        />
                        <input
                          name="password"
                          type="password"
                          required
                          minLength={6}
                          placeholder="设置/重置登录密码（至少 6 位）"
                        />
                        <button disabled={busy}>保存客户账号密码</button>
                      </ConsoleForm>

                      <details style={{ marginTop: 12 }}>
                        <summary style={{ cursor: 'pointer', fontSize: 12, color: '#64748b' }}>
                          高阶：询盘收件确认 / 24h 设密链接
                        </summary>
                        <div style={{ marginTop: 10, display: 'grid', gap: 10 }}>
                          {!data.recipientReady ? (
                            <p className="console-subcard-note">询盘收件字段尚未迁移。</p>
                          ) : (
                            <ConsoleForm
                              key={'recipient-' + selectedClient?.revision}
                              onSubmit={(e) => {
                                const f = fields(e)
                                void save({
                                  action: 'notification-recipient',
                                  tenantId: selectedCompany.id,
                                  revision: selectedClient?.revision,
                                  email: f.get('recipient'),
                                  confirmed: f.has('confirmed'),
                                })
                              }}
                            >
                              <input
                                name="recipient"
                                type="email"
                                placeholder="询盘收件邮箱"
                                required
                                defaultValue={selectedClient?.notification_email || ''}
                              />
                              <label><input name="confirmed" type="checkbox" required />已与客户核对该收件邮箱</label>
                              <button disabled={busy}>确认收件地址</button>
                            </ConsoleForm>
                          )}
                          <ConsoleForm
                            onSubmit={async (e) => {
                              const f = fields(e)
                              await readOutput('/api/platform/commercial', {
                                action: 'invite',
                                tenantId: selectedCompany.id,
                                email: f.get('email'),
                              })
                            }}
                          >
                            <input
                              name="email"
                              type="email"
                              required
                              placeholder="登录邮箱"
                              defaultValue={selectedClient?.email || accountsMap[String(selectedCompany.id)]?.[0]?.email || ''}
                            />
                            <button disabled={busy}>生成 24h 设密链接</button>
                          </ConsoleForm>
                        </div>
                      </details>
                    </div>

                    {/* 卡片3：正式域名与 Google 收录 */}
                    <div className="console-subcard">
                      <h3>3. 正式域名与 Google 收录</h3>
                      <ConsoleForm
                        onSubmit={(e) => {
                          const f = fields(e)
                          void save({
                            action: f.get('action'),
                            tenantId: selectedCompany.id,
                            hostname: f.get('host'),
                            kind: f.get('kind'),
                          })
                        }}
                      >
                        <input name="host" required placeholder="正式域名（如 www.example.com）" />
                        <select name="kind">
                          <option value="primary">主域</option>
                          <option value="alias">别名</option>
                        </select>
                        <select name="action">
                          {['domain-add', 'domain-verify', 'domain-publish', 'domain-alias', 'domain-disable'].map((a, i) => (
                            <option key={a} value={a}>{['登记', '核验', '发布主域', '启用别名', '停用绑定'][i]}</option>
                          ))}
                        </select>
                        <button disabled={busy}>执行域名操作</button>
                      </ConsoleForm>
                      <ConsoleForm
                        onSubmit={(e) => {
                          const f = fields(e)
                          if (f.get('action') === 'authorize') {
                            location.assign('/api/platform/search/authorize?tenant=' + selectedCompany.id)
                            return
                          }
                          void save({
                            action: String(f.get('action')).startsWith('index-') ? 'indexing' : f.get('action'),
                            tenantId: selectedCompany.id,
                            enabled: f.get('action') === 'index-on',
                            retryUnknown: f.has('retryUnknown'),
                          })
                        }}
                      >
                        <select name="action">
                          <option value="index-on">开启搜索引擎收录</option>
                          <option value="index-off">关闭搜索引擎收录</option>
                          <option value="authorize">Google 授权</option>
                          <option value="google-submit">提交站点地图</option>
                        </select>
                        <button disabled={busy}>执行收录操作</button>
                      </ConsoleForm>
                      {data.domains
                        .filter((row: any) => String(row.tenant_id) === selected)
                        .map((d: any) => (
                          <p className="console-subcard-note" key={d.hostname}>
                            {d.hostname} · {d.kind === 'primary' ? '主域名' : '别名'} · {stateLabel(d.state)} {d.last_error}
                            {d.txt && <small style={{ display: 'block' }}>TXT _novasite-verify.{d.hostname} {d.txt}</small>}
                          </p>
                        ))}
                      {primary && selectedCompany.status === 'published' && (
                        <div className="sitemap-tools">
                          <p>{'https://' + primary.hostname + '/sitemap.xml'}</p>
                          <a href={'https://' + primary.hostname + '/sitemap.xml'} target="_blank" rel="noreferrer">查看站点地图</a>
                        </div>
                      )}
                    </div>

                    {/* 卡片4：Excel 资料导入与交付 */}
                    <div className="console-subcard">
                      <h3>4. 客户资料快速导入与交付</h3>
                      <ConsoleForm
                        onSubmit={async (e) => {
                          const form = e.currentTarget
                          const f = new FormData(form)
                          setBusy(true)
                          setMessage('')
                          setOutput('')
                          try {
                            const res = await fetch('/api/platform/commercial/import-workbook', { method: 'POST', body: f })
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
                        <input type="hidden" name="tenantId" value={selectedCompany.id} />
                        <label>
                          一键导入《客户建站资料收集表.xlsx》
                          <input name="file" type="file" accept=".xlsx" required />
                        </label>
                        <button disabled={busy}>解析并导入产品与 FAQ 草稿</button>
                      </ConsoleForm>
                      <button
                        type="button"
                        className="console-secondary-btn"
                        style={{ marginTop: 10 }}
                        onClick={() => {
                          show('收款与到期')
                          setClient(selectedClient || null)
                          setClientTenant(String(selectedCompany.id))
                        }}
                      >
                        前往登记收款与到期时间 →
                      </button>
                    </div>
                  </div>
                </section>
              )}
            </section>

            {/* 2. 模板目录 */}
            <section hidden={tab !== '模板目录'}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <p className="console-catalog-caption">已登记 {data.catalog.length} 套内置模板，可编辑封面、分类与上架状态。</p>
                <Link className="console-preview-link" href="/test" target="_blank">
                  查看内部全量模板库 ↗
                </Link>
              </div>
              <ConsoleForm
                id="template-catalog-editor"
                hidden={!editing && templates.every((t) => data.catalog.some((c: any) => c.template_id === t.id))}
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
                <select name="templateId" required value={template} onChange={(e) => setTemplate(e.target.value)}>
                  <option value="">选择已实现模板</option>
                  {templates
                    .filter((t) => (editing ? t.id === editing.template_id : !data.catalog.some((i: any) => i.template_id === t.id)))
                    .map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                </select>
                <input name="code" placeholder="三位编号" pattern="[0-9]{3}" required defaultValue={editing?.code} readOnly={Boolean(editing)} />
                <input name="name" placeholder="公开名称" required defaultValue={editing?.display_name} />
                <input name="category" placeholder="行业分类" required defaultValue={editing?.category} />
                <input name="summary" placeholder="公开说明" defaultValue={editing?.summary} />
                <select name="locale" defaultValue={editing?.locale || 'zh'}>
                  {['zh', 'en', 'es', 'ar', 'id', 'de'].map((l) => (
                    <option key={l} value={l}>{languageNames[l] || l}</option>
                  ))}
                </select>
                <input name="sortOrder" type="number" defaultValue={editing?.sort_order || 0} />
                <label>
                  封面截图 <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void upload(e.target.files?.[0])} />
                </label>
                <label><input type="checkbox" name="featured" defaultChecked={editing?.featured} /> 推荐</label>
                <label><input type="checkbox" name="visible" defaultChecked={editing?.visible} /> 已核验并上架</label>
                <button disabled={busy || uploading}>保存目录</button>
                {editing && (
                  <button type="button" onClick={() => { setEditing(null); setTemplate(''); setCover('') }}>
                    取消编辑
                  </button>
                )}
              </ConsoleForm>
              <div className="console-catalog-grid">
                {data.catalog.map((i: any) => (
                  <div className="console-template-card" key={i.id}>
                    <Link href={'/showcase/' + i.code} target="_blank" aria-label={'预览 ' + i.display_name}>
                      <img src={'/showcase/assets/' + i.cover_id} alt={i.display_name} width="440" height="280" loading="lazy" />
                    </Link>
                    <div className="console-template-copy">
                      <small>#{i.code} · {i.category}<span>{i.visible ? '已上架' : '已下架'}</span></small>
                      <h3>{i.display_name}</h3>
                      <p>{i.summary || '未填写模板说明'}</p>
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(i)
                          setTemplate(String(i.template_id))
                          requestAnimationFrame(() => document.getElementById('template-catalog-editor')?.scrollIntoView())
                        }}
                      >
                        编辑
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 3. 展示站设置 */}
            <section hidden={tab !== '展示站设置'}>
              <h2>展示中心与联系方式设置</h2>
              <ConsoleForm
                onSubmit={(e) => {
                  const f = fields(e)
                  void save({
                    action: 'settings',
                    brandName: f.get('brand'),
                    contactText: f.get('contact'),
                    taobaoUrl: f.get('taobao'),
                    basicPrice: OFFERS.basic.activity, proPrice: OFFERS.pro.activity,
                    proDescription: f.get('description'),
                    showPrices: f.has('prices'),
                    logoId: logo || data.settings.logo_id,
                    contactQrAssetId: qrAsset || data.settings.contact_qr_asset_id,
                  })
                }}
              >
                <label>
                  上传品牌 Logo
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void upload(e.target.files?.[0], 'logo')} />
                </label>
                <label>
                  上传微信二维码
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void upload(e.target.files?.[0], 'qr')} />
                </label>
                <input name="brand" required defaultValue={data.settings.brand_name} placeholder="展示站品牌标题" />
                <input name="contact" placeholder="公开联系方式（微信号/电话）" defaultValue={data.settings.contact_text} />
                <input name="taobao" type="url" placeholder="淘宝/店铺链接（选填）" defaultValue={data.settings.taobao_url || ''} />
                <div className="console-fieldset-full">
                  <p>套餐价格由统一商业目录维护</p>
                  {offerIds.map(id => <p key={id}>{OFFERS[id].label} · 活动 ¥{OFFERS[id].activity/100} · 常规 ¥{OFFERS[id].regular/100} · 续费 ¥{OFFERS[id].renewal/100}/年</p>)}
                </div>
                <input name="description" required defaultValue={data.settings.pro_description} />
                <label>
                  <input type="checkbox" name="prices" defaultChecked={data.settings.show_prices} />
                  在客户模板站显示价格
                </label>
                <button disabled={busy || uploading}>保存展示设置</button>
              </ConsoleForm>

              <div className="release-checklist">
                <h3>平台运行自检</h3>
                <p><strong>询盘收件字段 · {data.recipientReady ? '已就绪' : '待迁移'}</strong></p>
                {data.readiness?.map((item: any) => (
                  <div key={item.id}>
                    <div>
                      <strong>{item.label}</strong>
                      <p>{item.detail}</p>
                    </div>
                    <span className={item.configured ? 'configured' : 'not-configured'}>
                      {item.configured ? '已配置' : '待配置'}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* 4. 收款与到期（仅此页显示钱与到期） */}
            <section hidden={tab !== '收款与到期'}>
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

              <div className="console-card-grid">
                <div className="console-subcard">
                  <h3>建档与到期期限</h3>
                  <ConsoleForm
                    key={client?.tenant_id || 'new-' + clientTenant}
                    onSubmit={(e) => {
                      const f = fields(e)
                      void save({
                        action: 'client',
                        revision: client?.revision,
                        tenantId: Number(f.get('tenant')),
                        contactName: f.get('name'),
                        contactMethod: f.get('contact'),
                        source: f.get('source'),
                        plan: f.has('assignOffer') ? editOffer : (client?.plan || editOffer),
                        tier: f.has('assignOffer') ? editTier : undefined,
                        dealFen: f.has('assignOffer') ? (editPrice && (editOffer === 'export' || editOffer === 'custom') ? yuanToFen(editPrice) : OFFERS[editOffer][editTier]) : yuanToFen(f.get('deal')),
                        renewalFen: f.has('assignOffer') && editRenewal && (editOffer === 'export' || editOffer === 'custom') ? yuanToFen(editRenewal) : undefined,
                        stage: f.get('stage'),
                        note: f.get('note'),
                        startOn: f.get('start'),
                        endOn: f.get('end'),
                        deliveredOn: f.get('delivered'),
                        lifecycleEnabled: f.has('enabled'),
                      })
                    }}
                  >
                    <select
                      name="tenant"
                      required
                      value={client ? String(client.tenant_id) : clientTenant}
                      onChange={(e) => {
                        setClientTenant(e.target.value)
                        setClient(clients.find((c: any) => c.tenant_id === Number(e.target.value)) || null)
                      }}
                    >
                      <option value="">选择公司</option>
                      {companies.map((co) => (
                        <option key={co.id} value={co.id}>{co.name} · {co.slug}</option>
                      ))}
                    </select>
                    <input name="name" placeholder="联系人" defaultValue={client?.contact_name} />
                    <input name="contact" placeholder="联系方式" defaultValue={client?.contact_method} />
                    <input name="source" placeholder="获客来源" defaultValue={client?.source} />
                    {client?.offer_snapshot ? (
                      <p>已成交 {OFFERS[client.offer_snapshot.offerId as OfferId]?.label} · ¥{client.deal_fen/100} · 续费 ¥{client.offer_snapshot.renewalFen/100}/年</p>
                    ) : <>
                      <label><input type="checkbox" name="assignOffer" defaultChecked={!client} /> 为此档案确认新套餐报价</label>
                      <select name="plan" value={editOffer} onChange={e => { if (isOfferId(e.target.value)) { setEditOffer(e.target.value); setEditPrice(''); setEditRenewal('') } }}>
                        {offerIds.map(id => <option key={id} value={id}>{OFFERS[id].label}</option>)}
                      </select>
                      <select value={editTier} onChange={e => setEditTier(e.target.value as PriceTier)}>
                        <option value="activity">活动价</option><option value="regular">常规价</option>
                      </select>
                      {(editOffer === 'export' || editOffer === 'custom') && <>
                        <label>约定成交金额<input type="number" min={OFFERS[editOffer][editTier]/100} step=".01" value={editPrice} onChange={e => setEditPrice(e.target.value)} /></label>
                        <label>约定续费金额<input type="number" min={OFFERS[editOffer].renewal/100} step=".01" value={editRenewal} onChange={e => setEditRenewal(e.target.value)} /></label>
                      </>}
                      <p>起步报价 ¥{OFFERS[editOffer][editTier]/100}，续费 ¥{OFFERS[editOffer].renewal/100}/年。未勾选时保留历史金额。</p>
                    </>}
                    <input name="plan" type="hidden" value={client?.offer_snapshot ? client.plan : editOffer} />
                    <input name="deal" type="number" min="0" step=".01" readOnly required defaultValue={(client?.deal_fen || 0) / 100} />
                    <select name="stage" defaultValue={client?.project_stage || 'delivered'}>
                      {['preparing', 'building', 'review', 'delivered'].map((s, i) => (
                        <option key={s} value={s}>{['准备', '搭建', '看稿', '交付'][i]}</option>
                      ))}
                    </select>
                    {(['start', 'end', 'delivered'] as const).map((s, i) => (
                      <label key={s}>
                        {['开通日', '到期日', '交付日'][i]}
                        <input type="date" name={s} defaultValue={String(client?.[s + '_on'] || '').slice(0, 10)} />
                      </label>
                    ))}
                    <input name="note" placeholder="内部备注" defaultValue={client?.internal_note} />
                    <label>
                      <input type="checkbox" name="enabled" defaultChecked={client?.lifecycle_enabled} />
                      启用到期自动停站
                    </label>
                    <button disabled={busy}>保存建档与期限</button>
                  </ConsoleForm>
                </div>

                <div className="console-subcard">
                  <h3>登记收款流水</h3>
                  <ConsoleForm
                    key={selected + 'fin' + revision}
                    onSubmit={(e) => {
                      const f = fields(e)
                      const amount = original ? Number(original.amount_fen) : yuanToFen(f.get('amount'))
                      if (kind === 'reversal' && !confirm('确认登记一笔 ' + currency(amount) + ' 的冲正记录？')) return
                      void saveFinancial({
                        action: 'receipt',
                        tenantId: Number(f.get('tenant')),
                        kind,
                        paidAt: f.get('paid'),
                        amountFen: amount,
                        reversalOf: f.get('reversal'),
                      })
                    }}
                  >
                    <select name="tenant" required value={selected} onChange={(e) => setSelected(e.target.value)}>
                      <option value="">选择公司</option>
                      {clients.map((c: any) => (
                        <option key={c.tenant_id} value={c.tenant_id}>{c.name} · {planLabel(c.plan,c.offer_snapshot)}</option>
                      ))}
                    </select>
                    <select name="kind" value={kind} onChange={(e) => { setKind(e.target.value); setReversal('') }}>
                      {['build', 'renewal', 'reversal'].map((k) => (
                        <option key={k} value={k}>{receiptKindLabel(k)}</option>
                      ))}
                    </select>
                    {kind === 'reversal' && (
                      <select name="reversal" required value={reversal} onChange={(e) => setReversal(e.target.value)}>
                        <option value="">选择被冲正的收款记录</option>
                        {entries.filter((r: any) => r.kind !== 'reversal').map((r: any) => (
                          <option key={r.id} value={r.id}>
                            {r.paid_at} {receiptKindLabel(r.kind)} {currency(r.amount_fen)}
                          </option>
                        ))}
                      </select>
                    )}
                    <input type="date" name="paid" required />
                    <input
                      name="amount"
                      type="number"
                      min="0.01"
                      step="0.01"
                      required={!original}
                      readOnly={Boolean(original)}
                      value={original ? (Number(original.amount_fen) / 100).toFixed(2) : undefined}
                      placeholder="金额（元）"
                    />
                    <button disabled={busy}>登记收款</button>
                  </ConsoleForm>

                  {client?.offer_snapshot && <ConsoleForm key={'renew-'+client.tenant_id+'-'+revision}
                    onSubmit={e => {
                      const f = fields(e)
                      void saveFinancial({ action:'renew', tenantId:client.tenant_id,
                        amountFen:client.offer_snapshot.renewalFen, paidAt:f.get('paid'), endOn:f.get('end') })
                    }}>
                    <h3>登记续费并延长服务</h3>
                    <p>约定续费 ¥{client.offer_snapshot.renewalFen/100}/年</p>
                    <label>收款日期<input type="date" name="paid" required /></label>
                    <label>新到期日<input type="date" name="end" required /></label>
                    <button disabled={busy}>确认续费</button>
                  </ConsoleForm>}

                  {entries.length > 0 && (
                    <div style={{ marginTop: 12 }}>
                      <p className="console-subcard-note">
                        当前客户净实收：<strong>{currency(buildReceiptsTotal(entries))}</strong>
                      </p>
                      {entries.slice(0, 8).map((r: any) => (
                        <p className="console-subcard-note" key={r.id}>
                          {r.paid_at} · {receiptKindLabel(r.kind)} · {currency(r.amount_fen)}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  )
}
