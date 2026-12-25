# 独立站翻译与 GEO 生成：排查结论及修复技术方案

日期：2026-11-08。状态：仅完成只读排查与方案，未实施修复，待用户验收方案。

## 1. 给接手模型的执行边界

本次要求：先排查翻译不稳定、切换页面后似乎停止，以及 GEO 无法生成新文章；交付可以直接指导后续修复的技术文档。本轮没有修改业务代码、线上配置、客户内容，没有重试任务、调用模型、发布文章或执行迁移。

用户追加明确要求：**所有客户均不设置 AI 调用额度限制**。本方案据此取消平台和客户每日/月度额度、单任务累计调用次数上限；保留用量记录。不得继续采用“提高额度”“次日自动恢复额度”作为最终方案，也不得偷偷换成另一种总量限制。

并发排队、单次请求大小、超时、幂等、防重复写入、故障重试退避仍是执行机制，不是客户累计额度。供应商返回的余额不足或限流必须如实区分为外部服务错误，平台无法通过取消自身额度消除供应商限制。

项目根目录：`/Users/yunduo/Documents/ChatGPT/网站类/platform-v1`。先读 `AGENTS.md` 和 `docs/admin-redesign/COLLABORATION.md`；后续写 Next 代码前读项目安装版本的本地文档。保留工作区已有修改，不整体 reset，不自动把无关改动一起提交。当前只读核查时 HEAD 为 `00469a24379001e8a108dce42d9fc845e40742f4`，线上使用独立构建镜像，不能把 HEAD 等同线上全部源码。

本方案不包含模板改版、拓合诺完整业务验收、自动发布计划恢复或全平台重构。生产迁移、历史数据恢复和部署按后续授权分阶段执行。

## 2. 结论与证据等级

### 2.1 GEO 本次故障：已确认直接原因

2026-11-08 在线数据库只读查询：

- `platform_geo.generation_jobs` 共 35 条：成功 19，`SNAPSHOT_CHANGED` 失败 14，历史 `INVALID_OUTPUT` 失败 2。
- 14 条新失败均属于 tenant 5、任务 `c4aeca93-4707-4c81-9295-8db2cf4bede4`（上线服务器测试关联知识库产品）。
- 创建时间 UTC 02:06:39 至 02:08:29，即北京时间 10:06:39 至 10:08:29。
- 这 14 条的 `context.optimization.version=1`，当前优化词记录 `version=2`；素材组仍存在、`archived=false`、`entry_type=group`。
- 全部 `current_attempt IS NULL`。错误发生在模型派发前，不是模型生成超时，也不是生成进程未运行。
- 错误消息：优化词或素材组已变更，请更新任务后重新创建本批生成。

代码链路：`GeoCreation.generateArticle` → generation POST → `enqueueGeoArticleJobs` 用已保存任务 snapshot 入队 → worker `runOneGeoArticle` → `refreshArticleContext` 比较当前优化词版本 → 抛 `SNAPSHOT_CHANGED`。

设计缺口：入队和“可生成数量”只按旧快照计算，实时一致性检查留到 worker；因此用户先收到“已提交”，随后失败。`retry()` 仅把原记录改回 queued，不刷新 context，同样的旧配置将再次失败。不能删除版本检查来掩盖问题。

### 2.2 翻译：已确认存在多类故障，不能归为一个网络原因

线上 `platform_jobs.product_translation` 共 159 个历史任务：completed 22、failed 131、partial 6；查询当时没有 queued/running。tenant 5 有 153 条，tenant 1 有 4 条，tenant 2 有 2 条。最新任务更新时间是 10 月 25 日，不是今天。

按任务的各语言 state 统计（**语言尝试记录数，不是独立任务数/客户数，也不是实时失败率**）：

