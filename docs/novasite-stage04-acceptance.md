# NovaSite 商业化 V2.0 第04阶段验收记录

## 范围与环境

在 `commercial-v2-development` 本地分支复用现有工作台和独立站后台。测试使用本机独立 PostgreSQL 容器及虚构企业，不连接生产数据库，不部署，不向真实邮箱发信。企业 A 按专业版 1499 元场景模拟，默认英语。企业 B 按标准版 899 元场景模拟，启用中英双语。此次测试账号以现有客户角色验证权限，未创建真实商业订单或修改套餐价格。

## 现有后台能力与客户菜单

| 入口 | 客户可用内容 |
| --- | --- |
| 网站数据 | 本企业内容数量、询盘统计、已配置的 GA4 数据及导出；未连接时显示状态 |
| 询盘收件箱 | 搜索、筛选、查看详情、状态及备注、导出 |
| 首页管理 | 模板支持的轮播图、推荐内容、企业介绍显示、实力、视频、询盘及页脚配置 |
| 分类管理 | 管理已支持的内容分类 |
| 内容管理 | 产品、新闻、案例、博客的列表、编辑、草稿与发布，按现有能力维护图片与 SEO 内容 |
| 企业图片 | 查看及上传本站图片，图片可在支持的编辑器中选择 |
| SEO 文案 | 维护现有站点 SEO 内容 |
| 关于我们、常见问题、联系我们 | 维护现有企业介绍、问答及联系方式 |
| 网站导航 | 维护现有导航 |
| 顶部预览网站、内容语言 | 打开当前企业对应语言的网站，切换已启用的内容语言 |

客户默认不显示站点与模板底层设置、GEO、知识库、视频、社媒、商业管理及 AI 批量填站入口。内部人员沿用原有权限。实际可用模块仍取决于已有授权，不批量撤销历史权限。

## 修复内容

- 将中文管理界面与网站内容语言分开。默认使用站点语言，列表缺少当前标题时为已发布内容显示其他已启用语言标题及标记。编辑时关闭隐式语言回退，并拒绝语言已切换的旧页面保存。
- 首页编辑预览改用当前企业及内容语言。修复旧轮播数据缺少跳转类型导致保存失败，以及客户读取新闻分类被拒绝的问题。
- 修复客户授权媒体读取，提供企业图片入口，沿用现有媒体接口及企业范围。移除图片引用不会主动删除共享文件。
- 修复新建产品和文章保存后编辑页面路由未正确切换的问题，使用路由跳转进入已保存内容。
- 客户文章页面不再触发内部翻译请求。已发布的 GEO 文章仍可按普通网站内容查看和维护。
- 网站统计对无 GA4 配置的客户显示未连接提示，隐藏其无权操作的配置入口。
- K712 询盘标签及提示按语言显示，必填标识遵循站点配置。产品图库预留比例空间并保持图片比例。实际询盘表单使用 POST 作为脚本未加载时的默认提交方式，避免表单内容进入网址。

## 验证范围

- 使用本地浏览器登录超级管理员、已分配企业的运营账号和两家企业客户账号。检查客户菜单、预览和站点语言。
- 隔离企业创建产品、图片、新闻及博客，核对对应后台列表和编辑页面。跨企业页面与写入拒绝访问。浏览器检查客户对 GEO、知识库、视频、社媒及站点模板入口的限制。
- 使用英文默认语言及双语站点检查内容语言切换。旧语言页面保存请求返回 409。
- 普通客户浏览器新增产品、上传两张图片、调整顺序、修改详情、发布更新并打开前台产品页。首页 Banner 和联系方式保存成功，前台预览展示更新内容。
- 前台提交测试询盘返回 201，所属企业收件箱可打开详情。通知开关关闭，未发送邮件。
- 商业套餐、商业规则、网站统计、询盘隔离、模板询盘回归等 26 项通过，另有语言及表单文案测试 3 项通过，合计 29 项。生产构建与 TypeScript 检查通过，构建有警告。

## 截图与教学

- 截图位于 [artifacts/novasite-stage04/](../artifacts/novasite-stage04/)。
- `before/` 为基线版本对照。 `after/` 为测试后台、前台及操作截图。 `role-review/` 为早期角色检查。
- 客户教程为 [客户独立站后台操作指南](客户独立站后台操作指南.md)。

## 边界与风险

- 本次未操作正式服务器、生产数据库或真实客户数据。生产部署、真实 SMTP 投递和 GA4 实际报表需要另外验证。
- 已验证当前测试模板及数据的路径，尚未逐一覆盖全部模板和所有编辑字段。复杂历史多语言内容仍需人工检查。
- 测试企业未绑定真实付费订单。上线前需用实际交付配置复核授权和站点内容。
- 不承诺所有模板的视觉表现一致。图片来源、旧站特殊模块及实际客户素材仍需交付时预览确认。

## 复测方法

