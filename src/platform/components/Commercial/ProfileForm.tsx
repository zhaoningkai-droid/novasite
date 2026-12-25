'use client'
import { useState } from 'react'
export function ProfileForm({slug,title,description}:{slug:string;title:string;description:string}) {
  const [message,setMessage]=useState('')
  return <section><h1>网站 SEO 文案</h1><form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget)
    try {const r=await fetch('/api/workspace/'+encodeURIComponent(slug)+'/website-profile',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({titleSuffix:f.get('title'),description:f.get('description')})});setMessage((await r.json()).message)}
    catch {setMessage('网络错误')}
  }}><p><label>标题后缀 <input name="title" maxLength={160} defaultValue={title}/></label></p>
    <p><label>默认描述 <textarea name="description" maxLength={500} defaultValue={description}/></label></p><button>保存</button></form><p role="status">{message}</p></section>
}
