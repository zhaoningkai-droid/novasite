# NovaSite Commercial V1.5

面向外贸企业、工业制造与建站服务商的多租户独立站管理与商业交付平台。基于一套统一平台同时管理**对外模板展示中心**、**平台超级管理员交付控制台**、**多租户客户隔离工作台**以及**独立域名客户官网**，实现从模板获客、资料导入、多语言建站、GEO 内容运营到源码导出交付的完整闭环。

---

## 核心功能全景

### 1. 多租户架构与三端角色权限
- **平台超级管理员控制台（`/workspace/companies`、`/showcase-admin`）**：
  - 统一创建、搜索、筛选与管理全部客户公司（支持客户名称、联系人、状态筛选与 5 步交付进度跟踪）。
  - 管理商业套餐、收据与增购/冲正台账、服务起止日期与到期提醒、独立域名绑定状态及 AI 翻译 / GEO 用量遥测。
- **客户隔离工作台（`/workspace/[company]/...`）**：
  - 数据按租户（`tenant`）严格隔离，客户仅可查看和编辑自己公司的内容。
  - 涵盖产品、分类（按租户已启用语言自动过滤）、新闻、案例、博客、关于我们、FAQ、联系方式、首页模块与导航栏编辑。
  - 内置到期续费提醒横幅；服务到期或停服后自动展示停服公告页。
- **独立客户服务门户（`/workspace/account`）**：
  - 客户可自助查看当前套餐、服务期限、交付进度、域名状态、修改登录密码，并在授权范围内使用一键导出功能。

### 2. 11 种国际语言与 RTL 支持
- 原生支持 11 种语言：`zh`（简体中文）、`en`（English）、`es`（Español）、`fr`（Français）、`de`（Deutsch）、`pt`（Português）、`ru`（Русский）、`ar`（العربية，完整 RTL 从右到左排版支持）、`ja`（日本語）、`ko`（한국어）、`id`（Bahasa Indonesia）。
- 支持按客户套餐精准裁剪租户 `enabledLocales`。
- **异步 AI 翻译队列（`translation-worker`）**：后台独立进程执行产品与页面字段批量翻译、重试调度、预览核对及按租户统计 AI Token/用量。

### 3. 商业化展示中心与成交体系
- **公开模板展示中心（`/showcase`）**：
  - 支持关键词搜索、行业分类筛选、4 档商业套餐展示、常见 FAQ、微信号/二维码与店铺链接动态展示，以及一键复制模板编号（如 `#001`）。
  - 所有配置均可在 `/showcase-admin` 后台实时修改（品牌名、联系方式、二维码图片、店铺链接、套餐价格显示开关与各档配置）。
- **14 套免登录独立模板演示（`/template-demo/[key]/[lang]`）**：
  - 演示页使用独立示例数据，客户站使用真实企业数据，两者共用同一套前端模板组件，所见即所得。
  - 切换模板完整保留客户已录入的产品、新闻、案例等业务内容，并支持模板变更历史记录。

### 4. 客户快速交付与静态源码导出
- **Excel 建站资料一键导入（`/api/platform/commercial/import-workbook`）**：支持直接导入标准客户建站资料收集表（公司信息、产品、分类、新闻、案例、FAQ 等），大幅缩短交付周期。
- **5 级商业套餐与台账体系**：支持 `basic`、`standard`、`export`、`growth`、`custom`（及兼容 `pro`），搭配 `platform_commercial.receipts` 收据流水（`build` / `renewal` / `addon` / `reversal`）。
- **零依赖静态源码 ZIP 导出（`/api/platform/commercial/export-source`）**：为买断或需要独立托管的客户一键生成可离线运行的独立静态站点压缩包。
- **独立域名绑定与自动 HTTPS**：通过 `/api/platform/tls-authorization` 配合 Caddy `on_demand_tls` 自动为已核验的客户独立域名签发与续期 Let's Encrypt 证书。

### 5. GEO 内容运营、SEO 与安全合规
- **GEO（生成式引擎优化）工作台**：包含企业知识库、GEO 素材收集、AI 长文创作任务、发布计划与检测证据存储。
- **SEO 基础设施**：支持自定义页面 Title/Description、多语言路由、动态 Sitemap 生成与 Google Search Console 授权接入。
- **询盘与安全**：
  - 客户官网表单提交自动入库，支持后台检索与 CSV 导出，并可选配 SMTP 邮件实时通知。
  - 富文本内容经过严格 XSS 净化（`sanitizeRichHTML`）；媒体文件启用私有存储与访问控制（`MEDIA_ACCESS_CONTROL_ENABLED`）；前端内置 11 语言 GDPR `CookieConsent` 横幅。

