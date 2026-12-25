# 社媒页面开发前基线
UTC 2026-12-16 12:53:53

Git 基线 00469a2 docs: record deployment and consolidate current project guidance
既有工作区状态条目数 249
本地健康检查 {"database":"ok","status":"ok","timestamp":"2026-12-16T12:53:54.029Z"}

现有导航文件已含用户未提交修改，后续仅增量编辑并保留原改动。未取得登录后页面截图。
 M src/platform/components/WorkspaceShell/WorkspaceFrame.tsx
 M src/platform/components/WorkspaceShell/WorkspaceSideNavigation.tsx
 M src/platform/components/WorkspaceShell/WorkspaceTopNavigation.tsx
 M src/platform/components/WorkspaceShell/WorkspaceTranslationAssistant.tsx
 M src/platform/components/WorkspaceShell/workspace-translation-assistant.scss

## 隔离页面复核

使用真实社媒页面组件和虚构接口数据，在独立浏览器中验证四页及公司切换。外层导航使用演示容器，截图不代表登录后的完整工作台。

- [账号管理](evidence/isolated-accounts.png)
- [视频发布](evidence/isolated-publish.png)
- [发布计划](evidence/isolated-plans.png)
- [发布记录](evidence/isolated-records.png)

浏览器检查了立即和定时发布分别搭配立即开启、暂不开启的四种组合，以及切换公司后清空表单和禁用未绑定平台。所有写请求均由演示容器拦截。

复核入口为 `tests/fixtures/social-demo`。先运行
`./node_modules/.bin/vite --host 127.0.0.1 --port 4178 --strictPort --config tests/fixtures/social-demo/vite.config.mjs`，
再使用已安装 Patchright 和 Chromium 的 Python 运行
`tests/fixtures/social-demo/capture.py`。脚本会更新上述截图。
