# 文案与编导统一 Gemini 4 Hydrogen（待用户验收）

## 改动

用户要求云剪不再使用 DeepSeek。本轮替换 copywriter.py 实际请求为 Gemini generateContent、模型 gemini-4-hydrogen、HIGH 思考；新建任务生成三套候选文案与详情页重新生成文案共用该入口。保持制作前编辑并确认文案、先审核分镜再生成图片与视频的流程。

旧 DeepSeek 分镜 Adapter 和 planner.py 独立 CLI 调用已移除。独立 CLI 现在也使用 Gemini，必须指定 tenant-id，目录与密钥按公司隔离。免费 FLUX 生图的提示词翻译也改为本公司 Gemini；英文提示词原样复用，避免额外调用。

文案、编导、提示词翻译只读取本公司 Gemini key，与本公司生图共用。没有其他公司/全局 key 或 DeepSeek 兜底，没有填写、更改或删除用户的密钥。其他模块的模型与凭据未调整。前端新建/详情/模型配置名称和超时提示已同步，文案子进程超时由95秒调整为190秒，匹配Python180秒请求上限。

## 真实验证

通过与API相同的 copywriter.py --stdin-json 子进程入口，以德信古建现有选题和公司ID实际调用。返回 model=gemini-4-hydrogen、3套可编辑文案，用时29.18秒。见 live-copy-result.json。输入2608 token、可见输出828、推理5236，按上轮官方标准价与估算汇率约¥0.3704，非供应商账单。未新建视频任务、未生图/配音/渲染、未覆盖既有成片。

前一轮已实际验证同一模型的视觉分镜；证据在 ../gemini-director-20261210/。本轮没有重复调用该收费编导。

## 回归检查

- engine-tests.log：12项通过。新增5项来自本轮要求，验证三套可编辑文案使用正确模型、排除思考内容与不支持的采样参数、缺少本公司key时禁止全局/其他公司key、截断或方案不足不得报成功、HTTP报错不泄露key且不自动重复、提示词翻译使用本公司Gemini且英文不额外调用。另7项复查分镜最低AI数、纯实拍例外、原文保留、选片与数字校验、隔离与超时防重扣费。
- web-tests.log：10项通过，复查制作前编辑文案与确认、plan_only分镜审核、配音隔离及默认、第三步背景音乐。
- typecheck.log：通过；lint.log：0 errors、4个既有未使用变量警告。
- 云剪Python脚本与Web视频模块扫描未发现 DeepSeek 残留调用或文案。
- Chrome真实页面已看到「文案与分镜编导 · Gemini 4 Hydrogen」及初步文案/分镜均由该模型完成的说明，截图在本聊天工具记录。API Key面板仍默认收起；未提交设置表单。
- 空闲时已重启Worker，新进程在线idle，见 worker-status-after.json。

仅在本地生效，未部署生产、未运行数据库迁移。新生成/重新生成文案使用新模型；历史文案与视频保留。
