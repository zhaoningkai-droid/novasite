import { AsyncLocalStorage } from 'node:async_hooks'
import { getPayload, type Payload } from 'payload'
import type { Tenant } from '@/payload-types'

type Row = Record<string, any>
type DemoSource = { find: (options: Row) => Promise<any>; findByID: (options: Row) => Promise<any> }
const context = new AsyncLocalStorage<DemoSource>()

/** A request-scoped read source used exclusively while rendering standalone samples.
 * Normal tenant requests always use Payload and its existing access checks.
 */
export const templatePayload: typeof getPayload = async (...args) =>
  (context.getStore() as Payload | undefined) || getPayload(...args)

export function withDemoSource<T>(source: DemoSource, render: () => Promise<T>) {
  return context.run(source, render)
}

const image = (name: string) => name.startsWith('/') ? name : '/template-demos/industry/assets/' + name + '.webp'
const rich = (text: string) => ({
  root: { type: 'root', version: 1, direction: 'ltr', format: '', indent: 0,
    children: [{ type: 'paragraph', version: 1, direction: 'ltr', format: '', indent: 0,
      children: [{ type: 'text', version: 1, text, detail: 0, format: 0, mode: 'normal', style: '' }] }] },
})
const media = (url: string) => ({ id: 1, url, alt: '模板样例', width: 1600, height: 1000 })
const profiles: Record<string, { company: string; title: string; names: string[]; hero: string; images?:string[] }> = {
  'executive-industrial-pro-v1': {company:'匠境建筑配套',title:'让传统之美，与现代营造相遇。',names:['屋面瓦件','庭院构件','装饰材料'],hero:'/sites/sinotile/hero-glazed-temple-roof.webp',images:['/sites/sinotile/products/glazed-roof-tiles.webp','/sites/sinotile/products/courtyard-roof.webp','/sites/sinotile/products/grey-clay-roof-tiles.webp']},
  'plush-607-v1': {company:'绒序工坊',title:'以柔软的触感，传递细腻的心意。',names:['动物玩偶','创意抱枕','礼品定制'],hero:'/sites/k712/asset-cc2bce3e95fc37d9.webp',images:['/sites/k607/35b2040caa9ad9f468c1a3c04f22eb82.png','/sites/k607/663fdfbfb31ac941340ef3f84c75fe47.jpg','/sites/k607/bf1994c89d6d9422fd2396495a08ac3b.jpg']},
  'plush-712-v1': {company:'绒序设计',title:'柔软有形，创意无界。',names:['动物玩偶','创意抱枕','礼品定制'],hero:'/sites/k712/asset-cc2bce3e95fc37d9.webp',images:['/sites/k607/35b2040caa9ad9f468c1a3c04f22eb82.png','/sites/k607/663fdfbfb31ac941340ef3f84c75fe47.jpg','/sites/k607/bf1994c89d6d9422fd2396495a08ac3b.jpg']},
  'power-engineering-v1': { company:'启衡工业',title:'以可靠制造，连接全球合作。',names:['工业控制系统','配电设备','自动化部件'],hero:'power-hero' },
  'precision-light-v1': { company:'明序精密',title:'精密制造，让每一处细节更可靠。',names:['精密组件','测量部件','自动化配套'],hero:'power-technician' },
  'atelier-industry-v1': { company:'序间制造',title:'关于制造，关于细节。',names:['工业组件','工程配套','定制产品'],hero:'fastener-hero' },
  'interior-575-v1': { company:'栖间家居',title:'让生活，回归舒适的尺度。',names:['装饰五金','连接配件','安装组件'],hero:'fastener-hardware' },
  'machinery-710-v1': { company:'恒序机械',title:'稳定运行，始于专业制造。',names:['驱动组件','控制设备','工程配件'],hero:'power-technician' },
  'solar-test-655-v1': { company:'曜川能源',title:'清洁能源，面向可持续的未来。',names:['能源控制柜','光伏连接组件','系统配套'],hero:'power-hero' },
  'allynav-v1': { company:'拓野科技',title:'以科技，让每一次作业更精准。',names:['智能控制设备','导航控制组件','自动化配套'],hero:'power-panel' },
  'trinasolar-energy-v1': { company:'曜川能源',title:'智慧能源，驱动零碳未来',names:['能源控制系统','工业储能配套','光伏系统组件'],hero:'power-hero' },
  'spec-supply-v1': { company:'恒序工程供应',title:'产品规格清晰，工程采购从容。',names:['工程连接件','配套五金','工业组件'],hero:'fastener-hero' },
}
function matches(row: Row, where?: Row): boolean {
  if (!where) return true
  if (where.and) return where.and.every((w: Row) => matches(row,w))
  if (where.or) return where.or.some((w: Row) => matches(row,w))
  return Object.entries(where).every(([key, condition]) => {
    const value = row[key]?.id ?? row[key]
    const c = condition as Row
    if ('equals' in c) return value === c.equals
    if ('in' in c) return c.in.includes(value)
    if ('not_equals' in c) return value !== c.not_equals
    return true
  })
}
export function demoDataset(key: string) {
  const profile = profiles[key]
  if (!profile) throw new Error('No standalone sample for this template')
  const intro = '此页面展示网站的布局与功能。选用后替换为您的企业介绍、真实产品、图片和项目资料。'
  const createdAt = '2026-10-01T00:00:00.000Z'
  const common = { tenant: -1, _status:'published', featured:true, enabled:true,
    createdAt, updatedAt:createdAt, publishedAt:createdAt }
  const images = profile.images || ['power-cabinet','power-panel','power-wiring','fastener-bolts','fastener-nuts','fastener-hardware']
  const products = Array.from({length:9},(_,i) => ({...common,id:i+1,slug:'sample-'+(i+1),
    title:profile.names[i%3]+' '+String(i+1).padStart(2,'0'),summary:intro,model:'DEMO-'+(i+1),
    category:{id:i%3+1,name:profile.names[i%3],slug:'category-'+(i%3+1)},sortOrder:i,
    heroImage:media(image(images[i%images.length])),gallery:[media(image(images[i%images.length]))],
    description:rich(intro),content:rich(intro),specifications:[{label:'资料说明',value:'演示数据，以实际供货资料为准'}] }))
  const categories = profile.names.map((name,i)=>({...common,id:i+1,name,slug:'category-'+(i+1),
    description:intro,cover:media(image(images[i])),sortOrder:i}))
  const editorial = (kind: string) => ['方案与应用','产品与工艺','选型与交付'].map((title,i)=>({
    ...common,id:i+1,slug:'sample-'+(i+1),title:kind+' · '+title,summary:intro,
    heroImage:media(image(images[i])),cover:media(image(images[i])),content:rich(intro),body:rich(intro),
    category:{id:1,name:kind,slug:'category-1'},country:'演示项目',industry:'制造业',sortOrder:i,
  }))
  const site = {
    id:-1,slug:'template-sample',name:profile.company,status:'building',
    createdAt,updatedAt:createdAt,enabledLocales:['zh'],defaultLocale:'zh',
    branding:{companyName:profile.company,headerText:profile.company,primaryColor:'#203c53',accentColor:'#bd6d42',
      tagline:'企业网站效果演示',heroTitle:profile.title,heroDescription:intro,
      heroImageURL:image(profile.hero),navigationBannerURL:image(profile.hero)},
    contact:{email:'hello@example.com',phone:'+86 000 0000 0000',address:'演示地址 · 请替换企业信息'},
    fixedPages:{homepage:{heroTitle:profile.title,heroDescription:intro,
      banners:[{id:'demo',title:profile.title,description:intro,desktopImage:image(profile.hero)}],
      companyIntroTitle:'以专业能力，回应每一份信任',companyIntro:intro,introImage:media(image(profile.hero)),
      showInquiryForm:false,showVideo:false,showStrength:true,
      strengthItems:[{id:'1',label:'产品目录',value:'01',unit:''},{id:'2',label:'工程应用',value:'02',unit:''},
        {id:'3',label:'技术支持',value:'03',unit:''},{id:'4',label:'交付服务',value:'04',unit:''}]},
      about:{title:'关于'+profile.company,intro,modules:[{id:'1',title:'专业制造与工程配套',description:intro,image:media(image(profile.hero))}]},
      aboutPage:{title:'关于'+profile.company,intro,modules:[{id:'1',title:'专业制造与工程配套',description:intro,image:media(image(profile.hero))}]},
      contactPage:{showInquiryForm:true},footer:{description:intro}},
  } as unknown as Tenant
  const collections: Record<string, Row[]> = {
    products,'product-categories':categories,news:editorial('新闻'),cases:editorial('案例'),
    posts:editorial('文章'),'news-categories':categories,'case-categories':categories,
    'blog-categories':categories,'product-specifications':[],
    faqs:['如何获取报价？','是否支持按需配套？','如何查看技术资料？'].map((question,i)=>({
      ...common,id:i+1,question,answer:rich('请提供规格、数量和项目要求。本样站仅演示功能，不发送真实询盘。'),sortOrder:i})),
    'site-navigation':[],pages:[],
  }
  const source: DemoSource = {
    async findByID(options) {
      const item=(collections[options.collection] || []).find(row=>row.id===Number(options.id))
      if (!item) throw new Error('Sample record not found')
      return item
    },
    async find(options) {
    let docs = (collections[options.collection] || []).filter(row=>matches(row, options.where))
    const totalDocs = docs.length,limit=options.pagination===false?Math.max(1,totalDocs):options.limit||10
    const page=Number(options.page)||1,totalPages=Math.max(1,Math.ceil(totalDocs/limit))
    docs=docs.slice((page-1)*limit,page*limit)
    return {docs,totalDocs,totalPages,page,limit,hasNextPage:page<totalPages,
      hasPrevPage:page>1,nextPage:page<totalPages?page+1:null,prevPage:page>1?page-1:null}
  }}
  return {site,source}
}
export const standaloneKeys = Object.keys(profiles)