| 错误 | 数量 | 结论 |
| --- | ---: | --- |
| COST_COMPANY_DAILY_LIMIT | 298 | 历史翻译受平台自设客户日额度拦截 |
| SAVE_FAILED，通用“请重试此语言” | 266 | 底层异常被通用文案覆盖，具体异常未保留 |
| SAVE_FAILED，通用“请重试” | 196 | 同上，不能断言全部由网络或同一保存问题造成 |
| SAVE_FAILED，企业实力等必填字段无效（截断消息合并统计） | 12 | 确有 Payload 字段校验失败 |
| SAVE_FAILED，公司名称及企业实力字段无效 | 6 | 确有字段校验失败 |
| SAVE_FAILED，公司名称无效 | 6 | 确有字段校验失败 |
| SAVE_FAILED，id 无效 | 1 | 确有字段/关系标识校验失败，具体路径待复现 |
| UNEXPECTED_NUMBER | 10 | 数字保真校验拒绝输出；是否误报需比对具体输入输出 |

已知额度配置：预算开启、每公司每日 250000 units、每月 5000000 units、单任务最多 500 次请求。这是内部计量值，不是人民币。历史日消耗接近 250000，但准入还会预留下一请求估算值，因此未恰好达到 250000 也可能被拦截。

今天账本 tenant 5 只有 1 条 known、104 units，且 `job_id IS NULL`，属于非队列调用。**今天没有新增后台翻译任务记录，不能声称今天仍是额度不足，也不能证明用户今天点击的具体按钮。**

### 2.3 页面切换问题的准确边界

存在两种完全不同的入口：

1. 整项/批量翻译：产品队列及 `useContentTranslation`，提交任务到数据库，worker 独立执行。切换页面取消的是前端请求/轮询，已提交的数据库任务不应取消。超过 50 项的客户端分批提交可能在卸载时尚未全部发出；20 秒提交超时也可能造成“服务端已接收、前端未知”。这两个边界是代码可见风险，本轮未做生产写入复现。
2. `AITranslateField` 和顶部翻译助手：同步 `/ai/translate` 请求，结果存在组件内；字段译文要手工“填入此字段”后保存。组件卸载会 abort 前端 fetch、丢弃内存预览。服务端当前使用自身 35 秒超时，未将 request.signal 接入供应商请求，因此前端取消不等于服务端请求必然停止，甚至可能已产生用量但用户看不到结果。

不能承诺“去掉 AbortController 就解决”。应保留旧公司响应隔离，将需要持久化的工作交给后台。

### 2.4 已确认的提示与恢复缺口

- `translationViewLabel` 只映射未翻译/翻译中/已完成，failed 和 partial 均退回未翻译。
- `useContentTranslation` 对各种失败统一“上次翻译未完成，请重新选择相应内容后点击翻译”，没有给出可操作的具体原因。
- 领取器只领取 queued 或租约过期 running，failed/partial 不会自动续跑；跨过历史额度周期也不会自动恢复旧任务。
- `contentTranslationViews` 通过源指纹和成功任务计算完成度；源内容改变会使旧成功不再算当前版本完成。这是保护逻辑，界面应显示“原文已更新”，不能误报“从未翻译”。
- GEO“记录”链接在当前列表跳到成功文章列表，不展示失败 job；失败原因和 retry API 在用户主流程中缺少清晰入口。
- GEO 列表存在旧“已提交 2 篇”的 notice，同时行状态已显示失败，容易误导。

### 2.5 部署与证据限制

当前观察到所有容器健康，翻译 worker 与 GEO worker 已启动。健康仅能证明存活，不等于业务成功。

线上版本：Web `v1.3.3-admin-stability`；翻译 `v1-rc-20261004-7-cloud`；GEO 生成 `v1.3.1-geo-json-permissions`；GEO 发布 `v1.3.3-geo-publish-auth-ecs`。

已实际核对线上翻译 worker 的四个源码 SHA256，与本地完全相同：

| 文件（src/platform 下） | SHA256 |
| --- | --- |
| content-translation/jobs.ts | b6ad9c36ae8d6c2309a00726e7c2ef9228f69cf3afdeb117b5c16ecc7af12514 |
| content-translation/content.ts | e4609840639edc4af8f71f5fa6aa2cc586e3dd3fe9db634ef9cd5f4ca2e05d7a |
| product-translation/jobs.ts | 8da7c7f5222926807b9ddad6fe550ae5ded3791d229e9ffd46b8ee03f30ca543 |
| product-translation/provider.ts | 8af08996f245fffd24aa1617ab419bc4188e1a057409432ac72faec0c0d12927 |

