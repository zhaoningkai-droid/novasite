# 社媒运营中心第一阶段预检记录

日期：2026-12-16
状态：部分核验完成，账号授权与发布实测待执行。

## 本轮范围

核查 NovaSite 本地运行状态、已确认的开源项目源代码与官方接口前置条件。不读取密钥，不打开登录会话，不添加账号，不上传、不定时、不发布任何真实视频。

## 本机预检

- `platform-v1` 当前有大量既有未提交变更（检查时 `git status --short` 为 247 行状态条目）。本次没有修改业务代码或既有变更。
- Node.js v25.9.0、pnpm 11.25.0、Docker 29.1.3、Docker Compose v2.40.3 可用。NovaSite 文档要求 Node.js 22，当前版本与文档运行基线不一致，需在后续启动前核实兼容性。
- 仓库本地 `.env` 文件存在，未读取其内容。
- PostgreSQL 容器运行，`scripts/novasite-local.sh status` 报告数据库正常。
- NovaSite 后台当前未运行，`http://localhost:3100/health` 无响应。
- 状态脚本报告 AI 云剪 Worker 异常退出，残留 PID 96529 已失效。
- 所以目前没有可供网页操作的本地后台，云剪成片链路也未就绪。本轮未启动或重置服务，避免影响现有环境。

## 平台代码／授权预检

