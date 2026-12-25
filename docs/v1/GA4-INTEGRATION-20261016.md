# GA4 本地接入记录

日期：2026-10-16。状态：本地实现，待负责人验收；尚未部署生产。

## 本次范围

负责人指定只给 `tese01` 的管理域中文预览接入测试统计；同一站点切换语言后的页面保持该站点归属。其他公司本次没有启用或修改统计配置，没有复制生产客户数据。增强型衡量总开关已由负责人确认关闭，事件由 NovaSite 统一发送。

测试站的编号及单站例外通过服务端私有环境配置提供，没有写进公开业务源码。本地原库没有对应测试公司，因此没有给其他本地公司绑定测试资源，也没有为演示统计创建客户记录。

## 已实现的数据流

1. 客户站共同 layout 根据真实 Host、公司状态及服务端开关计算是否允许采集。开发环境不挂载采集组件；普通管理域预览、后台、模板演示、本地页面均排除。唯一测试例外精确匹配服务端指定的公司路径和来源。
2. 访客允许统计后才加载 Google tag，手动发送 `page_view`，不发送表单内容、联系方式或完整外链地址。页面地址移除普通查询参数及 hash，仅保留限定字符的三个 UTM 参数。拒绝或撤回授权会关闭采集并清除当前主机的 GA Cookie。
3. 共用询盘提交器仅在接口返回 **201 且 `ok: true`** 时发送 `generate_lead`。重放或蜜罐返回的 200、错误响应均不记转化；按提交身份避免重复。WhatsApp 外链点击记录为 `whatsapp_click`，不表示已发送消息。
4. 网站数据服务端先校验当前公司的访问权限，再使用该公司绑定的资源编号读取报表。测试预览报表同时过滤主机和 `/s/公司标识/` 前缀。客户端不能传入任意资源编号查询。
5. Data API 使用服务账号、只读 Analytics scope；凭据从服务端绝对路径读取，不随页面返回。文件需权限 600、不允许符号链接。令牌留在进程内存；报表缓存约 2 分钟，失败短暂缓存。
6. 网站数据显示 PV、GA4 用户数、每日趋势、来源/媒介、热门路径和两种事件计数。范围 7/30/90 天；日期选择依据后台北京时间日历，GA4 日聚合依据资源时区。本次测试资源也是北京时间。跨时区资源需另行核对日期口径。
7. 原询盘趋势和总数仍读当前公司真实数据库，与受授权、拦截和处理延迟影响的 GA4 转化口径分开。不可用显示“—”；只有 Google 成功返回空数据才显示 0。

## 本地结构及配置

- `src/platform/analytics/ga4-config.ts`：配置校验、正式主域名限制及唯一测试例外。
- `ga4-auth.server.ts`、`ga4-reports.server.ts`：服务端 OAuth、固定 Google API、公司隔离过滤和汇总。
- `ga4-browser.ts`、`Ga4Collector.tsx`、`ga4-consent.css`：实际浏览器地址校验、授权和事件。
- `src/platform/inquiry/useInquirySubmission.ts`：只在新增成功后触发转化。
- `src/platform/components/WorkspaceAnalytics/` 及其服务器页面：报表展示和 CSV 汇总导出。
- `src/collections/Tenants.ts`、站点设置页面及 API：平台管理员维护两个公开统计编号；普通站点管理员不能更改报表映射。私钥不在此保存。
- `src/migrations/20261016_010000_ga4_property_id.ts`：新增可空 `tenants.seo_google_analytics_property_id`，已注册。回退应用不自动删列。

`.env.example` 已增加关闭状态的示例开关：`GA4_ENABLED`、`GA4_CREDENTIALS_FILE`、`GA4_PREVIEW_TEST_ENABLED` 及其 SLUG/ORIGIN/MEASUREMENT_ID/PROPERTY_ID 配置。没有任何 `NEXT_PUBLIC_` 私钥变量。

负责人已批准仅增加本地字段，本次已在原本地数据库执行该单一增列并登记迁移。没有批量执行其他迁移；开发进程使用 `PAYLOAD_MIGRATING=true` 抑制 Payload 自动推送结构，未启动翻译任务。

## 实际检查证据

- 私有凭据存在、模式 600，`.private` 和 `.env` 均被 Git 忽略。不得公开凭据、认证响应、Cookie 或原始页面快照。
- 使用实际报表模块读取指定测试资源：`ready`、`test_preview`、`Asia/Shanghai`；PV、用户、询盘事件、WhatsApp 点击均为 0。读取成功不代表采集已上线。
- 3 个隔离测试文件、12 个场景通过，覆盖：唯一测试站/相邻公司路径排除、开发及错误来源排除、正式域名和发布条件、URL 隐私过滤、报表隔离和 UV 口径、0 与失败区分、授权前无 Google tag、拒绝后停止、询盘 200/201/400 语义。全部 Google、询盘和数据库请求使用内存模拟。Node 25 的测试需使用 `NODE_OPTIONS=--no-experimental-webstorage` 避免 Node 自带存储与 jsdom 冲突。
- 本地登录返回 303，网站数据及站点设置服务器页面均返回 200；未执行真实询盘提交或保存其他公司的统计配置。视觉细节交由负责人验收。
- 原 12 类业务表的记录数及内容指纹前后一致：6 公司、20 产品、6 新闻、6 案例、8 FAQ、74 媒体、9 模板、16 导航、33 产品分类、12 新闻分类、10 案例分类、6 询盘。指纹排除新增可空列，按原来的文本 ID 排序逐行计算。没有修改已有业务内容。
- 针对修改文件 ESLint 通过。完整仓库 TypeScript 检查仍受历史证据目录中的旧源码副本及原 `inquiry/notifications.ts` 类型错误阻塞；不能声称全仓类型检查或生产构建通过。没有为本任务顺手修复无关代码。

可复核命令：

```sh
NODE_OPTIONS=--no-experimental-webstorage ./node_modules/.bin/vitest run tests/int/ga4-isolation.int.spec.ts tests/int/ga4-reporting.int.spec.ts tests/int/ga4-collector.int.spec.ts
```

私有改前源码及数据指纹记录位于 `.private/ga4/before-20261016/`，改后校验位于 `.private/ga4/business-after.json`，只允许在本机审阅，不应提交仓库。

## 未完成及上线门槛

- **生产未修改，测试预览还未开始实际采集。** 后续需负责人确认本地效果和生产发布范围，再单独安排凭据安全交付、唯一增列及应用发布；本记录不是部署授权。
- 服务账号本次只确认有测试资源 Viewer 权限。其他公司没有配置或授权，不会自动接入。
- 管理域真实测试询盘的受控入库功能仍是原有待开发项；本次未放宽询盘接口的主机校验。因此不能承诺测试预览已能提交真实询盘或验证真实转化入库。
- 客户自有域名的完整接入仍受原域名路由、证书和发布能力约束；本次没有补做这部分。只有配置主域名、两种编号、已发布且实际访问主机一致时才有正式采集条件。
- Google 数据流 URL 应为实际管理域（不要额外加 `www`）；此前错误 URL 的修改尚未收到确认。它是元数据，不替代本项目的主机和路径过滤。
- 未运行完整生产构建，未提交或推送 GitHub，未调用真实 AI 翻译、未执行 seed。

参考：[Google Data API 快速入门](https://developers.google.com/analytics/devguides/reporting/data/v1/quickstart)、[单页应用页面浏览](https://developers.google.com/analytics/devguides/collection/ga4/single-page-applications)、[服务账号 OAuth](https://developers.google.com/identity/protocols/oauth2/service-account#httprest)。
