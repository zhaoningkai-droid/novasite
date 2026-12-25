'use client'
import { useState, type ReactNode } from 'react'
/** Samples never send forms or persist customer inquiries. */
export function DemoBoundary({children}:{children:ReactNode}) {
  const [submitted,setSubmitted]=useState(false)
  return <div onSubmitCapture={event=>{
    event.preventDefault()
    event.stopPropagation()
    setSubmitted(true)
  }}>
    {children}
    {submitted && <div className="sample-submission" role="status">
      <strong>演示提交成功</strong><p>仅展示表单效果，没有发送或保存真实询盘。</p>
      <button type="button" onClick={()=>setSubmitted(false)}>知道了</button>
    </div>}
  </div>
}