---

## 14 套内置商业模板一览

| 编号 | 模板标识 (`key`) | 模板名称 | 适用行业 | 独立演示路径 |
| --- | --- | --- | --- | --- |
| `#001` | `power-engineering-v1` | 深蓝工业 · 经典 | 工业制造 | `/template-demo/power-engineering-v1/zh` |
| `#002` | `precision-light-v1` | 明亮科技 · 精密 | 工业制造 | `/template-demo/precision-light-v1/zh` |
| `#003` | `executive-industrial-pro-v1` | 商务工业 · 专业 | 建筑材料 | `/template-demo/executive-industrial-pro-v1/zh` |
| `#004` | `atelier-industry-v1` | 极简画册 · 工业 | 工业制造 | `/template-demo/atelier-industry-v1/zh` |
| `#005` | `allynav-v1` | 智慧科技 · 蓝白 | 科技设备 | `/template-demo/allynav-v1/zh` |
| `#006` | `interior-575-v1` | 室内家居 · 画册 | 家居装饰 | `/template-demo/interior-575-v1/zh` |
| `#007` | `power-705-v1` | 配电柜与电气设备 | 电气设备 | `/template-demo/power-705-v1/zh` |
| `#008` | `autoparts-571-v1` | 工业紧固件 | 五金制造 | `/template-demo/autoparts-571-v1/zh` |
| `#009` | `machinery-710-v1` | 通用机械 · 设备 | 机械设备 | `/template-demo/machinery-710-v1/zh` |
| `#010` | `solar-test-655-v1` | 光伏能源 · 科技 | 新能源 | `/template-demo/solar-test-655-v1/zh` |
| `#011` | `plush-607-v1` | 温润画册 · 轻制造 | 玩具礼品 | `/template-demo/plush-607-v1/zh` |
| `#012` | `plush-712-v1` | 沉浸全屏 · 创意 | 玩具礼品 | `/template-demo/plush-712-v1/zh` |
| `#013` | `trinasolar-energy-v1` | 智慧能源 · 全景 | 新能源 | `/template-demo/trinasolar-energy-v1/en` |
| `#014` | `spec-supply-v1` | 工程采购 · 规格目录 | 工程采购 | `/template-demo/spec-supply-v1/en` |

> 注：`power-705-v1` 与 `autoparts-571-v1` 的独立演示页面额外支持 `zh / en / es / ar / id / de` 6 语种切换预览。

---

## 技术栈与系统架构

- **前端与全栈框架**：Next.js 16（App Router、React 19、Standalone 输出模式）
- **无头 CMS 与后台内核**：Payload CMS 3
- **数据库**：PostgreSQL 17（强制启用 TLS `verify-full` 连接校验，业务表与商业化表分离于 `public` 与 `platform_commercial` schema）
- **反向代理与自动 HTTPS**：Caddy 2（基于 `on_demand_tls` 动态校验平台域名与客户独立域名）
- **容器化编排**：Docker 多阶段构建（`runner` 负责 Web 服务、`migrator` 负责数据库版本化迁移与运维、`translation-worker` 负责异步 AI 翻译队列）

---

## 项目目录结构

```text
src/
  app/                Next.js 页面路由、多租户站点 (sites)、工作台 (workspace) 与 API
  collections/        Payload CMS 数据集合定义（Tenants、Users、Products、Templates 等）
  migrations/         PostgreSQL 版本化数据库迁移脚本（含商业版 V1.5 迁移）
  platform/
    commercial/       商业化核心（展示中心、套餐校验、台账、域名核验、Excel 导入、源码导出）
    geo/              GEO 知识库、AI 文章创作与发布调度
    reference-templates/  14 套模板渲染组件与多语言适配
    allynav-template/     智领科技模板实现
    trinasolar-demo/      智慧能源模板实现
    legacy-templates/     经典工业系列模板实现
    components/       工作台与商业后台交互组件
deploy/               单机生产部署脚本、Docker Compose、Caddyfile 与环境变量示例
scripts/              数据库初始化、翻译/GEO Worker、巡检与验证脚本
tests/                Vitest 单元/集成测试与端到端测试
docs/                 系统架构、本地运行、部署与发布记录文档
```

