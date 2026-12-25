# 加密备份取回与解包操作手册

日期：2026-10-01。状态：取回、解密、解包和交接代码已编写，待用户验收。按负责人要求没有运行测试、下载、解密或恢复；没有安装软件、生成私钥、配置云资源、修改数据库、重启服务或修改后台页面。本文的命令是将来的维护操作，不是本轮成功记录。

## 1. 这次补上的是什么

原流程可以把数据库和图片副本打包加密、送到异地；缺少一个把它们取回来的入口。现在补齐：凭单据找回原版本 → 核对并拼接密文 → 在可信维护电脑解密 → 检查内容并写到新私有目录 → 分别交给现有数据库、媒体恢复工具。

**取回文件成功不等于恢复网站成功。** 本工具从不连接数据库，不覆盖原媒体、不切换网站、不启动翻译和邮件。后台与三套模板保持原样，PDF 专项继续延期。

| 阶段 | 命令 | 成功记录含义 |
| --- | --- | --- |
| 看配置计划 | backup-recovery-plan | 只读本机收据/配置名称，无网络、无私钥读取 |
| 取回密文 | backup-download | 指定版本、各片和整体大小/哈希已核对，没有明文 |
| 解密并解包 | backup-unpack | age 成功退出、包路径检查及数据库/媒体文件哈希核对，保存到新目录 |
| 恢复副本 | 原数据库和媒体手册命令 | 必须另选独立空目标、取得恢复确认、再执行 |
| 网站验收和切换 | 另行安排 | 取回/解包命令不提供原站覆盖或生产切换 |

数据库与媒体来自不停服务的分别采集，仍标记 `databaseConsistency: not-verified`。解包不会把它升级成同一业务时间点的正式恢复点，不能称为完整恢复演练。

## 2. 上线前必须保存的三样东西