`scripts/seed-stage04.mts` 仅接受指定隔离数据库地址。浏览器脚本位于 `scripts/stage04-*.mjs`，默认使用本地 3204 端口。先启动隔离数据库并完成现有 Payload 测试库初始化，再执行种子脚本。浏览器测试需启用 `STAGE04_ISOLATED=true`。前后对照脚本另需在 3205 启动基线版本。测试账号仅供隔离环境使用。

## 本期交付判断

现有后台已具备普通外贸企业交付所需的主要操作能力，隔离环境已验证上述关键路径。正式交付前仍需确认生产部署配置、客户实际权限、所选模板的内容映射及真实域名预览。邮件与 GA4 未进行外部服务实测，询盘可在后台查看，不能据此认定邮件已送达。若合同要求邮件通知或 GA4 报表，需在交付前完成相应配置与验证。

## 修改文件清单

截图集中在 `artifacts/novasite-stage04/`。其余本期文件如下。

- `docs/客户独立站后台操作指南.md`
- `scripts/seed-stage04.mts`
- `scripts/stage04-browser.mjs`
- `scripts/stage04-capture.mjs`
- `scripts/stage04-compare.mjs`
- `scripts/stage04-inquiry-ui.mjs`
- `scripts/stage04-permissions.mjs`
- `scripts/stage04-ui.mjs`
- `src/app/(workspace)/api/workspace/[company]/active-locale/route.ts`
- `src/app/(workspace)/api/workspace/[company]/categories/[categoryType]/route.ts`
- `src/app/(workspace)/api/workspace/[company]/homepage/banner/route.ts`
- `src/app/(workspace)/workspace/[company]/website/analytics/page.tsx`
- `src/app/(workspace)/workspace/[company]/website/content/blog/[postID]/edit/page.tsx`
- `src/app/(workspace)/workspace/[company]/website/content/blog/new/page.tsx`
- `src/app/(workspace)/workspace/[company]/website/content/blog/page.tsx`
- `src/app/(workspace)/workspace/[company]/website/content/cases/[caseID]/edit/page.tsx`
- `src/app/(workspace)/workspace/[company]/website/content/cases/new/page.tsx`
- `src/app/(workspace)/workspace/[company]/website/content/news/[newsID]/edit/page.tsx`
- `src/app/(workspace)/workspace/[company]/website/content/news/new/page.tsx`
- `src/app/(workspace)/workspace/[company]/website/content/news/page.tsx`
- `src/app/(workspace)/workspace/[company]/website/content/page.tsx`
- `src/app/(workspace)/workspace/[company]/website/homepage/page.tsx`
- `src/app/(workspace)/workspace/[company]/website/media/page.tsx`
- `src/platform/allynav-template/Template.tsx`
- `src/platform/antique-tile/RFQForm.tsx`
- `src/platform/antique-tile/ZhInquiry.tsx`
- `src/platform/components/BlogWorkspaceEditor/BlogWorkspaceEditor.tsx`
- `src/platform/components/CaseWorkspaceEditor/CaseWorkspaceEditor.tsx`
- `src/platform/components/HomepageBannerEditor/HomepageBannerEditor.tsx`
- `src/platform/components/NewsWorkspaceEditor/NewsWorkspaceEditor.tsx`
- `src/platform/components/ProductWorkspaceEditor/ProductWorkspaceEditor.tsx`
- `src/platform/components/WorkspaceAnalytics/WorkspaceAnalytics.tsx`
- `src/platform/components/WorkspaceEditor/ContentEntryEditor.tsx`
- `src/platform/components/WorkspaceMediaPicker/WorkspaceImageLibrary.tsx`
- `src/platform/components/WorkspaceMediaPicker/workspace-image-library.scss`
- `src/platform/components/WorkspaceShell/WorkspaceFrame.tsx`
- `src/platform/components/WorkspaceShell/WorkspaceLocaleSwitcher.tsx`
- `src/platform/components/WorkspaceShell/WorkspaceSideNavigation.tsx`
- `src/platform/components/WorkspaceTable/ContentListPrimitives.tsx`
- `src/platform/components/WorkspaceTranslations/ContentTranslationAction.tsx`
- `src/platform/inquiry/form-copy.ts`
- `src/platform/legacy-templates/ExecutiveTenantContactForm.tsx`
- `src/platform/legacy-templates/ExecutiveTenantInquiryForm.tsx`
- `src/platform/legacy-templates/ExecutiveTenantQuoteDialog.tsx`
- `src/platform/new-templates/Inquiry.tsx`
- `src/platform/reference-templates/demo/k607/CorporatePages.tsx`
- `src/platform/reference-templates/demo/k712/InnerPages.tsx`
- `src/platform/reference-templates/demo/k712/inner.css`
- `src/platform/storage/access-control.ts`
- `src/platform/workspace-article-save.ts`
- `src/platform/workspace-content-languages-label.ts`
- `src/platform/workspace-content-languages.ts`
- `src/platform/workspace-locale.ts`
- `tests/int/stage04-workspace-content.int.spec.ts`