因此不能仅根据 worker 标签旧就认定本次翻译由版本漂移引起。其他集合配置和 hooks 未逐文件校验。

当前 worker 近期日志只有 ready/邮件适配器提示，没有恢复出历史通用 SAVE_FAILED 的原始异常。462 条通用错误的底层根因仍未查明；保存校验的完整触发条件、数字误报和离页行为仍需隔离环境复现。不得把本报告当成这些场景已修复/已验收。

## 3. 推荐架构与用户体验

复用现有 PostgreSQL 持久队列、租约、每公司串行机制，不引入 Redis 或第二套任务系统。点击整项翻译后：

`提交中 → 已进入后台 → 翻译中/正在保存 → 完成`

可恢复错误：`自动重试中（下次时间）`；内容/权限问题：`需要处理（具体原因）`。失败状态持久保存，页面关闭不改变任务。回来按数据库读进度，刷新失败显示“状态暂不可用”，不能把任务改成失败或完成。

提交成功只有在事务提交并确认任务 ID 后成立。页面提示“已进入后台，可离开本页”。对于已保存内容按既有发布/草稿策略保存译文，不擅自发布草稿；未保存表单不能后台自动覆盖。

单字段 AI 预览也需要持久化生成结果以支持离开后找回，但不自动覆盖未保存表单：保存预览任务及结果，回来可填入；主按钮“翻译已保存内容”走自动写回队列。不要把两个模式继续用同一个模糊提示表达。

## 4. 翻译修复详细设计

### T1. 取消所有平台自设 AI 额度，保留观测

涉及 `translation-usage/budget.ts`、`provider-meter.ts`、调用它们的 queue/route/worker，以及部署 env 文档和用量测试。

- 把“计量”和“额度准入”解耦。最终代码不再根据 globalDay/globalMonth/companyDay/companyMonth/perJobRequests 拒绝调用。
- 不以设置一个很大的数字冒充无限额，不给任何客户暗设默认额度，不按套餐/角色增加额度分支。
- 不仅设置 `TRANSLATION_BUDGET_ENABLED=false` 后结束：现有代码此时 meter 返回 undefined，会同时关掉记录。改为始终记录已启用的用量账本，但不调用额度 policy 校验。
- 旧环境变量不再影响调用准入；迁移期可忽略并记录废弃提示，不能因旧变量缺失/格式错误阻断 AI。
- 用量表保留，不删历史 charged/reserved/unknown 记录。`reserved_units` 可继续作为未知用量估算，明确不是客户额度。
- 每次模型调用保留 request/attempt 标识、模型、input/output/total tokens；未知用量不得写成 0。写账本失败使用已有任务状态保证不重复提交模型，不将已生成结果直接丢弃；不建议为此引入无持久记录的并行调用。
- GEO 主链路本次未发现按客户日/月总量限制；后续全局搜索 AI 入口（扩词、问题翻译、知识库检索、正文生成、字段翻译）确认无遗留自设额度。
- 保留供应商 401/402/429 分类。402 文案改为“AI 服务账户余额不足，请管理员处理”，不混同本公司额度。
- 历史 COST_* 失败不会因取消限制自动消失，按 T6 有筛选恢复，不能全表直接置 queued。

### T2. 正确保存本地化字段，不扩大翻译范围

重点文件：`content-translation/content.ts`、`content-translation/jobs.ts`、`content-translation/hooks.ts`、`collections/Tenants.ts`、`product-translation/jobs.ts` 及相关 collection hooks。

已存在风险：homepage/about/settings 都更新同一个 tenants 文档，但构造 patch 只包含模块字段；该集合又包含其他本地化必填字段（branding.companyName、strengthItems.label、about.modules.title/description）。必须用真实 Payload + PostgreSQL 复现目标语言缺少其他模块必填值时的更新行为。

处理原则：

