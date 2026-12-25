# AllyNav 模板分发与客户数据适配检查

状态：待用户验收。2026-10-30。

## 独立演示

路径前缀：`/template-demo/allynav-v1/zh`（同样支持 en）。

页面族：home、products、solutions、about/about-us、news、blog、contact、faqs、downloads、search、videos、events、support、get-technical-support、privacy-policy、terms-of-use、site-map。

产品详情只允许当前 `data.ts` 中的产品 slug。新闻、博客、活动详情只允许当前样例文章 slug。单页不允许附带额外路径，未知详情 ID 和三段以上路径交由 Next notFound，避免共享组件显示空详情或错误样例。演示不查询客户数据。

## 客户内容

继续使用原 `loadIndustryTenantPage`，所有集合读取按 tenant 和当前 locale 筛选。导航及 logo 从该客户已有后台字段传入；产品 card 的 category ID 转为同租户同语种分类名称，分类链接保留原后台 slug。

solutions → 现有案例数据，downloads/search → 现有产品数据；已有三条 utility route 仅对 AllyNav 模板开放。其余源站路由别名映射仅供 renderer 调用，不额外增加客户业务路由；客户组件链接应指向现有 CMS 页面。events → news、support → faqs、技术支持 → contact、about-us → about、videos → 首页视频数据。没有可编辑法律正文模型，不引用源站或样例法律文案充当客户政策。

## 实际检查

运行 `node --import tsx scripts/verify-allynav-routing.mts`：27 条有效演示路径通过；未知产品/文章 ID、无效页面段数均被拒绝；客户内容路径保持原 CMS 映射。脚本从当前 `data.ts` 导出样例生成详情用例，样例调整后可复跑。

运行 ESLint：adapter、routing 与验证脚本 0 errors。未执行客户模板切换、内容写入或数据库变更。整仓库 tsc 收集了 docs/evidence 历史代码快照，不作为本轮质量证明；另行 scoped tsc 结果交给主任务汇总。
