# NovaSite 商业化 V2.0 第03阶段验收记录

## 范围

本地分支 `commercial-v2-development`，基线 `82f01ea`。只使用本地演示站和隔离 PostgreSQL 测试租户。未部署正式服务器，未操作生产数据库或真实客户数据。未向搜索引擎提交测试站，也未向真实收件人发信。

## 现有模板及功能

新模板注册表包含 10 项，另有古建等历史模板及专用渲染入口。注册项不等于全部通过本阶段视觉验收。产品、分类、文章、企业信息和询盘沿用现有租户数据模型。演示内容独立于客户数据。

本次选取三个不同风格的演示站。古建商务工业使用 `executive-industrial-pro-v1`，紧固件使用 `autoparts-571-v1`，家居展示使用 `plush-712-v1`。另外用 `power-705-v1` 和紧固件模板创建隔离测试租户，验证实际数据与权限。

## 发现与处理

- 产品大图原先打开新标签页。公共图库和古建客户图库增加页内放大、关闭及键盘 Escape。原图在打开放大时加载。
- 行业模板手机端先显示产品名称，再显示图片和其他内容。缺图时不显示空列。参数表支持窄屏滚动及长文本换行。
- 公共图库优先使用媒体库已有尺寸和缩略图，保留原图放大。没有尺寸的历史图片继续使用原图。
- 产品询价使用已有表单与持久化。产品编号服务端检查租户归属，产品名称和型号从数据库读取。保留访客语言、来源页及已有 UTM 参数。产品已关联时显示名称，避免输入框与真实产品不一致。
- WhatsApp 使用企业配置的号码，携带产品名称和页面地址，去除地址查询参数；未配置有效号码时不显示产品入口。
- 默认电话改为选填，客户明确配置的必填规则仍生效。网络失败保留表单及重试身份。
- 缺少翻译时优先使用企业默认语言。详情没有对应译文时不作为该语言的可索引版本。
- K712 窄屏悬浮联系方式改为底部横向排列，未配置的客户联系方式不展示空入口。
- 保留各模板原有视觉设计。首页的轮播、分类、企业展示、新闻与页脚沿用已有内容和组件，没有批量重设计。

## 截图与检查

截图在 [artifacts/novasite-stage03](../artifacts/novasite-stage03/) 下，按 `before`、`after` 和模板编号分组。每组含首页桌面与手机、产品列表手机、产品详情桌面与手机、询盘手机截图。修改后的关于、文章、联系页面截图在各模板的 `sections` 目录。截图来自本地运行的演示站，演示数据不代表真实企业资料。

[layout-check.json](../artifacts/novasite-stage03/layout-check.json) 记录 3 个站点、6 类页面、360/390/430/1440/1920 像素的 90 次检查。均为 HTTP 200，未发现文档横向溢出。此项检查不能替代所有内容组合的人工验收。

## 询盘与权限

`scripts/stage03-inquiry-check.mts` 使用本地隔离数据库与测试账号验证两个企业的产品询盘。验证产品归属、语言、来源、重复请求返回、跨企业产品拒绝和跨企业询盘读取拒绝。通知记录为 disabled，测试期间没有外发邮件。

`scripts/stage03-browser-check.mjs` 在实际测试租户中通过手机浏览器验证首页、菜单、产品列表、详情、图片放大与关闭、语言切换、WhatsApp 地址、模拟网络失败后重试和询盘落库。验证详情 canonical、结构化数据及启用索引后的 sitemap。邮件工作器的成功、失败、重试及未知确认分支使用模拟 SMTP 的回归测试验证。真实 SMTP 收件和正式 GA4 到达情况仍需单独验证。

## SEO 与性能

沿用现有详情 canonical、hreflang、robots、sitemap 与结构化数据逻辑。浏览器验证无译文页面的 noindex，以及有索引资格的隔离站点 sitemap。GA4 回归验证联系事件与 HTTP 201 后的真实询盘转化分开处理。未向 Google 或 Bing 提交测试站。

