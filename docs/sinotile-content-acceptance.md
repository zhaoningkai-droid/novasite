# SinoTile Sourcing 内容验收单

**状态：待用户验收** · [本地首页](http://localhost:3100/s/sinotile-sourcing/en) · [工程指南中心](http://localhost:3100/s/sinotile-sourcing/en/guides)

- [ ] 抽查[琉璃瓦详情](http://localhost:3100/s/sinotile-sourcing/en/products/glazed-roof-tiles)和[青砖规格](http://localhost:3100/s/sinotile-sourcing/en/specs/216x105x43mm-traditional-grey-brick)，确认工程参数、双单位和质检说明符合采购场景。
- [ ] 抽查下表任一指南，确认工程算例、检查清单、内链和询盘入口可用。
- [ ] 核对[技术调研资料](technical-research.md)。ASTM C1167 Grade 1 表 2 的冷水吸水率为 24 小时平均 ≤6%、单件 ≤8%。5 小时沸水结果用于计算饱和系数，50 次冻融按规定条件适用。EN 539-2 对应欧洲冻融分类的 Class 1、2、3 最低门槛分别为 150、90、30 次。本站将其作为项目送检参考。

## 工程采购版

[模板演示](http://localhost:3100/template-demo/spec-supply-v1/en) 仅预览首页，表单禁用，目录链接进入 SinoTile 站点。

2026-12-13 已注册本地模板「工程采购 · 规格目录」(spec-supply-v1)。创建公司或站点管理的模板库中可选。未替任何公司切换。通用版读取本公司数据，产品对比限当前分页三项。SinoTile 英文站保留专属资料，选用该模板后首屏可读取排序第一的 Banner。完整工程矩阵和指南仍由代码维护。

40 项测试通过。隔离 PostgreSQL 测试库验证模板 1 → 14 → 1、重复提交、旧版本冲突及第二家公司隔离，未更改真实公司的模板。

[工程资料编辑器](sinotile-review/engineering.png) · 选择 SinoTile 后进入内容管理 → 工程资料。管理员可发布英文文本并恢复原稿。隔离库测试 48 页摘要写入和恢复，浏览器实测指南正文与 SEO 摘要同步。首次保存会创建 sinotile.page_edits，备份应包含该 schema。恢复原稿会移除该页全部人工覆盖，不等于回退上一版。

## 上线前检查 · 2026-12-12

- 生产构建通过。57 个英文页面与 57 个站内目标均返回 200。预览禁止索引，规范地址和分享地址使用资料中的 www.sinotilesourcing.com。域名绑定后以系统配置为准。
- 40 个详情页共用 21 个主图文件，来自 19 张不同原照。全站 22 个 WebP 文件、3 张工程示意图。参考图不作为交付样品凭证，算例为说明性假设。
- 40 个详情页正文 744–1,081 词，平均 895.3 词。8 篇指南见下表。计数排除了询盘弹窗、关联卡片与表单。
- 390px 和 1440px 各检查首页、产品列表、产品、规格、指南、联系页。报价原地弹出，关闭后不跳页。样品盒和装柜表为索取申请。
- 23 项测试覆盖租户隔离、域名路由、站点地图、询盘、防垃圾、材料适用性和单位换算。浏览器提交采用模拟响应，未写入真实线索。
- 在 320、390、768、1024、1152、1280、1440 像素宽度下检查导航、分类筛选、搜索重置、三项对比、报价弹窗、联系页两项必填和模拟提交。筛选结果分别为全部 12、屋面瓦 5、砖与饰面 2、雕刻与墙体 3、金属与树脂 2。
- 联系页已取消姓名必填。报价弹窗模拟失败后保留输入，可再次提交。非陶瓦页面已调整质检和包装说明，墙帽增加成品墙宽与滴水边的计算示例。
- 正式发布前仍需核验域名、公开 sitemap、真实询盘入库及邮件投递。本地邮件未接入发送服务。
- [电脑首页](sinotile-review/home-1440.png) · [手机首页](sinotile-review/home-390.png) · [手机弹窗](sinotile-review/quote-390.png)

| 指南 | 正文词数 | 站内链接 |
|---|---:|---:|
| [屋面瓦数量与 BOM 计算](http://localhost:3100/s/sinotile-sourcing/en/guides/chinese-roof-tile-calculator-and-bom-guide) | 1,239 | 6 |
| [寒冷气候标准](http://localhost:3100/s/sinotile-sourcing/en/guides/astm-c1167-en-1304-vs-chinese-clay-roof-tiles) | 1,297 | 6 |
| [屋面材料对比](http://localhost:3100/s/sinotile-sourcing/en/guides/clay-vs-glazed-vs-aluminum-vs-asa-resin-tiles) | 1,223 | 6 |
| [筒瓦与板瓦安装](http://localhost:3100/s/sinotile-sourcing/en/guides/how-to-install-chinese-barrel-and-pan-roof-tiles) | 1,186 | 6 |
| [青砖辨别与防泛碱](http://localhost:3100/s/sinotile-sourcing/en/guides/how-to-spot-real-reduction-fired-grey-bricks) | 1,209 | 6 |
| [影壁尺寸、基础与安装](http://localhost:3100/s/sinotile-sourcing/en/guides/chinese-screen-wall-yingbi-sizing-and-installation) | 1,157 | 6 |
| [屋脊装饰与脊兽](http://localhost:3100/s/sinotile-sourcing/en/guides/chinese-roof-ridge-ornaments-and-beasts-guide) | 1,176 | 6 |
| [装柜、木箱与出口验货](http://localhost:3100/s/sinotile-sourcing/en/guides/importing-chinese-roof-tiles-container-and-crating) | 1,328 | 6 |

复查命令 `node scripts/audit-sinotile-content.mjs`（本地站点运行于 3100 端口）。

交互回归检查命令 `node scripts/audit-sinotile-interactions.mjs`，仅对本地预览运行。
