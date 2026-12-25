# 社媒中心本地操作与联调

## 当前能力

- 在公司工作台进入「社媒运营」。账号管理、视频发布、发布计划、发布记录使用当前公司数据。
- 选择已审核云剪成片或上传视频，填写同一份文案并选择已连接平台。没有已连接账号时不能开启发布。
- 保存计划可暂不开启。定时使用北京时间。执行服务离线时不会自动发送。
- 记录待核实时先查平台，避免重复发布。已发布作品不会因移除素材而撤回。
- 管理员可添加国内账号、检查状态、重新授权和解绑。扫错账号会保留原绑定。身份待核实时先完成检查，视频号可能需要管理员确认实际身份。
- 抖音、视频号使用本地浏览器执行。快手、小红书使用辅助窗口，运营需核对内容和可见范围并在平台点击发布。
- Facebook 和 Instagram 使用 Meta 应用授权。真实发布、审核状态与回执需分别验收。

## 本地连接器

本机已安装固定版本的 social-auto-upload。可用 scripts/install-social-sau.py 在新的私有目录复现安装。需要 Git、uv、Python 3.12 和 Chromium。安装脚本不会覆盖已有目录。

配置 SOCIAL_SAU_ROOT 指向安装目录，SOCIAL_SAU_STATE_ROOT 指向权限仅限当前用户的独立私有目录。登录会在运行 NovaSite 的电脑上打开浏览器，需账号本人扫码或完成平台验证。不要把登录文件提交到 Git 或复制到服务器。

## Meta 授权

需要有权限管理相应公共主页和 Instagram 专业账号的 Meta 应用。将应用 ID、应用密钥、API 版本和回调地址配置在服务端。回调路径为 /api/social/meta/callback，须与应用后台登记的地址一致。

- SOCIAL_META_APP_ID
- SOCIAL_META_APP_SECRET
- SOCIAL_META_API_VERSION，例如经应用验证支持的版本号
- SOCIAL_META_REDIRECT_URI
- SOCIAL_META_VAULT_DIRECTORY，绝对私有目录
- SOCIAL_META_VAULT_KEY，随机生成并安全保管的 32 字节密钥的 Base64 编码

主页发布需要 pages_show_list、pages_read_engagement、pages_manage_posts。Instagram 登录路径需要主页关联专业账号，并申请 instagram_basic、instagram_content_publish 等权限。应用审核与测试角色限制由 Meta 决定。

Instagram 还需平台可访问的 HTTPS 地址。只有经过部署授权后才配置 SOCIAL_META_MEDIA_ORIGIN 和 SOCIAL_META_PUBLIC_MEDIA_ENABLED=true。传输地址仅对应正在执行的指定视频，短时有效。检查代理日志，避免记录带令牌的路径。

## 运营发布

1. 在当前公司进入「社媒运营 → 视频发布」，填写计划名称，选择账号，上传视频或从公司视频库选片，填写一份文案，话题直接写在文案中。
2. 选择立即或定时，以及立即开启或暂不开启。服务未就绪时可先保存计划。服务就绪后到「发布计划」按平台确认账号、素材、文案和时间。
3. 平台要求本人验证时，在本机弹出的对应平台窗口完成验证。快手、小红书需在辅助窗口核对话题、封面和可见范围，点击平台发布后若窗口仍开启，可在记录页结束辅助窗口。
4. 在「发布记录」查看每个平台的结果。待核实时先打开原账号的作品管理核对审核和可见范围。仅明确失败或人工确认未发布的目标可重新确认补发。
5. 定时辅助发布需到点后人工确认。错过时间的任务需人工补发。平台跳转或上传完成不能证明作品已公开。

## 执行服务与管理员配置

本地启动入口为 `npm run local:start`，状态与停止入口分别为 `npm run local:status` 和 `npm run local:stop`。本地启动脚本管理手动工作进程。普通运营在后台操作计划，无需运行命令或编辑授权文件。

真实发送默认关闭。管理员须先完成连接器和账号配置，取得负责人对具体发布范围的授权，再按平台启用发送开关。国内连接器需要 `SOCIAL_SAU_ALLOW_PUBLISH` 以及对应的 `SOCIAL_DOUYIN_PUBLISH_ENABLED`、`SOCIAL_CHANNELS_PUBLISH_ENABLED` 或 `SOCIAL_DOMESTIC_PUBLISH_ENABLED`。Meta 另需 `SOCIAL_META_ALLOW_PUBLISH`。仅启用开关不会自动领取未确认计划。

默认关闭。先由负责人确认具体账号、视频、文案、可见范围和发布时间。联调模式需要 SOCIAL_WORKER_ENABLED=true、NODE_ENV=production、私有 SOCIAL_WORKER_STATE_DIRECTORY，以及权限仅限当前用户的 SOCIAL_WORKER_APPROVAL_FILE。Meta 真实发送另需 SOCIAL_META_ALLOW_PUBLISH=true。

先确认具体账号、视频、文案、公开范围与时间。使用 scripts/inspect-social-target.mts 在本地只读查看目标详情和内容摘要。确认后由操作员将目标编号和对应摘要写入私有 JSON 文件，格式为数组，每项包含 targetId 和 digest。内容、账号、文件或时间变化后旧摘要失效。检查命令本身不会授权或发送。当前联调连接器仅支持公开发布，其他可见范围需要单独实现和验证。

经单独授权启用长期定时后，可配置 SOCIAL_WORKER_MODE=scheduled 和 SOCIAL_WORKER_SCHEDULED_ENABLED=true。只能运行一个获准的执行端。执行入口为 scripts/run-social-worker.mts，使用项目的环境加载方式运行。不要在未完成真实平台验收时开启长期定时。

停机时先关闭真实发送并停止执行器，核对所有运行中和待核实记录。服务器需要重新授权账号。回退步骤见主计划和部署文档。

### 单次授权和补发

联调模式使用第二版授权摘要。旧版摘要已失效。执行器只领取已开启、等待中且摘要相符的目标，没有符合条件的目标时结束本轮处理。创建人、公司权限和素材仍会在调用平台前复核。

每次进入平台提交前会先写入提交意图。此前的授权摘要随即失效。人工补发也会更新授权轮次。即使账号、文案和文件完全相同，补发仍须按新轮次核对内容并重新取得同意。结果不明时先核对平台作品与审核状态，禁止直接重投。长期定时模式独立配置，未在本次联调中启用。
