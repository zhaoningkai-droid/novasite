'use client'
import { useState } from 'react'
import Link from 'next/link'
import './commercial.css'
export function PasswordForm() {
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  const [done,setDone]=useState(false)
  return <main className="account-security"><section>
    <span className="account-eyebrow">账号安全</span><h1>修改登录密码</h1>
    <p>设置至少 10 位的新密码。修改成功后，所有设备需要重新登录。</p>
    {!done && <form onSubmit={async e=>{
      e.preventDefault()
      if (busy) return
      const form=e.currentTarget, f=new FormData(form)
      if (f.get('password')!==f.get('confirm')) {setMessage('两次新密码不一致');return}
      setBusy(true);setMessage('')
      try {
        const response=await fetch('/api/account/password',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({current:f.get('current'),password:f.get('password')})})
        const data=await response.json()
        setMessage(data.message || '操作失败，请重试')
        if (response.ok) { form.reset();setDone(true) }
      } catch {setMessage('网络中断，请检查登录状态后重试')}
      finally {setBusy(false)}
    }}>{['current','password','confirm'].map((name,i)=><label key={name} htmlFor={'account-'+name}>
      {['当前密码','新密码','确认新密码'][i]}
      <input id={'account-'+name} name={name} type="password" required minLength={i?10:undefined} maxLength={128} autoComplete={i?'new-password':'current-password'} disabled={busy}/>
    </label>)}<button disabled={busy}>{busy?'正在更新…':'更新密码'}</button></form>}
    {message && <p className="account-feedback" role="status">{message}</p>}
    <Link href={done?'/login':'/workspace/companies'}>{done?'重新登录':'返回工作台'}</Link>
  </section></main>
}
