# NovaSite 商业化 V2 · 01–02 执行记录

## 基线

- 唯一开发目录 `/Users/yunduo/Documents/ChatGPT/网站类/platform-v1`，分支 `commercial-v2-development`。
- 从 `217.77.6.200:/srv/novasite-app` 读取源码，合入本地开发基线提交 `9671705`。同步范围为 src、scripts、deploy，根目录关键构建文件已校验一致。服务器源码没有 Git 提交标识，运行镜像与源码的逐文件对应关系尚未证明。
- 同步前备份位于 `/Users/yunduo/Documents/ChatGPT/网站类/.novasite-v2-backup-20261228`，含 Git bundle、源码压缩包、工作区补丁、状态及服务器源码副本。商业文档、测试与素材保留在原位置。未同步生产数据库、密钥及构建缓存。
- 未推送远端，未修改生产服务器、客户数据或数据库。

## 套餐规则

| 套餐 | 活动 | 常规 | 续费/年 | 首次产品代传 | 首次英文 GEO |
|---|---:|---:|---:|---:|---:|
| 单页 | 199 | 199 | 99 | 3 个展示位 | 0 |
| 基础 | 499 | 599 | 199 | 10 | 0 |
| 标准 | 899 | 999 | 299 | 30 | 0 |
| 专业 | 1499 | 1699 | 399 | 60 | 20 |
| 旗舰 | 2699 起 | 2999 起 | 599 起 | 100 | 50 |
| 品牌定制 | 4599 起 | 4999 起 | 799 起 | 60 | 按需选购 |

统一来源为 src/platform/commercial/offers.ts。新档案保存成交快照，历史记录不回填。活动按企业计数，单页不占名额。已有无快照的档案可由超管明确确认新报价。旗舰和定制允许高于起步价的约定金额与续费金额。交付数量属于人工履约权益。整站客户默认仅开放独立站，赠文不开放 GEO 后台。单页不创建客户账号。

## 验证

- TypeScript 检查通过。
- 独立 PostgreSQL 测试覆盖全部套餐、活动名额、起步报价、续费和重试。
- 本地独立应用与临时数据库完成专业版 1499 元开通、一次性设密、客户登录、进入网站后台、内部接口拒绝、399 元续费和交付信息检查。测试没有发送外部通知。
- 最终 Next.js standalone 构建成功。首次构建曾出现编译警告，最终构建未报告编译警告。核心文件 ESLint 无错误，有 2 条 any 类型警告。

## 部署与回退

生产部署与数据库变更需单独确认。先核对备份及迁移计划，再执行新增迁移 `20261228_010000_commercial_offers`。该迁移添加可空快照字段并扩展套餐约束，不修改既有订单。代码回退到基线时保留新增字段和数据。旧版本不识别单页套餐，若已创建单页档案，回退前需验证旧版管理页面兼容性。禁止删除历史订单或清理现有镜像。

实际运营仍需为旗舰和定制确认书面交付清单，单页页面内容由运营按单页范围搭建。域名、索引授权及人工交付需在各订单中确认。自动备份和恢复演练留待运维阶段。

## 下一阶段建议

优先优化独立站移动端产品详情、询盘入口、首屏加载和 SEO 基础。逐个复用现有模板，按真实客户交付检查。

## 本次修改文件

- `docs/novasite-commercial-v2-stage01-02.md`
- `scripts/browser-commercial-customer.mts`
- `scripts/browser-commercial-local.mts`
- `scripts/smoke-commercial-account-lifecycle.mts`
- `scripts/smoke-commercial-delivery.mts`
- `scripts/smoke-commercial-local.mts`
- `scripts/smoke-commercial-release-audit.mts`
- `scripts/smoke-commercial-v2.mts`
- `src/app/(sites)/showcase/ShowcaseGallery.tsx`
- `src/app/(workspace)/api/platform/ai-builder/action/route.ts`
- `src/app/(workspace)/api/platform/commercial/delivery/route.ts`
- `src/app/(workspace)/api/platform/commercial/route.ts`
- `src/app/(workspace)/workspace/account/page.tsx`
- `src/migrations/20261228_010000_commercial_offers.ts`
- `src/migrations/index.ts`
- `src/platform/ai-builder/builder.ts`
- `src/platform/commercial/catalog-public.ts`
- `src/platform/commercial/invites.ts`
- `src/platform/commercial/lifecycle.ts`
- `src/platform/commercial/offer-store.ts`
- `src/platform/commercial/offers.ts`
- `src/platform/commercial/provision.ts`
- `src/platform/commercial/rules.ts`
- `src/platform/components/Commercial/CommercialConsole.tsx`
- `tests/int/commercial-offers.int.spec.ts`
