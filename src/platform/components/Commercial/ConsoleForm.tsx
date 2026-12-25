'use client'
import { Children, cloneElement, isValidElement, useId } from 'react'
import type { FormHTMLAttributes, ReactElement, InputHTMLAttributes } from 'react'

const labels: Record<string,string> = {
  tenant:'公司',templateId:'模板',code:'模板编号',name:'名称',category:'行业分类',
  summary:'简短说明',locale:'展示语言',sortOrder:'排序',brand:'展示中心名称',
  contact:'联系方式',basic:'基础版价格（元）',pro:'专业版价格（元）',
  description:'专业版说明',slug:'站点标识',email:'客户登录邮箱',template:'选用模板',
  plan:'服务套餐',deal:'成交金额（元）',contactName:'联系人',source:'客户来源',
  stage:'项目进度',note:'内部备注',host:'客户域名',kind:'类型',action:'操作',
  amount:'金额（元）',reversal:'原收款记录',date:'收款日期',
}
export function ConsoleForm({children,...props}:FormHTMLAttributes<HTMLFormElement>) {
  const prefix=useId()
  return <form {...props}>{Children.map(children, child=>{
    if (!isValidElement(child) || !['input','select'].includes(child.type as string)) return child
    const control=child as ReactElement<InputHTMLAttributes<HTMLInputElement>>
    if (control.props.type==='hidden' || control.props.type==='checkbox') return child
    const name=control.props.name || ''
    const id=control.props.id || prefix+'-'+name
    return <label className="console-field" htmlFor={id}>
      <span>{control.props['aria-label'] || labels[name] || control.props.placeholder || name}
        {control.props.required && <em aria-hidden="true"> *</em>}
      </span>
      {cloneElement(control,{id})}
    </label>
  })}</form>
}