| 平台 | 不登录即可确认的路径 | 真实授权或发布仍需确认 |
|---|---|---|
| 抖音 | SAU 有登录、检查、上传命令；立即发布代码以页面到达作品管理路径作为判断 | 扫码是否持续有效；目标作品是否实际可见；审核中与成功的区分；时长、封面、文案限制 |
| 视频号 | SAU 提供独立 Tencent/WeChat 登录与上传入口，接受标题、描述、标签、定时和封面字段 | 登录后的实际执行者与目标视频号身份；上传后状态；封面默认首帧是否可行；失败和作品链接 |
| Facebook | 官方页面发布需要有管理权限的公共主页；BrightBean 支持帖子与排程接口 | NovaSite 发起绑定能否顺利返回；测试角色/应用模式的可见性；实际视频公开状态、处理完成和作品 URL |
| Instagram | 官方内容发布面向专业账号；BrightBean 声明支持 Reels 和 Inbox | 账号类型、授权流程、主页关联、视频文件公网获取、处理完成和作品 URL |
| TikTok | 官方 Direct Post 审核要求面向广泛用户，明示内部团队工具不符合审核目标 | 不能先假定内部 NovaSite 可取得公开直发权限。需另行判断是否采用允许的人工辅助流程 |
| 快手 | 官方上传发布 API 存在，需要 `user_video_publish` 权限和平台 OAuth | 申请权限和真实账号发布；另验证 SAU 浏览器流程 |
| 小红书 | 官方分享 SDK 支持从第三方应用分享视频和图文；SAU 另有浏览器自动化路线 | 适用账号和客户端交互、人工确认要求、服务端定时可行性 |
| YouTube | Data API 有视频上传接口，需要 OAuth 和项目配额 | [Google 配额说明](https://developers.google.com/youtube/data/guides/quota_and_compliance_audits)当前说明默认配额内未验证项目可上传公开或不公开视频。仍需核实账号、实际可见性和配额。 |

## 开源项目源码复核

| 项目 | 固定检查版本 | 预检观察 |
|---|---|---|
| social-auto-upload | `ea113097bd14956975129f0008ecccd221d02218`，MIT | 抖音和 Facebook Page 的 UI 流程可能只返回提交／处理中，不能仅凭命令退出码显示“发布成功”。视频号为独立入口，需真实账号验证。SAU 可作为国内平台首选验证对象。 |
| BrightBean Studio | `b04b005fce528c2f9c9cc5e55de197c2f7b31899`，AGPL-3.0 | 自托管包含帖子及 inbox 接口；账号列表接口已见，NovaSite 的 API 是否能完成完整 OAuth 绑定闭环需实测。部分平台服务端会从媒体 URL 拉视频，本地文件无法直接替代，需要安全的短期公网媒体路径。 |
| Postiz | `1a298a3f002df142afe0cf9cbc739c5e471dd88a`，AGPL-3.0 | 有自托管公开接口，包括上传、发帖、OAuth 连接链接和平台集成列表。作为对照备选。 |

## 暂定结论

不部署所有候选项目。抖音及视频号先核对 SAU 独立流程，Facebook 和 Instagram 优先验证 Meta 官方授权/API。BrightBean 与 Postiz 先比较授权闭环、定时执行、回执、媒体可达和维护步骤，再选最多一个作为后续适配目标。Postiz 与 BrightBean 均为 AGPL-3.0，采用之前需安排许可证审查。

本次未连接任何平台，也未完成真实发布。平台入口、授权回调、账号长期有效、目标作品可见性、作品 URL 和定时任务仍全部待实测。任何真实对外发布须在明确账号、视频、文案、发布时间后另行确认。

## 验收证据清单

- 本机状态命令：PostgreSQL 正常、后台不可用、云剪 Worker 异常退出。
- 固定版本代码路径：SAU 抖音发布 `uploader/douyin_uploader/main.py`；Tencent 命令 `sau_commands/tencent.py`；BrightBean API 路由 `apps/api/routers/posts.py`、`accounts.py`、`inbox.py`；Postiz 路由 `apps/backend/src/public-api/routes/v1/public.integrations.controller.ts`。
- 官方说明：抖音创建视频接口、快手创建视频接口、小红书分享开放 SDK、TikTok Content Sharing Guidelines、YouTube videos.insert/API revision history、Meta Instagram API 文档。

## 本轮启动复核（追加）

- 使用项目现有启动脚本 `NOVASITE_NO_OPEN=1 npm run local:start`。该脚本只启动已运行的 PostgreSQL 服务、Next.js 本地开发后台和配置的视频 Worker，没有运行迁移、seed 或清理数据库。
- 尽管本机 Node.js 为 v25.9.0（项目 README 目标 Node 22），本地后台仍成功启动。Next.js 输出 `Ready`；`GET /health` 返回 HTTP 200，健康响应为 `database: ok, status: ok`。
- `npm run local:status` 显示数据库正常、后台正常（`http://localhost:3100/admin`）、AI 云剪 Worker 在线（PID 9446）。
- 浏览器中已有本地登录标签仍停留在登录页。本轮未输入账号或密码、未访问客户数据页面、未授权平台账号。
- 发现 Worker 日志在后台启动前有连接重试，随后正常连接并持续 claim 检查。健康检查和 Worker 状态当前正常。构建输出含现存 `plugin-redirects` 字段告警，暂未影响本地启动。

当前第一阶段只完成本机就绪与源码预检。由于还没有进入指定公司、未选定并绑定真实社媒账号，也未提供具体视频/文案/发布目标，本轮没有上传或对外发布。下一步可在用户登录后逐个平台做只读授权状态与草稿验证，再按单个平台、单个账号、指定测试内容完成发布证据。

## 隔离运行验证

- SAU 固定提交使用 uv 创建 Python 3.12 虚拟环境。冻结锁安装后命令缺少 tinycss2，重新解析依赖并从示例创建空配置后，四个平台的帮助入口正常。该修复仅在临时副本中进行。
- SAU 抖音声明测试 7 项中 5 项通过、1 项失败、1 项报错。旧位置参数对应关系不符，模拟页面的等待方法不可异步等待。视频号模拟验证测试因截图时元素脱离页面失败。未修改上游源码，需在适配时覆盖这些场景。
- BrightBean 固定提交镜像构建成功，独立内部 Docker 网络及 PostgreSQL 完成迁移，容器内请求首页返回登录页。宿主机无法访问内部网络映射，未完成 OAuth 联调。
- BrightBean 帖子路由、发布校验、收件箱路由测试共 73 项通过。测试使用隔离数据库和模拟数据，无法证明真实平台授权与发布成功。
- Postiz 保留为备选，完成源码接口核对，尚未运行服务。
- 本次未上传真实文件、绑定账号或发布作品。隔离验证结果支持继续设计页面，真实平台能力仍待联调。