1. 明确区分整份源内容完整性校验与“本次只更新某模块某语言”校验。优先实现精确的更新范围校验，不为 about 翻译偷偷生成/覆盖 homepage 或品牌内容。
2. 现有目标语言非空值保留；不能从中文 fallback 复制后标记为已翻译。读取目标语言使用 `fallbackLocale:false`。
3. 为翻译 worker 的受信上下文限定模块、目标语言、任务 ID 和租约，调整必填检查时仅放行未触及且原先已缺失的其他模块字段；本次写入字段仍必须校验。请求客户端不能自行提供跳过校验权限。
4. 上述局部校验如当前 Payload 不支持，先做最小隔离实验；可改为有明确字段校验的翻译覆盖存储方案，但必须覆盖编辑读取、前台、状态与回滚，不能直接 SQL 写业务表绕过所有 hooks。
5. 数组按稳定行 ID 匹配；保留当前目标行、媒体关系与非语言属性。禁止按旧数组下标覆盖已重排的新内容。源 fingerprint 改变时进入 needs_action，不覆盖。
6. `id 无效` 分别验证数组行 ID、产品/分类 ID、关联媒体 ID；找到实际堆栈后再改，不统一删除所有 ID。
7. 内容写回、成功状态、审计在同一事务内提交。保存成功前不能标 succeeded。
8. 增加可复用的已校验译文暂存：模型结果成功而保存失败时，下次只重试保存，不重复调用模型。用 tenant+job+locale+sourceHash 绑定；加密/访问权限按已有敏感内容策略，日志不输出正文。

### T3. 错误分类与可追踪性

保留具体 code、stage、retryable、attempt、requestId/jobId、locale、nextRunAt、短中文 message。新增结构化日志，记录原始异常类型、数据库 SQLSTATE、Payload 字段路径；不记录密钥、cookie、全文或供应商完整请求。

| 类型 | 建议处理 |
| --- | --- |
| 调用前 DB/连接暂时不可用 | 自动退避重试，不当作权限撤销 |
| 供应商 429/可确认 5xx | 遵守 Retry-After，有限连续重试后显示需要处理 |
| 供应商已发送但结果不确定 | 标 unknown/needs_action，先核对已有结果，不无限重发 |
| 401/402 | 配置/供应商账户错误，等待管理员处理 |
| 字段校验失败 | 保存阶段错误，保留译文，修复后只重试保存 |
| 源变化/语言停用/真实权限撤销 | 停止旧任务，说明原因，不覆盖内容 |
| 输出 JSON/数字不一致 | 保留保真校验；按供应商现有受控修复策略，不任意放宽 |
| 历史 COST_* | 新实现不再产生；旧记录按恢复计划处理 |

连续故障的自动重试次数上限是防止同一故障循环，并非客户 AI 使用额度。建议同一错误最多 3 次连续自动重试，30s/2m/10m 加抖动；人工处理后允许再次继续，不设置日/月调用总量上限。模型派发未知结果不能用这条规则盲重试。

### T4. 持久恢复状态机与迁移

优先在现有任务表增加调度元数据，而不是另建任务体系。建议新增 `next_run_at timestamptz`、`retry_count integer default 0`、`last_error_code text`、`last_error_stage text`，新增任务状态 `retry_wait`、`needs_action`。语言状态同步增加对应状态或独立字段，保持 API/前端穷尽处理。

- active 唯一索引及 hooks 锁定规则覆盖 queued/running/retry_wait；needs_action 是否允许编辑按资源明确，源更改后旧结果必须失效。
- claim 同时选 queued、到期 retry_wait、租约过期 running，按租约 owner 防止旧进程覆盖新结果。
- 已成功语言/分块 checkpoint 不重复生成；所有重试沿用原任务身份与历史，用量可追溯。
- worker 重启不依赖页面再次访问；queue GET 不启动业务执行。
- 当前 POST 的 Next `after(runOneProductTranslation)` 是辅助执行，不是持久保证。独立 worker 确认可靠后去掉或用明确环境开关关闭生产辅助执行，防止 Web/worker 运行不同实现；不能在 worker 未可用时直接移除而不提示排队原因。
- 迁移扩展 CHECK、索引、类型和查询必须一次审核；停止旧 worker 后切换，不让不识别新状态的旧进程消费。先扩展兼容读端，再启用新状态。
- 本轮不执行迁移。执行前保存任务与业务数据基线、备份并演练恢复。

### T5. 提交与进度界面

