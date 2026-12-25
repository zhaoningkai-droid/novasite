'use client'
import { useState } from 'react'
import Link from 'next/link'
import './commercial.css'
export function ActivateForm({token}:{token:string}) {
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  const [done,setDone]=useState(false)
  return <main className="account-security"><section>
    <span className="account-eyebrow">欢迎使用网站管理后台</span><h1>设置登录密码</h1>
    <p>使用至少 10 位的密码保护账号。此邀请仅限本人使用，24 小时内有效。</p>
    {!done && <form onSubmit={async e=>{
      e.preventDefault()
      if (busy) return
      const form=e.currentTarget,f=new FormData(form)
      if (f.get('password')!==f.get('confirm')) {setMessage('两次密码不一致');return}
      setBusy(true);setMessage('')
      try {
        const response=await fetch('/api/account/activate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token,password:f.get('password')})})
        const data=await response.json()
        setMessage(data.message || '设置失败，请联系管理员')
        if (response.ok) {form.reset();setDone(true)}
      } catch {setMessage('网络中断，请联系管理员检查链接状态')}
      finally {setBusy(false)}
    }}>
      <label htmlFor="activate-password">登录密码<input id="activate-password" name="password" type="password" minLength={10} maxLength={128} required autoComplete="new-password" disabled={busy}/></label>
      <label htmlFor="activate-confirm">确认密码<input id="activate-confirm" name="confirm" type="password" minLength={10} maxLength={128} required autoComplete="new-password" disabled={busy}/></label>
      <button disabled={busy}>{busy?'正在设置…':'确认设置密码'}</button>
    </form>}
    {message && <p className="account-feedback" role="status">{message}</p>}
    <Link href="/login">前往登录</Link>
  </section></main>
}
