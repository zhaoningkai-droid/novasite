# AllyNav 精简可复用模板 — 待用户验收

来源 https://www.allynav.com/ 。按用户本次范围：保留主要页面类型、界面与可操作功能，示例内容精简，不抓取全站文章/产品/素材。

实施在现有 platform-v1，沿用既有 Next/Payload 项目，未另开通用客户站。使用 JCodesMore/ai-website-cloner-template 的 canonical Map → Observe → Build → Compare 工作流；读取现有 k712-website-clone 的 README、AGENTS、.agents/skills/clone-website/SKILL.md（当前checkout ee3f5a2f31fd549b9593fa4f7cf6d2955ee593bb）和 full-site-clone/references/template-base.md；Next本地 server/client 文档。复用现有3100工程，不覆盖已有K607/K712。

## Map / Observe

实际浏览原首页、产品目录、AF718详情；观察胶囊导航、整屏田野横幅、产品卡、方案区、产品详情左右布局/折叠说明/报价按钮。源截图 source-products.png、source-product-detail.png。assets.json记录原始地址，本地约1.8MB少量真实素材，3个示例产品、2篇简短资讯及3个方案。示例保留中英文内容，未宣称翻译完整。

## Build

新目录 src/platform/allynav-template 的 Template.tsx 是演示和客户唯一UI组件；data.ts只含演示内容；index.tsx客户adapter读取原CMS内容/导航/图片。演示不读取任何客户资料。已在本地 templates新增 allynav-v1记录（ID12，名称智领科技 · 蓝白），未修改任何客户模板选择或客户内容、schema。

本地首页 http://localhost:3100/template-demo/allynav-v1/zh
页面：products、products/af718、products/r92、products/orchard-robot、solutions、about、news、news/precision-farming、news/future-robotics、contact、faqs、downloads、search。

客户沿用 /s/<site>/<lang> 既有CMS页面和编辑；新模板专属solutions/downloads/search仅复用现有cases/products数据。客户应用入口仍为模板库选择并保存。本轮未替任何公司选用新模板，也未执行真实客户保存/询盘发送。

## Compare / Checks

实际浏览器验证：首页下一张横幅切换；搜索AF718返回目标；产品筛选地理空间仅显示R92；产品详情放大图打开及Escape关闭；演示询盘校验后保存并提示未发送；FAQ展开；手机菜单修正为纵向且无横向溢出。浏览器手机尺寸约480px，未模拟所有设备。桌面截图local-home.png、手机local-mobile-menu.png。修复了原字体误下载斜体、下拉菜单显隐、卡片图片约束、手机菜单布局。未对完整原站逐页复刻或验收。

node_modules/.bin/eslint src/platform/allynav-template 通过，日志lint.log。
node_modules/.bin/tsc -p tsconfig.ally-check.json --noEmit --pretty false 通过（实际src检查，排除历史归档），日志typecheck.log。
生产 Next webpack 编译完成（带warnings），随后类型检查被 docs/evidence 历史快照缺失模块等错误阻塞，整项目构建未通过；见build.log。未为此更改既有全项目检查范围。

演示询盘/订阅均只存本浏览器，提示未对外发送；客户询盘沿用真实useInquirySubmission。订阅尚未接第三方邮件平台。下载为示例产品信息JSON，不伪造原厂技术手册。实际客户保存/跨语言展示仍待用户验收。
