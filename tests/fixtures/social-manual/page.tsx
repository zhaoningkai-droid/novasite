import {useState} from 'react'
import {createRoot} from 'react-dom/client'
import {SocialWorkspace} from '../../../src/platform/components/SocialWorkspace/SocialWorkspace'
function Page() {
  const [section,setSection] = useState('publish')
  const [company,setCompany] = useState('fixture-a')
  return <main style={{maxWidth:1080,margin:'24px auto',fontFamily:'system-ui',padding:20,background:'#fff',color:'#222'}}>
    <p style={{background:'#fff3cf',padding:12}}>隔离验收 · 模拟平台 · 不连接外部平台</p>
    <header><strong>NovaSite · 社媒运营</strong>　<select aria-label="切换公司" value={company} onChange={e=>setCompany(e.target.value)}>
      <option value="fixture-a">测试公司 A</option><option value="fixture-b">测试公司 B</option></select></header>
    <nav style={{display:'flex',gap:12,margin:'16px 0'}}>{[['accounts','账号管理'],['publish','视频发布'],['plans','发布计划'],['records','发布记录']].map(([id,label])=>
      <button key={id} onClick={()=>setSection(id)}>{label}</button>)}</nav>
    <SocialWorkspace key={company+section} company={company} section={section} canManage canEdit />
  </main>
}
createRoot(document.getElementById('root')!).render(<Page/>)
