'use client'
import { useRef, useState } from 'react'
import { useInquirySubmission } from '@/platform/inquiry/useInquirySubmission'
export function ZhInquiry({
  subject = '古建材料采购',
  inline = false,
  label = '获取报价',
}: {
  subject?: string
  inline?: boolean
  label?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const submit = useInquirySubmission()
  const [status, set] = useState('')
  const form = (
    <form method="post"
      onSubmit={async (e) => {
        e.preventDefault()
        const form = e.currentTarget
        if (status === '提交中…') return
        if (String(new FormData(form).get('message')).trim().length < 10)
          return set('请至少填写 10 个有效字符。')
        set('提交中…')
        try {
          if (await submit(form, 'sinotile-sourcing')) {
            form.reset()
            set('已收到您的询盘。')
            return
          }
        } catch {}
        set('提交失败，请重试或发送邮件。')
      }}
    >
      <input
        type="hidden"
        name="product"
        value={label === '获取报价' ? subject : label + ' · ' + subject}
      />
      <label>
        采购需求 *
        <textarea
          name="message"
          placeholder="请说明尺寸、数量和收货地点，至少 10 个字"
          minLength={10}
          maxLength={4000}
          required
          rows={4}
        />
      </label>
      <label>
        电子邮箱 *<input name="email" type="email" required maxLength={200} />
      </label>
      <details>
        <summary>更多联系方式（选填）</summary>
        {[
          ['name', '姓名'],
          ['company', '公司'],
          ['phone', '电话或 WhatsApp'],
        ].map(([k, v]) => (
          <label key={k}>
            {v}
            <input maxLength={80} name={k} />
          </label>
        ))}
      </details>
      <input name="website" hidden autoComplete="off" />
      <button type="submit" className="sts-button" disabled={status === '提交中…'}>
        提交询盘 →
      </button>
      <p>
        有图纸？请用相同邮箱发送至{' '}
        <a href="mailto:sales@sinotilesourcing.com">sales@sinotilesourcing.com</a>，或通过{' '}
        <a href="https://wa.me/8613930070808">WhatsApp</a> 联系。
      </p>
      <span role="status">{status}</span>
    </form>
  )
  return inline ? (
    form
  ) : (
    <>
      <button
        className="sts-button"
        aria-haspopup="dialog"
        type="button"
        onClick={() => dialog.current?.showModal()}
      >
        {label}
      </button>
      <dialog
        ref={dialog}
        aria-label={label}
        className="sts-dialog"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close()
        }}
      >
        <div>
          <header>
            <h2>{label}</h2>
            <button aria-label="关闭" onClick={() => dialog.current?.close()}>
              ×
            </button>
          </header>
          <p>{subject}</p>
          {form}
        </div>
      </dialog>
    </>
  )
}

export function ZhRFQ({ subject }: { subject: string; site: string }) {
  return (
    <div className="sts-rfq" id="request-quote">
      <div>
        <span className="sts-kicker">工程询价</span>
        <h2>提交项目需求</h2>
        <p>请提供图纸或关键尺寸、饰面、数量、气候条件和目的港。报价前我们会核实供货范围。</p>
        <a href="https://wa.me/8613930070808">通过 WhatsApp 沟通 ↗</a>
      </div>
      <ZhInquiry inline subject={subject} />
    </div>
  )
}