---

## 本地开发与验证

### 环境要求
- Node.js 22+
- npm
- Docker & Docker Compose

### 快速启动
```bash
cp .env.example .env
# 在 .env 中填入本地 PostgreSQL 连接串与随机 PAYLOAD_SECRET
npm ci
npm run local:start
```

常用本地入口：
- 工作台：<http://localhost:3100/workspace/companies>
- 登录页：<http://localhost:3100/login>
- 健康检查：<http://localhost:3100/health>

### 常用研发与校验命令
```bash
npm run dev          # 启动本地开发服务
npm run build        # 构建 Next.js Standalone 生产产物
npm run lint         # 代码规范检查
npm run test:int     # 运行集成测试（请使用隔离测试数据库）
```

---

## 单机生产部署指南（Ubuntu 24.04 + Docker）

生产环境推荐使用项目内置的 `deploy/docker-compose.single-ecs.yml` 方案（包含 `postgres`、`app`、`translation-worker`、`caddy` 四个容器及按需运行的 `migrator` 工具容器）。

### 1. 服务器运行环境准备
以 `root` 身份在全新 Ubuntu 24.04 amd64 服务器执行：
```bash
bash deploy/prepare-single-ecs.sh
```
该脚本会安装 Docker Engine 与 Compose 插件，并创建规范权限的数据与配置目录（`/srv/novasite-config`、`/srv/novasite-media`、`/srv/novasite-backups` 等）。同时请确保：
- 防火墙放行 `22`、`80`、`443` 端口；
- 准备好 PostgreSQL 私有 CA 与服务端证书（置于 `/srv/novasite-config/tls`）；
- 参考 `deploy/.env.single-ecs.example` 创建 `/srv/novasite-config/runtime.env`（权限 `0600`）与 `/srv/novasite-config/postgres.env`（权限 `0600`），并开启 `NOVASITE_COMMERCIAL_V1="true"`。

### 2. 构建生产镜像
在源码根目录构建三个目标镜像（注意传入正式后台域名）：
```bash
docker build --target runner --build-arg NEXT_PUBLIC_SERVER_URL=https://admin.example.com -t novasite-web:v1.5 .
docker build --target migrator --build-arg NEXT_PUBLIC_SERVER_URL=https://admin.example.com -t novasite-migrator:v1.5 .
docker build --target translation-worker --build-arg NEXT_PUBLIC_SERVER_URL=https://admin.example.com -t novasite-worker:v1.5 .
```

### 3. 配置预检、数据库迁移与启动
```bash
# 1. 静态配置与证书权限预检
bash deploy/single-ecs.sh preflight

# 2. 启动 PostgreSQL 并执行全量版本化迁移
docker compose --env-file /srv/novasite-config/runtime.env -f deploy/docker-compose.single-ecs.yml up -d postgres
bash deploy/single-ecs.sh migrate --approved-backup-and-rehearsal

# 3. 启动全栈服务（postgres + app + translation-worker + caddy）
bash deploy/single-ecs.sh up

# 4. 查看容器状态与日志
bash deploy/single-ecs.sh status
bash deploy/single-ecs.sh logs app
```

### 4. DNS 与域名配置建议
- 将平台后台域名（如 `admin.example.com`）与展示中心域名（如 `demo.example.com`）的 `A` 记录指向服务器公网 IP，且在首次签发证书时关闭 CDN 代理（例如 Cloudflare 设为 `DNS only`），以便 Caddy 自动完成 ACME HTTPS 证书签发。
- 若需为客户分配 `*.example.com` 临时预览域名，同样建议保持 `DNS only`。

---

## 安全规范与开源许可

- **密钥与数据隔离**：`.env`、生产密钥、数据库密码、TLS 私钥、客户上传媒体与数据库备份均严禁提交至 Git 仓库；部署前必须通过 `scripts/platform-preflight.mjs` 检查。
- **延伸文档**：
  - [文档导航](docs/README.md)
  - [系统架构](docs/ARCHITECTURE.md)
  - [部署与回退](docs/DEPLOYMENT_AND_ROLLBACK.md)
  - [维护说明](docs/MAINTENANCE.md)
  - [模板目录](docs/TEMPLATE_CATALOG.md)
- **开源许可**：项目源代码采用 [MIT License](LICENSE)。第三方组件、字体与演示参考素材保留各自版权，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。演示素材仅用于效果展示，不代表实际企业背书或认证。
