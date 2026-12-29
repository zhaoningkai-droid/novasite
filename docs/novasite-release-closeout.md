# NovaSite V2.0 发布收尾验收

## 版本与范围

商业化 01—05 阶段已冻结。发布源码基线为 9234c28，分支 commercial-v2-release。长期工作树为 /Users/yunduo/Documents/ChatGPT/网站类/platform-commercial-v2。原 platform-v1 保留。本文档仅记录发布收尾结果。

## 测试记录

- 最终 Web、translation-worker Docker 构建及 TypeScript 通过。构建有 PAYLOAD_SECRET 的 Docker 静态告警，该值为构建占位值，生产运行时必须配置独立密钥。
- 生产依赖审计严重 0、高危 0、中危 5。中危主要涉及 esbuild 及其传递依赖。
- 两笔隔离订单完成预览、翻译队列、开通、收款、发布和客户登录。专业版 60 产品、80 图片、5 语言；标准版 30 产品、2 语言。验收使用模型替身。
- 两家企业的询盘均写入正确租户，同请求重试仅产生一条。分别以两家客户登录查询另一家询盘，均返回 0 条。
- 399 元与 299 元续费通过商业接口实际写入，重复请求返回 replayed，收款记录未重复增加。
- 本地 TLS SMTP 捕获一封通知，收件人和访客信息正确，状态 accepted，再次运行未重复发送。测试仅将传输端口映射到本地捕获服务，未发送外部邮件。accepted 只代表 SMTP 接受。
- Playwright 检查 712 首页轮播自动切换、移动端滑动，607 产品图片点击后打开放大对话框。712 产品页未发现独立放大控件，未验证其提供放大能力。
- 浏览器以隔离管理员账号检查企业选择、AI 填站、产品管理、询盘、首页及访问数据页面。选择企业后对应页面返回 200。截图与订单证据保存在 /Users/yunduo/Documents/ChatGPT/网站类/novasite-release-evidence-9234c28。

## 全量测试失败分类

使用隔离数据库、模型替身及 Node 25 的 --no-experimental-webstorage 重跑。结果为 118 个文件通过、7 个失败、2 个跳过，792 个用例通过、20 个失败、5 个跳过。此前未关闭 Node 内置 Web Storage 时，还出现额外的 localStorage 相关失败。

| 范围 | 分类与证据 | 处理 |
| --- | --- | --- |
| GEO 翻译 | 真实校验回归，英文冠词被当作单位，影响翻译 | 已在 9234c28 修复，GEO 与产品翻译 33 个用例通过 |
| 客户询盘 | 升级后匿名写入被租户校验拒绝 | 已在 710b89d 修复，隔离实测通过 |
| admin-editor-refresh | 旧提示文本断言与现有保存状态标识不一致，3 项失败 | 已核对文本差异，实际编辑保存交互仍需针对失败用例确认 |
| admin-settings-refresh | 8 项模拟交互断言失败，涉及焦点、弹窗和控件 | 可能涉及模拟环境或旧断言，尚未逐项确认真实浏览器行为 |
| executive-template-route-isolation | 测试要求旧品牌文字，页面现为匠境古建 | 旧文案断言，路由隔离断言未执行到 |
| social-domestic-inspect-api、social-workspace | 计划查询参数及提示文案断言不符 | 社媒暂缓模块，保留失败待核实 |
| video-detail、video-tts | Next navigation 模拟缺少 useRouter、useSearchParams 等导出 | 视频暂缓模块的测试替身问题，未改测试 |

未删除测试、降低断言或新增跳过。全量测试仍未全绿，管理后台交互未逐项实证，不能视为全部通过。

## 生产与版本

SSH 单次 BatchMode 连接到 217.77.6.200，返回 Permission denied (publickey,password)。未执行生产写入、部署或重启，生产迁移、备份、镜像、磁盘、SMTP 与 TLS 配置未核实。需经营者通过云控制台核对登录用户和授权公钥，或提供已有可用 SSH 配置。

已更新远程 main 引用至 16cbd21，确认其为发布分支祖先。检查待推送提交的新对象路径、常见密钥签名与大文件，未发现匹配的敏感路径、私钥或超过 2 MiB 的新增对象。扫描不能替代人工审阅。可使用普通 git push -u origin commercial-v2-release 推送独立分支，当前未推送。

正式部署前仍需完成生产只读核查与必要迁移、备份和回退确认。管理后台未确认的测试失败需结合真实交互复核。