- API 回传 accepted/skipped、jobId、真实错误、worker 可用性；skipped 区分已完成/无源文/有现存任务。
- POST 响应丢失时查询同源版本任务，复用任务，不能直接声称没提交并创建重复任务。
- 大批量不能只靠当前页面循环发 50 项：服务器保存 batch 清单和进度并拆成子任务，或者确认全部批次持久入队再提示可离开。采用前者时新增 batch schema 必须单独说明。
- 前端卸载保留 AbortController 防旧结果串公司；后台任务不接受该 abort 作为取消指令。主动取消需单独服务端状态操作。
- 行显示已完成 X/Y；点击查看各语言错误与继续入口。GET 网络失败保持上次任务状态，显示状态读取失败。
- 处理 generic catch，状态查询失败不能显示成“翻译失败”；源内容已更新不能显示成服务故障。
- 主流程只翻译已保存内容；未保存时明确“先保存再翻译”。不要为后台翻译自动提交用户未授权的其他表单改动。
- 单字段预览持久化方案单独支持 job kind 与结果取回，禁止沿用产品负 ID 编码随意塞入无法区分的字段任务；具体 schema 单独设计并测试。

### T6. 历史翻译任务恢复

先只读生成候选清单：tenant/resource/document/locale/sourceHash/错误/是否已有新成功结果/是否有 checkpoint。按最新源指纹和当前权限语言检查，排除已删除、源变更、已完成或存在活跃任务的记录。

COST_* 可在取消限制后恢复，但对同资源多次历史失败仅选最新有效任务，不把 298 条语言失败当成 298 个新任务。已生成的译文先复用；SAVE_FAILED 先修复对应保存问题，不能无差别重试 131 个 failed。保留旧错误审计，不删除历史。生产恢复清单、数量、是否会改已发布译文需要在实际执行前说明。

## 5. GEO 修复详细设计

### G1. 入队前的实时校验与准确数量

抽取共享 `validateGenerationReadiness`，由任务列表 readiness、enqueue、worker 共同调用/复用规则。校验当前租户、优化词存在及版本、素材组存在且有效、图片仍归属且可访问、任务版本及当前权限。列表读只做必要批量查询，避免每行多次网络请求。

返回可枚举 reasonCode，例如 `OPTIMIZATION_VERSION_CHANGED`、`MATERIAL_GROUP_UNAVAILABLE`、`MEDIA_CHANGED`；页面显示“配置已更新，请更新任务”，不能仍显示普通可生成数量并允许盲提交。

enqueue 在提交事务里校验，失败不写 generation_requests/jobs、不返回 202。持锁策略应保证校验与快照构造的一致性，不在 DB 锁里等待模型。worker 再校验一次，处理入队后的竞态。GET readiness 不能代替 POST 校验。

### G2. 按当前配置更新任务并生成

提供明确的“更新配置并生成”操作，展示优化词版本变更、失效素材和会受影响的问题；用户点击后服务端通过现有 task-store save 生成新 task revision，保留历史 snapshot 和文章，不直接把旧 job.context 改成新值。

如果关键词/语言/素材删除使问题不可用，列出需调整项，不自动换成别的客户素材或别的问题。对不影响事实内容的配置更新也必须记录新 revision，不能去掉 version 检查。

更新 revision 与 enqueue 用事务或明确两步并发版本检查；相同 requestId 重放返回相同任务集合及实际 acceptedCount，不能出现 replayed 响应无 count、前端显示提交 0 篇。保留去重语义；repeat 模式生成新内容需要新的业务请求，不是因为按钮重复点击。

### G3. 失败生成记录必须可达

保留现有“文章记录”，另在任务行加“生成进度/失败详情”，调用已有 GET generation。展示 job 状态、失败原因、问题、时间、是否派发模型、生成文章链接。

- SNAPSHOT_CHANGED/MEDIA_CHANGED：按钮导向更新任务，禁用普通原记录重试。
- 可恢复临时错误：按阶段重试，未派发才可自动重试。
- unknown：显式说明可能已调用，保持既有确认规则，不自动发布或重复派发。
- succeeded：跳文章，禁止重试覆盖。
- notice 由最新 batch 状态替代，显示“本批 X 成功/Y 待处理”，不长期停留在“已提交”。

