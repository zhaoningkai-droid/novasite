# 通用全字段AI翻译：本轮核查与具体接入方案

日期：2026-09-30。**全字段总方案，其他对象尚未实施；产品后台任务已在当前库启用并完成真实保存验证**。适用于所有客户及所有模板，不能为配电柜、紧固件或古建筑各造一个翻译后台。

**2026-10-01 当前状态：**除联系我们外，新闻、案例、博客、四类分类、FAQ、关于我们、首页与页脚、导航、站点名称和 SEO 已有通用后台任务接入。正文以下保留为历史规划，不能把其中“尚未实施”当成当前进度。最新收尾统一三种状态，并修正编辑入口固定写中文的问题；按负责人要求不验证。见[通用接入记录](../evidence/admin-redesign/general-background-translation-20260930/README.md)与[本轮收尾记录](../evidence/admin-redesign/general-translation-followup-20261001/README.md)。联系我们明确排除，不执行历史规划中的联系文字翻译。

## 1. 实际现状

产品列表批量翻译、产品译文编辑页及DeepSeek服务端调用已有实现；本轮没有用真实密钥做收费调用，也没有把现有接口实现当成完整可靠性验收。

`AITranslateField`目前只在`WorkspaceTranslations`产品译文组件中调用。通用 `WorkspaceTranslationAssistant` 只有中文、英文、俄语、印尼语选项，生成后让用户复制粘贴，不自动保存实体，不满足负责人要求的按启用语言站点自动保存及全字段覆盖。

当前通用AI接口只转换单段文本，8000字符/请求、32KB请求上限、35秒供应商超时；不能直接把长富文本整段塞进去。旧产品批量接口采用请求内顺序执行。本轮已新增持久产品任务、独立 worker 及逐产品锁，尚待批准安装当前库任务存储后启用。其他对象尚未接入这个任务系统。

本轮两套模板有六种演示语言，客户前台可以读取现有本地化数据。**这是展示能力，不是完成了自动翻译。**

## 2. 覆盖清单

| 对象 | 可翻译文本 | 当前保存形态 | 必须保护 |
| --- | --- | --- | --- |
| 产品 | title/summary/description/detailHTML/keywords、标签label、图片alt、参数group/label/value中的描述 | 多数字段localized；新参数方案按localeCode分记录 | 产品ID、category、slug、model、数值、单位、图片/PDF、featured/排序/发布状态 |
| 产品/新闻/案例分类 | name/description | localized字段 | ID、slug、parent、cover、sortOrder |
| 新闻 | title/summary/content/meta.title/meta.description | localized字段 | category、cover、publishedAt、排序、发布状态 |
| 案例 | title/summary/content/industry；country的显示名称需兼容方案 | 除country外已有localized | 产品关联、分类、封面、日期、发布状态；country未确认不直接覆盖共享值 |
| 博客 | 标题、正文及已有SEO文本 | 需对照Posts字段与editor保存器确认 | slug、作者、图片、关系、发布时间 |
| FAQ | question/answer/category | localized字段，共用同一FAQ ID | enabled、sortOrder，不创建五条重复问题 |
| 品牌/站点SEO | companyName/tagline/titleSuffix/defaultDescription | localized字段 | 默认保留品牌拼写；不翻译域名、Logo、电话、代码/验证码 |
| 首屏旧字段 | heroEyebrow/heroTitle/heroDescription | localized字段 | 链接、素材 |
| Banner列表 | title/description/按钮文案（实际字段存在才接入） | 当前banners是**共享JSON**，不是按语言存储 | 图片URL、排序、linkType/linkURL、条目ID |
| 首页简介/实力/视频/询盘 | companyIntroTitle/companyIntro、strengthItems.label、videoTitle/videoDescription、inquiryTitle/inquiryDescription | 既有文本localized，数字/单位与媒体共享 | value/unit、图片/视频、显示开关、表单约束 |
| 关于我们 | 标题、intro、modules.title/description、certificates文本 | 既有localized字段；逐条array身份保持 | 模块ID、排序、媒体 |
| 联系 | 地址展示文字、页面说明和标题 | contact.address已有localized；逐项核对页面文本 | 邮箱、电话、WhatsApp、社交URL、QR，不自动改联系渠道 |
| 导航/页脚 | items.label、children.label、quickLinks.label、footerIntro | SiteNavigation按localeCode分文档；保留历史Tenants导航兼容 | href、排序、层级、既有语言方案ID |
| 古建筑专属字段 | 本轮不接入新能力 | 冻结 | 不删除、不扩大依赖、不擅自改字段 |

图片、视频、PDF内部的文字不属于文本自动翻译。品牌是否翻译由客户明确指定；没有规则保留。参数不能机械地把数字单位改成另一套单位。

## 3. 第一段：统一读取、入口与保存，先证明业务正确