性能采样文件位于 `artifacts/novasite-stage03/performance/`。基线取 `82f01ea`，修改版使用同一台机器、Chromium、开发服务器和同一组页面。每个页面及宽度采样三次，记录中位数。开发服务器及演示素材会影响数值，不能作为正式站点的性能承诺。

| 页面 | 390px LCP 基线 / 修改后 | 1440px LCP 基线 / 修改后 |
| --- | --- | --- |
| 古建首页 | 1160 / 896 ms | 856 / 924 ms |
| 古建详情 | 856 / 812 ms | 736 / 772 ms |
| 紧固件首页 | 204 / 208 ms | 204 / 212 ms |
| 紧固件详情 | 252 / 260 ms | 252 / 260 ms |
| K712 首页 | 252 / 248 ms | 256 / 280 ms |
| K712 详情 | 180 / 188 ms | 196 / 192 ms |

本次未观察到整体加载速度的稳定提升。K712 演示首页资源传输约 13 MB，手机 CLS 约 0.18，详情桌面 CLS 约 0.29。需要单独检查其原始素材与布局位移。客户上传媒体有现成尺寸时，共用图库可减少直接加载原图的需要。

## 验证与边界

- TypeScript 类型检查与隔离环境生产构建均已通过。生产构建启动后，手机浏览器询盘及 SEO 流程复测通过。
- 8 个相关测试文件共 41 项通过。Node 25 下使用 `NODE_OPTIONS=--no-experimental-webstorage` 避免实验性存储 API 与浏览器测试环境冲突。
- 真实客户内容、真实收件、外部搜索收录及生产流量均未验证。
- 未逐一验证全部模板、全部语言和 RTL 组合。已验证中文和英文切换及缺译回退。K712 的历史文案仍有本地化完善空间。
- 第04阶段建议检查产品图片尺寸与替换、询盘收件人确认、语言翻译状态及客户可见的站点内容管理。优先复用已有字段与后台，按实际缺口开发。

## 修改文件

截图及采样数据见上述 artifacts 目录。代码、测试及文档如下。

- `scripts/stage03-browser-check.mjs`
- `scripts/stage03-inquiry-check.mts`
- `scripts/stage03-layout-check.mjs`
- `scripts/stage03-performance.mjs`
- `scripts/stage03-sections.mjs`
- `scripts/stage03-visual.mjs`
- `src/app/(sites)/s/[site]/[lang]/products/[slug]/page.tsx`
- `src/endpoints/submitInquiry.ts`
- `src/platform/industry-templates/Page.tsx`
- `src/platform/industry-templates/industry.css`
- `src/platform/industry-templates/model.ts`
- `src/platform/industry-templates/tenant.tsx`
- `src/platform/inquiry/ProductWhatsApp.tsx`
- `src/platform/inquiry/product-whatsapp.ts`
- `src/platform/inquiry/required-fields.ts`
- `src/platform/inquiry/useInquirySubmission.ts`
- `src/platform/legacy-templates/ExecutiveTenantContactForm.tsx`
- `src/platform/legacy-templates/ExecutiveTenantInquiryForm.tsx`
- `src/platform/legacy-templates/ExecutiveTenantPages.tsx`
- `src/platform/legacy-templates/ExecutiveTenantProductGallery.tsx`
- `src/platform/legacy-templates/ExecutiveTenantQuoteDialog.tsx`
- `src/platform/new-templates/ImageZoom.tsx`
- `src/platform/new-templates/Inquiry.tsx`
- `src/platform/new-templates/ProductGallery.tsx`
- `src/platform/new-templates/image-zoom.module.css`
- `src/platform/new-templates/render.tsx`
- `src/platform/new-templates/templates.css`
- `src/platform/productImages.ts`
- `src/platform/reference-templates/demo/k712/InnerPages.tsx`
- `src/platform/reference-templates/demo/k712/SiteFrame.tsx`
- `src/platform/reference-templates/demo/k712/customer-data.css`
- `src/platform/site-locales.ts`
- `tests/int/stage03-product-experience.int.spec.ts`
