<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 社媒运营中心开发限制

- 开始前读 [V1 计划](docs/SOCIAL_CENTER_V1.md) 和 [当前验收表](docs/social-center/phase4-acceptance-matrix.md)。只选一个影响用户操作的缺口，写清复现方式、预期结果和验证方法。同一问题可连续修复、验证，无需按文件逐个确认。
- 当前优先让操作者在 NovaSite 内完成选片、选账号、填写文案、确认、查看进度和核实结果。临时命令建单、手写授权文件或人工改数据跑通的结果，不能作为工作台可独立使用的证据。平台要求的扫码或验证需在页面说明操作位置。
- 先跑直接覆盖改动的用例。跨模块影响或阶段交付才跑全量回归和构建。相同代码、输入、环境已有明确结果时不再重复。连续两次得到同一失败且没有新证据，停止同法重试，定位原因或记录具体阻碍，继续其他已授权工作。
- 不顺手改无关站点、模板、翻译、部署和全局构建。涉及客户数据或密钥的风险先隔离并告知，后续专项单独核验。既有未提交文件和旧构建未经确认不批量删除或回退。保留原始证据，进度只更新当前验收表。
- 当前暂停真实发送。不得启用常驻发送、领取旧测试单、自动补投或复用先前授权。恢复实发须确认具体公司、账号、作品、文案、可见范围与时间。结果未知时只核实，人工确认与平台回执分列。未经授权不改客户数据、不迁移、不部署。

## 当前项目执行入口（2026-09-07）

- 执行运营后台改造前，先完整阅读 `docs/admin-redesign/IMPLEMENTATION.md` 和 `docs/admin-redesign/EXECUTION.md`，再查看 `docs/admin-redesign/PROGRESS.md`。
- 用户提供的项目协作与证据规则已归档为 `docs/admin-redesign/COLLABORATION.md`，必须遵守。
- 完成一步后提交真实证据，状态只能标为“待用户验收”；必须获得用户对该步的明确确认，才能进入下一步。用户授权执行第1步，不等于授权连续执行30步。
- 当前工作基于 platform-v1；不得另行扩展上级目录的旧JSON后台。保留现有客户内容、媒体及四语种数据。数据库风险操作须提前说明并取得确认。
- 每步开始前核查进度，不重复已完成工作，不把历史截图当作本次证据。正式生产迁移仍受 `docs/SELF_HOSTING.md` 的上线清单约束。