1. 建立字段白名单适配器，每个对象返回可翻译文字、稳定字段路径、关联条目ID、源语言、源版本/哈希、发布状态。服务端重读源记录，不能相信客户端上传任意字段或其他公司ID。
2. 编辑页统一显示当前编辑语言及翻译入口；源语言取公司默认语言，目标取公司已启用语言站点，排除源语言；没有保存的修改先保存源版本或要求保存。不能悄悄翻译旧版本。
3. 统一接口建议 `/api/workspace/:company/translations`，仅接受支持的entityType/entityID/sourceLocale/targetLocales/expectedSourceHash。当前用户有公司和编辑权限才接受，带 `user`、`overrideAccess:false`。
4. 非本地化共享字段不由翻译接口更新。对localized字段按 `locale:target` 更新；参数和导航按同公司/同实体/localeCode upsert，保留目标记录ID及源关系。
5. Lexical/HTML提取文本叶子，不让AI重建整棵文档。模型只回稳定片段ID到译文的映射；验证缺片段、额外片段、URL、表格结构、型号与数值。保护链接和代码，重组后再做HTML安全处理。
6. 翻译成功覆盖该目标文本；不能把空源值误判成需要生成的事实。成功写回前再次核对源哈希；源内容已改则标“源内容已更新”，不把过期结果标完成。
7. 保持源发布状态：已发布的目标按同状态上线；草稿仍为草稿。不由翻译自动启用语言，不关闭原语言；失效或未保存译文不显示成功。
8. 目标部分失败逐语言记录，只重试失败目标；已经完成的源哈希+目标集合禁重复消费。客户手动修改目标译文不自动触发AI；修改源后标待更新。

验收：同一产品/FAQ/新闻完成当前启用目标语言保存；保持源字段和图片；第二次无源修改被拒；改源可再译；其他公司对象被拒；逐语言失败可重试且不重译成功目标。

这一段需要修改通用编辑页与保存接口，超出“后台冻结”范围，先由负责人确认。不能只加按钮却没有目标语言保存链路。

## 4. 第二段：解决共享Banner和持久任务

### 4.1 Banner兼容提议

保留原banners源JSON及素材。建议新增通用按公司、语言保存的首页文案方案（或经过副本演练后对banners本地化），模板统一取当前语言文案、共享素材与排序。优先按既有Banner稳定ID关联；没有ID的历史记录先确定一次性身份映射，不能用易变数组索引永久关联译文。

两种结构方案最终只选一种。迁移前给出实际SQL/数据导入规则、旧版本读取方式、备份副本验证与回退；不直接在运行开发库上试schema push。升级保留中文源JSON，其他语言为空，不能把同一份中文复制五次当翻译完成。新增字段只是待批准方案，本轮没有执行。

### 4.2 持久任务提议

新增通用TranslationJobs集合/表（建议）记录：tenant、请求人、实体类型/ID、sourceLocale、sourceHash、schemaVersion、目标集合、状态、进度、每语言状态、尝试次数、下次重试时间、错误分类、输入/输出token、时间与幂等键。不存明文密钥，不把原文/译文写进公共日志。

状态：queued → running → succeeded / partial / failed / stale / cancelled。工作进程持有带过期时间的任务租约；重启后回收未完成租约。数据库唯一幂等键阻止双击或多窗口并发重复任务，不能依赖浏览器按钮禁用。

worker限制全局并发及每租户并发，文本按稳定段落拆分；超时/429/短暂服务失败指数退避，认证错误或余额错误不盲重试。保存译文与目标状态使用事务并传播req，所有嵌套操作带同公司边界。

前端只创建任务并轮询进度，关闭页面任务继续。任务完成可见每个语言的保存结果；不得把请求200当全部完成。收费系统不在范围内，但需有配置级token/并发/日消耗限额，防止失控调用。

历史产品marker保留兼容；新队列上线不删已有译文。建立导入/兼容判定，避免以前成功的源再次收费翻译。

## 5. 第三段：逐编辑页验证与运维

产品任务本轮先实现，后续分类、新闻/案例/博客/FAQ，最后首页/关于/联系/导航/SEO；每类通过源读写、五语言写回、权限、富文本保护、失败重试及源变更冲突后再进入下一类。页面共用任务状态，不跟模板key耦合。

建立两个隔离测试公司和只读/编辑/管理员账号。真实外部AI只用明确测试记录，先估算请求量并给上限；不把真实客户数据当测试素材。报告分别记录模拟供应商验证、真实DeepSeek验证、写入后客户前台验证，不能混为一项。

正式环境密钥放服务端配置，浏览器包、HTML、公开API响应和仓库不得包含。配置真实model名和服务额度时核对供应商现行文档；本方案未承诺当前默认model可用或余额充足。

运维说明包括任务积压、失败率、token使用、工作进程健康、租约回收、停止新任务、恢复后续译、数据备份和恢复。按源哈希重复成功禁译的规则贯穿三段。

## 6. 执行前具体确认边界

需负责人确认：允许修改**通用编辑入口和保存接口**，允许制定/演练Banner语言结构和TranslationJobs迁移；新能力服务全部客户和模板，古建筑专属面板继续冻结。不清空历史内容或译文，不直接在现有数据库执行风险迁移。

项目 [AGENTS.md](../../AGENTS.md) 要求“数据库风险操作须提前说明并取得确认”；[协作规则](../admin-redesign/COLLABORATION.md)要求“必须提前说明风险并等待负责人确认后才能动手”。确认通用后台范围后，实际迁移仍应给出可审阅迁移代码、备份和副本演练结果，负责人批准才应用到现有库。

这份方案不构成已经获得该批准，不覆盖服务器购买或生产部署。

## 7. 最新产品规则与本轮记录

负责人已确认“排队/翻译中只锁该产品，完成后可编辑”及“按公司已启用语言站点翻译”。此前固定五种目标并自动启用的提议被替代；本文中“五种语言”验证只表示样例覆盖，不是固定业务规则。产品任务采用独立 `platform_jobs` 表，无新模板专属字段；通用化到其他对象仍需单独实施。见[产品三步方案](../admin-redesign/PRODUCT-BACKGROUND-TRANSLATION-THREE-STEPS-20260930.md)与[隔离验证报告](../evidence/admin-redesign/product-background-translation-20260930/README.md)。