### G4. 生成权限与存活监测

本地 `scripts/run-geo-articles.mts` authorize 的 catch 把查询异常也返回 false，是另一项代码风险；本次 14 条失败不是该错误。借鉴已修复的 GEO 发布授权分类，区分用户不存在/真实无权与 DB 临时查询失败；只有真实拒绝才写 ACTOR_REVOKED。调用前临时异常按退避恢复，调用后未知按 unknown 处理。

核对生产实际生成脚本与本地，不把已修复的发布 worker 当成生成 worker 已修复。当前健康心跳仅表明循环存活，新增队列最老等待时间、最近领取/成功时间、失败码统计。Web 的 workerReady 文件检查须核对容器共享目录，不能仅凭缺失文件报 worker 故障。

### G5. 本次 14 条任务的恢复方式

保留 14 条旧失败及关联记录；任务更新至有效配置后，按用户实际需要生成数量重新创建批次。不能自动补 14 篇：14 是失败尝试总数，不是已确认的新增文章需求。已有 5 篇成功文章必须保留。不自动启用暂停的发布计划，不把生成成功等同发布成功。

## 6. 文件级实施清单

| 范围 | 核心文件 | 应完成内容 |
| --- | --- | --- |
| 翻译计量 | src/platform/translation-usage/{budget,provider-meter,types}.ts | 无额度、仍计量、错误分类 |
| 翻译调度 | src/platform/product-translation/jobs.ts、scripts/run-product-translations.mts | 调度恢复、租约、保存阶段重试 |
| 通用内容翻译 | src/platform/content-translation/{jobs,content,hooks}.ts | 局部保存、字段/行 ID、源版本保护 |
| 字段定义 | src/collections/Tenants.ts 及实际报错集合 | 局部写入校验，禁止全局取消必填 |
| 翻译 UI | WorkspaceTranslations/{useContentTranslation,ContentTranslationAction,AITranslateField}.tsx、product-translation/job-view.ts、WorkspaceShell/WorkspaceTranslationAssistant.tsx | 持久进度、明确错误、预览可找回 |
| 翻译路由 | api/workspace/[company]/translations/[resource]、products/bulk-translate、products/[productID]/translations、ai/translate | 持久提交、幂等与真实返回 |
| GEO 校验 | geo/{article-context,article-store,task-store,article-api}.ts | 入队校验、当前配置、重放数量 |
| GEO 执行 | geo/{article-runner,generation-queue}.ts、scripts/run-geo-articles.mts | 授权错误分类、恢复边界 |
| GEO UI | components/GeoWorkspace/{GeoCreation,GeoArticles}.tsx | 失败记录入口、批次进度、更新任务 |
| 存储/发布 | src/migrations、部署 compose/镜像与 env 文档 | 兼容迁移、统一构建清单、回滚 |

路径均相对项目根目录。实际修改先检查文件存在与当前版本，不按行号盲贴补丁。schema 原始定义和迁移需同步，禁止只改初始化脚本却漏正式迁移。

## 7. 按问题来源设计验收，不以构建成功代替

下面测试均来自本次用户反馈和实际失败记录。先隔离 PostgreSQL + 真 Payload、模拟供应商确定响应，再少量批准的真实模型验证。

