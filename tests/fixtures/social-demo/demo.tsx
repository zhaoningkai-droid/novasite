import React,{useState} from 'react'
import {createRoot} from 'react-dom/client'
import {SocialWorkspace} from '../../../src/platform/components/SocialWorkspace/SocialWorkspace'
const sections=[['accounts','账号管理'],['publish','视频发布'],['plans','发布计划'],['records','发布记录']]
const original=window.fetch.bind(window)
const accounts=[{id:'demo-dy',platform:'douyin',nickname:'示例砖雕账号',external_id:'demo123',state:'connected'},
 {id:'demo-fb',platform:'facebook',nickname:'示例主页',external_id:'456',state:'connected'},
 {id:'demo-ig',platform:'instagram',nickname:'示例专业账号',external_id:'789',state:'connected'},
 {id:'demo-wx',platform:'wechat',nickname:'示例视频号',external_id:'wx123',state:'connected'}]
const assets=[{id:'demo-video',filename:'江南园林示例.mp4'}]
const plans=[{id:'demo-plan',name:'园林介绍',state:'enabled',publish_at:'2026-12-17T02:00:00Z',target_count:2,published_count:1,failed_count:1}]
const records=[{id:'demo-overdue',name:'旧测试计划',platform:'douyin',nickname:'示例砖雕账号',external_id:'demo123',state:'waiting',overdue:true,attempts:0,next_at:'2026-12-16T01:00:00Z'},
 {id:'demo-record-1',name:'园林介绍',platform:'douyin',nickname:'示例砖雕账号',external_id:'demo123',state:'published',manually_confirmed:true,next_at:'2026-12-17T02:00:00Z'},
 {id:'demo-review',name:'江南园林示例',platform:'xiaohongshu',nickname:'示例小红书账号',external_id:'demo-xhs',state:'unknown',next_at:'2026-12-18T03:00:00Z'},
 {id:'demo-record-2',name:'园林介绍',platform:'facebook',nickname:'示例主页',external_id:'456',state:'failed',error:'示例失败原因',can_retry:true,next_at:'2026-12-17T02:00:00Z'}]
window.fetch=async (input,init) => {
 const url=String(input)
 if(!url.startsWith('/api/workspace/')) return original(input,init)
 if(new URL(url,location.origin).searchParams.get('section')==='review')
  return Response.json({caption:'白墙嵌青砖花窗造江南园林\n#江南园林 #砖雕',submittedAt:'2026-12-18T03:00:00Z',
    url:'/tests/fixtures/social-manual/sample.mp4'})
 if(init?.method==='POST') {
  const posts=JSON.parse(document.documentElement.dataset.demoPosts || '[]')
  posts.push(JSON.parse(String(init.body)))
  document.documentElement.dataset.demoPosts=JSON.stringify(posts)
  return Response.json({id:'demo-saved'})
 }
 const section=new URL(url,location.origin).searchParams.get('section')
 const second=url.includes('/demo-b/')
 const items=section==='accounts' ? (second ? [] : accounts) : section==='assets' ? (second ? [] : assets) :
  section==='plans' ? (second ? [] : plans) : section==='records' ? (second ? [] : records) : []
 return Response.json({items,integrityReady:true,metaConfigured:true,instagramMediaConfigured:true,metaManualReady:true,channelsManualReady:true,worker:'manual'})
}
function Demo(){
 const [section,setSection]=useState('accounts'),[company,setCompany]=useState('demo-a')
 return <main style={{fontFamily:'system-ui,sans-serif',maxWidth:1050,margin:'24px auto',padding:24,color:'#222',background:'#fff'}}>
  <p style={{background:'#fff3cf',padding:12}}>隔离演示 · 虚构数据 · 不连接真实账号</p>
  <header style={{display:'flex',alignItems:'center',gap:20,borderBottom:'1px solid #ddd',padding:'12px 0'}}>
   <strong>NovaSite · 社媒运营</strong><select aria-label="切换公司" value={company} onChange={e=>setCompany(e.target.value)}>
    <option value="demo-a">示例公司 A</option><option value="demo-b">示例公司 B</option></select>
  </header>
  <nav style={{display:'flex',gap:8,padding:'16px 0'}}>{sections.map(([id,label])=>
   <button key={id} onClick={()=>setSection(id)} style={{padding:'8px 14px',background:section===id?'#e3eaff':'#fff',border:'1px solid #ccd2db',borderRadius:6}}>{label}</button>)}</nav>
  <SocialWorkspace key={company+section} company={company} section={section} canManage canEdit />
 </main>
}
document.body.style.background='#f5f6f8'
document.documentElement.dataset.demoPosts='[]'
createRoot(document.getElementById('root')!).render(<Demo/>)