1. **密文文件**：正式独立备份桶里的分片及 index.json。网站媒体桶与备份桶分别管理。
2. **可信上传收据 upload-receipt.json**：成功作业中记录了作业编号、桶地址、索引哈希及精确版本。应另外原样留存在自己的私有维护资料中，不能只放在可能损坏的网站服务器上。不在聊天或公开仓库保存。取回工具拒绝凭“最新版本”猜测备份。
3. **age 私钥**：只放可信维护电脑的离线私有位置，不放网站服务器、项目目录、Git 或业务备份包。公钥留在备份服务器，私钥能解开对应备份。当前入口仅支持原生 `AGE-SECRET-KEY-1...` 私钥，不支持 SSH、插件或交互口令私钥。[age 官方用法](https://github.com/FiloSottile/age#usage)

私钥与云账户恢复资料也要能找回，单一电脑损坏不应同时丢失所有恢复材料。只有密文、没有正确私钥不能解密；只有私钥、没有密文也不能恢复。若可信收据丢失，先找回维护资料，本入口不会降级为不核验来源地读取任意索引。

收据必须来自自己保存的成功上传记录。age 加密与文件哈希不代替可信来源判断；公钥并不是只有自己才能使用。不能拿别人提供的收据、密文及工具直接恢复生产数据。

## 3. 维护电脑准备

使用可信 Linux/macOS 维护电脑。安装与当前发行版匹配的 Node 和依赖，使用可信来源的 age、Python 3.12 或以上；本轮未安装或检查这些工具。需要 PostgreSQL 恢复时，再按原手册准备与归档主版本一致的客户端。

不要在维护电脑启动后台、开发服务或工作进程。工具自身不导入 Payload，也不触发数据库 schema push。Python 以 `-I` 隔离模式调用，归档中的代码不会执行。

复制 `deploy/.env.backup-recovery.example` 成真实的 `deploy/.env.backup-recovery`，填写真实私有目录、备份桶地址及专门的**只读版本凭证**。这个配置默认关闭，已加入 Git 忽略；原 Docker 环境文件排除规则也覆盖它。

| 项目 | 怎么填写 |
| --- | --- |
| BACKUP_RECOVERY_ENABLED | 计划查看时可为 false；正式执行取回/解密时设 true |
| BACKUP_RECOVERY_DIRECTORY | 新文件存放根目录，普通私有目录，权限 700，不能在网站 public 下 |
| BACKUP_RECOVERY_AGE_IDENTITY_FILE | 项目之外的离线私钥绝对路径，普通私有文件，权限 600 |
| BACKUP_RESTORE_S3_* | 与可信收据一致的桶、HTTPS origin、地域及指定版本只读凭证 |
| MAX_CIPHERTEXT/PLAINTEXT_BYTES | 密文、明文容量上限；默认各 512GiB，不代表已经预留空间 |
| MAX_ENTRIES | 文件/目录总数上限，默认 300000；媒体原有数量限制继续在恢复阶段检查 |
| MAX_FILE_BYTES | 单文件上限，默认 64GiB；不得为了绕过异常随意扩大 |
| TIMEOUT_MINUTES | 任务总超时，默认 240 分钟 |
| MIN_FREE_BYTES | 磁盘保留水位，默认 20GiB，期间每 10 秒读取水位 |

凭证应只允许备份路径指定对象版本的读取，例如提供商对应的 GetObjectVersion；不需要上传、删除、改桶策略或网站媒体权限。工具没有写/删除云对象的代码，不会回退到网站或备份上传凭证；真实 IAM 权限还需要部署时配置。提供商必须支持真实版本，具体兼容未实测。[S3 指定版本读取](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetObject.html)

这些工具的专用配置缺失，不代表现有后台数据库不可用，不要因此改后台 DATABASE_URL。真实配置权限设为 600；不要把密码、密钥发到聊天中。

## 4. 第一步：看计划并取回

下列示例路径必须换成自己的绝对路径。先只读计划：

```bash
PLATFORM_ENV_FILE=/你的项目路径/deploy/.env.backup-recovery bash /你的项目路径/deploy/platform.sh backup-recovery-plan --receipt /你的私有维护目录/upload-receipt.json
```

计划只读取有大小限制的本机收据，列出启用状态、缺少的配置名称、密文总量和分片数量；不连接云桶、不运行 age/Python、不读取私钥。没有收据也可不带 `--receipt` 查看配置计划。填写了配置不等于权限/兼容已通过。

确认要取回，专用配置启用后执行：

```bash
PLATFORM_ENV_FILE=/你的项目路径/deploy/.env.backup-recovery bash /你的项目路径/deploy/platform.sh backup-download --receipt /你的私有维护目录/upload-receipt.json --apply
```

工具新建 `download-时间-随机后缀` 目录，不复用已有任务。读取收据中的索引精确版本，先核对索引哈希，再按连续分片编号取回各自精确版本；每片最大 128MiB。实际大小、片哈希、整体哈希和 age 格式头全部满足后，才形成 `bundle.tar.age` 及 `download-receipt.json`。

目录里的 `pinned-upload-receipt.json` 是经读取整理后保留的原上传收据信息，后续可使用它。不要把 `download-progress.json` 或 `.partial` 文件当作完成备份；发生失败保留本次目录供处理，不自动删除原文件或旧归档。

## 5. 第二步：在维护电脑解密与安全解包

从取回结果得到本次密文、收据的绝对路径。只在可信维护电脑执行：

```bash
PLATFORM_ENV_FILE=/你的项目路径/deploy/.env.backup-recovery bash /你的项目路径/deploy/platform.sh backup-unpack --receipt /你的私有取回目录/download-本次目录/pinned-upload-receipt.json --archive /你的私有取回目录/download-本次目录/bundle.tar.age --apply --trusted-maintenance-host
```

`--trusted-maintenance-host` 是操作人的声明；工具无法自动证明电脑可信。入口拒绝项目目录内的私钥，读取私钥后只通过子进程标准输入交给 age，不把私钥写入参数、日志或结果。解密进程不继承 AI、邮件、云存储或写库凭证。[age 从标准输入读取私钥](https://github.com/FiloSottile/age#recipient-files)

执行时会：

1. 新建另一个私有 `unpack-...` 作业目录，把输入密文复制为本次独立文件并重新核对整体哈希。
2. 让 age 输出到 `payload.tar.partial`；成功退出、容量满足且磁盘同步后才变为 `payload.tar`。中途输出了一些明文而 age 最终报错，仍算失败。
3. 全部检查 tar 路径、类型、重复项、大小及组件清单后，才创建解包目录。仅接受普通文件和目录，拒绝绝对/上级路径、链接、稀疏/设备/管道文件；限制扩展头读取、文件数量、单文件及总量；不采用包内属主或可执行权限。它没有调用一般用途的 extractall。[Python tarfile 官方说明及安全限制](https://docs.python.org/3/library/tarfile.html#extraction-filters)
4. 核对 bundle 与此次作业编号；数据库清单与 dump 大小、SHA-256、PGDMP 文件头；媒体清单及每个归档对象的大小和 SHA-256。成功后将 `unpacked.partial` 改名为 `unpacked`。
5. 保存 `recovery-ready.json`，其中给出真正的 database/media 组件目录。状态是 `ready-for-isolated-restore-planning`，仍明确记录数据库未恢复、原媒体未写入、网站未重启、未做恢复演练。

新目录/文件分别为 700/600。明文归档和解包副本会留在维护电脑私有目录，需自己受控保管；不放 public、邮件附件、公开网盘或 Git。工具不自动删除失败材料或私钥。中断、断电留下的目录，只有完成记录成立才可继续后续流程。

## 6. 第三步：交给原恢复工具

查看 `recovery-ready.json` 的 `components.database` 与 `components.media`；不要猜测随机生成的子目录名。随后先按原手册分别**看计划**，此时仍不会写入副本：

```bash
PLATFORM_ENV_FILE=/你的私有数据库恢复配置 bash /你的项目路径/deploy/platform.sh restore-plan --backup /取回结果里的database组件绝对路径 --target-database novasite_restore_rehearsal
PLATFORM_ENV_FILE=/你的私有媒体恢复配置 bash /你的项目路径/deploy/platform.sh media-restore-plan --backup /取回结果里的media组件绝对路径 --target /你的私有目录/novasite-media-restore-rehearsal
```

数据库恢复需已有独立空库、正确主版本、隔离公网、停用副本翻译/邮件，并获得具体恢复确认；实际 `restore-copy` 仍要求 `--apply --isolated-target-approved`。媒体恢复也必须新建独立目录/桶，不能覆盖原媒体。取回工具不会替你执行这些命令或把开关打开。

媒体组件认识不停服务的在线副本格式，但仍不能与数据库假定同一时间点。需要完整恢复验收时，另行安排维护窗口与配套恢复点、验证页面/内容/附件/询盘，再决定切换。恢复确认不等于生产切换确认。

## 7. 失败时怎么处理

| 现象 | 处理 |
| --- | --- |
| 收据缺失或路径权限不符 | 找回独立保存的原上传收据，调整私有文件权限；不跳过版本或哈希检查 |
| 收据与桶配置不一致 | 核对原备份位置和专用只读配置，不改网站媒体桶 |
| 指定版本找不到、网络或 IAM 失败 | 核对版本保留和只读权限；从新作业重试，不读取“最新版本”替代 |
| 索引、分片或整体哈希不符 | 保留失败材料，停止恢复，不拼接猜测数据 |
| age 或 Python 无法启动 | 在维护电脑安装可信工具；本工具不会自动装软件或放宽检查 |
| 私钥不符、解密失败 | 找回该备份对应的原生私钥，不把私钥放网站服务器尝试 |
| 路径/组件/文件哈希检查失败 | 该作业不能作为恢复输入，保留失败记录，先查归档来源 |
| 空间不足/超时/中断 | 扩容或另选私有磁盘；任务保留 partial，不删除网站原件腾空间 |

空间计算包含此次密文副本、未压缩明文及解包副本，再留配置的水位；它不是磁盘预留，其他程序仍可能同时用空间。故障后 `recovery-failure.json` 明确为未完成；最终同步失败时成功记录改为 `.unconfirmed`。输出不打印原始提供商异常、子进程错误内容、私钥或客户文件正文。

## 8. 第一版还没有因此完成

本轮补齐代码及维护说明；实际云资源选择、IAM、密钥与收据独立保存、定时备份启用、提供商兼容、取回解密实做、隔离恢复演练、外部告警、正式上线试运行均未完成。之前本机 337 个媒体副本和数据库归档仍原样保留，本轮没有重新采集或恢复它们。

相关：[自动备份](./AUTOMATIC-BACKUP-HANDBOOK-20261001.md)、[数据库恢复](./DATABASE-BACKUP-RESTORE-HANDBOOK-20261001.md)、[媒体恢复](./MEDIA-BACKUP-RESTORE-HANDBOOK-20261001.md)、[本轮源码证据](../evidence/v1-backup-retrieval-20261001/README.md)。