| 编号 | 场景 | 通过条件 |
| --- | --- | --- |
| T01 | 点击整项翻译收到 accepted 后离页/关标签/换公司 | 无浏览器时 worker 仍完成；返回结果已保存且公司不串 |
| T02 | 提交时离页、响应丢失、重复点击、多标签并发 | 已接收任务可找回；未接收不冒充成功；同源无重复活跃任务 |
| T03 | 51+ 项批量提交中离页 | 全部已确认接收的任务持久执行，显示未接收项，不静默丢项 |
| T04 | homepage/about/settings 目标语言缺其他模块必填值 | 当前模块完成且未修改其他模块人工内容，无必填异常死循环 |
| T05 | 数组重排/增删与翻译并发、错误 ID | 不错位写回；源改变时提示需重新翻译，不破坏关系 |
| T06 | 译文成功但事务失败/数据库断线/租约交接 | 不误报成功；恢复保存复用译文；旧 owner 不写入 |
| T07 | 部分语言已完成、部分失败 | 成功语言不重调，剩余正确续跑 |
| T08 | 原文改动/停用语言/撤销账号权限 | 停止旧任务并说明原因，其他客户不受影响 |
| T09 | 日/月历史用量超过旧限额、任务已调用超过旧次数 | 所有客户仍可调用；不产生 COST_*_LIMIT；账本继续记录 |
| T10 | 旧额度变量缺失或非法；计量暂不可用 | 不因额度配置阻断；计量故障按明确持久恢复处理，不重复模型调用 |
| T11 | 供应商 401/402/429/超时/数字错误 | 明确错误归因；退避符合规则；保留未知状态与内容校验 |
| T12 | 单字段预览生成中离页再回 | 结果可找回，不自动覆盖未保存草稿 |
| G01 | 任务 snapshot v1、当前优化词 v2 | 入队前识别并展示原因；无 202 假成功，无新失败 job 污染 |
| G02 | 更新有效配置并生成 2 篇 | 新 revision 与新 snapshot 一致；无页面仍完成；原文章不变 |
| G03 | 预检后配置再次变化 | worker 拦截旧任务，提供更新入口，不绕版本检查 |
| G04 | 同一 requestId 重放/双击 | 仅一批任务，acceptedCount 正确 |
| G05 | 失败记录、部分成功、unknown、老 INVALID_OUTPUT | UI 可见具体原因；恢复按钮匹配类型；不自动发布 |
| G06 | 授权查询故障与真实无权 | 两者状态不同，临时故障不被当作永久撤权 |
| G07 | worker 重启、租约过期、领取器故障 | 已存结果不重复生成，队列可恢复，监测能报真实异常 |

现有测试入口优先扩展：`tests/int/product-background-translation.int.spec.ts`、`product-translation.int.spec.ts`、`geo-articles.int.spec.ts`、`geo-article-api.int.spec.ts`、`geo-tasks.int.spec.ts`、`tests/e2e/workspace-translations.e2e.spec.ts`。具体运行命令先核对 package.json；不对生产库跑这些测试。

## 8. 推荐实施顺序和发布保护

1. 固化本报告证据，隔离库复现必填保存失败；补原始异常分类，确认通用 SAVE_FAILED 的具体根因。
2. 完成无额度计量重构与 GEO 入队预检/更新入口；先提交小范围可审查修改。
3. 完成翻译保存修复、结果暂存、持久恢复及 UI；需要迁移时先提供 DDL、数据风险与回滚演练证据。
4. 跑上表必要测试；核对所有 AI 入口没有遗留按客户或平台总量限制。不要只验证 tenant 5。
5. 生产发布前备份数据库和媒体、记录队列/文章/译文数量及内容摘要。Web、翻译 worker、GEO worker 各记录镜像 digest 和关键源码 hash。
6. 迁移先扩展兼容字段，旧 worker 停止后切新 worker；保留当前低并发，避免排队任务一次挤占后台资源。发布后先观察一个批准的样本，再执行经过筛选的历史恢复清单。
7. 回滚不删新生成文章/译文，不清空状态表；旧程序不认识新状态时先停 worker，不能只回滚镜像导致队列误处理。业务内容恢复应按记录范围处理，不用整库回滚覆盖上线后新客户编辑。

完成报告必须区分：代码已完成、隔离测试通过、已上线、真实样本通过、历史任务已恢复、待用户验收；提供 requestId/jobId、前后数据及证据，不笼统说“翻译/GEO 已全好”。

## 9. 后续模型开工指令

先阅读本文件与 EVIDENCE.sql；重新获取线上只读基线，避免把本次静态快照当实时状态。执行用户批准的修复范围，取消所有客户和平台 AI 累计额度，保留计量与防重复机制。优先解决已确认的 GEO 旧快照入队问题及翻译字段保存失败，不另写全套系统。对尚未查明的通用保存异常先复现，不根据猜测大改 hooks。不得自动重试全部历史失败，不恢复发布计划，不改变客户现有内容/人工译文/发布状态。每个阶段给出真实证据和未覆盖边界。
