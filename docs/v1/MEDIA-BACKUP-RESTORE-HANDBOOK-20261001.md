# 图片、视频与 PDF 备份和副本恢复手册

初稿：2026-10-01。最新执行：2026-10-02，本机已保存与数据库配套的354个媒体文件归档，并恢复到全新私有目录；915,030,082字节的逐文件大小和SHA-256全部一致，74条媒体记录的354个原件／派生文件引用全部找到。播放、页面和正式云存储验收未运行。[本机实际记录](../evidence/v1-local-recovery-20261002/README.md)，[简明操作手册](./LOCAL-RECOVERY-RUNBOOK-20261002.md)。

后续补充：提供 `media-snapshot-local`，可在后台保持运行时保存本机文件副本。它不声称数据库与文件已配套，不替代下文正式备份的停写要求。PDF 专项按负责人要求延期，已有文件仍随整个媒体目录保存。实际执行情况以[文件准备记录](../evidence/v1-media-preparation-20261001/README.md)为准，不能把上面制定时的“未执行”或源码完成混同于后续执行结果。

随后新增 `media-snapshot-s3` 候选入口：来源云桶须启用版本管理，复制指定版本且前后清单一致，仍记录为在线副本而非维护窗口配套备份。未连接真实云桶或运行此命令。定时、公钥加密与独立远端保存的候选流程见[定时备份手册](./AUTOMATIC-BACKUP-HANDBOOK-20261001.md)。

这份手册与[数据库备份手册](./DATABASE-BACKUP-RESTORE-HANDBOOK-20261001.md)一起使用。数据库保存文件编号、产品关系和文字；本工具保存图片、视频、PDF 与缩略图的实际字节。两份备份必须在同一个暂停写入的维护窗口配对，再用独立应用副本验收。

## 1. 工具能做什么

| 操作 | 统一入口 | 实际执行时的作用 |
| --- | --- | --- |
| 本机文件归档 | `media-backup-local` | 递归复制指定媒体目录中的所有普通文件，包括派生图片尺寸；每个文件生成 SHA-256 |
| 不停后台的文件副本 | `media-snapshot-local` | 保存所有普通文件与 SHA-256，前后核对目录/文件状态；副本与正式备份分开标记，不提供配套恢复点编号 |
| 云桶文件归档 | `media-backup-s3` | 从已启用版本的独立媒体桶枚举完整对象键，读取当前文件的指定版本，下载到私有本机归档 |
| 看本机归档 | `media-list` | 读取成功清单及文件大小，不连接云端，不重新计算全归档哈希 |
| 看本机恢复计划 | `media-restore-plan` | 只读归档和目标路径，不写恢复目录 |
| 向新目录恢复 | `media-restore-copy` | 校验归档，另存恢复输入，再向一个全新私有目录复制文件 |
| 看云桶恢复计划 | `media-restore-s3-plan` | 只读归档与私有云配置，不连接云端，不创建桶 |
| 向独立空桶恢复 | `media-restore-s3-copy` | 校验归档，确认独立桶为空，逐个条件写入并回读 SHA-256 |

工具不导入 Payload，不连接数据库，不执行迁移，不启动翻译或邮件，不调整客户模板、域名或应用配置。没有删除原文件、清空旧备份或覆盖原媒体桶的命令。它也不是客户后台里的“一键回滚公司内容”；单个客户的内容恢复仍需从隔离副本形成具体恢复单。

源文件、归档和恢复副本是三个不同位置。操作失败时保留已经生成的独立目录或桶，不自动删除、续传或重复使用目标。这样可以查清失败发生在哪一步，而不会用覆盖原站来尝试修复。

## 2. 实际操作前一次性准备

现在先不要照抄执行：正式对象存储提供商、桶、权限和维护窗口还未确定。正式执行涉及停写、创建恢复副本和客户数据存档，要确认具体源、目标与时间后再做。

维护机器需要与部署版本匹配的 Node.js，建议使用部署采用的 Node 22；云端命令读取项目已经安装的 S3 SDK，不会临时安装依赖。`deploy/platform.sh` 的文件命令独立于 Compose，即使没有部署环境文件，本机归档、列表与本机恢复计划仍可通过显式路径使用。

准备两个私有目录，恢复父目录与归档目录分开。以下是未来服务器示例，并不是已经建立的目录：

```bash
mkdir -p /srv/novasite-backups/media /srv/novasite-restores
chmod 700 /srv/novasite-backups /srv/novasite-backups/media /srv/novasite-restores
chmod 600 deploy/.env.platform
```

归档目录与恢复父目录必须是权限 700 的普通目录；清单、数据块和报告为 600。符号链接、特殊文件、路径跳转和不支持的对象键会让工具停止，不会跳过后继续声称完整。不要放到网站 `public` 中，也不要把备份提交到源码仓库。

权限控制不等于加密。归档含所有客户文件，必须另行配置加密、受控异地副本与访问记录；这些外部措施本轮没有开启。同一台机器上的唯一归档不能应对整台机器损坏。

### 本机容量限制

| 私有环境配置 | 默认值 | 含义 |
| --- | --- | --- |
| `PLATFORM_MEDIA_BACKUP_DIRECTORY` | `PLATFORM_BACKUP_DIRECTORY/media`，未配置则 `deploy/backups/media` | 文件归档存放位置 |
| `MEDIA_BACKUP_MAX_FILES` | 100000 | 当前文件数上限，云端当前删除标记也占枚举数量 |
| `MEDIA_BACKUP_MAX_BYTES` | 268435456000，即 250GiB | 每次归档当前文件总大小 |
| `MEDIA_BACKUP_MAX_FILE_BYTES` | 2147483648，即 2GiB | 单个文件大小，工具配置最多允许 5000000000 字节 |
| `MEDIA_BACKUP_MAX_VERSIONS` | 1000000 | 云端完整枚举时包括历史版本的扫描上限 |
| `MEDIA_BACKUP_TIMEOUT_MINUTES` | 180 | 整次操作时间，允许 1–1440 分钟 |

超出限制会停止，不会截取前一部分。归档暂不压缩；副本恢复会先另存一份校验后的输入，本机恢复还要增加一份目标文件，容量预算至少包含源归档、恢复输入和目标三份。云端恢复有本机输入副本和云端回读流量，不能把这些限制当成自动账单额度。

### 云端凭证和能力

备份凭证使用 `MEDIA_BACKUP_S3_ACCESS_KEY/SECRET_KEY`，可带 `MEDIA_BACKUP_S3_SESSION_TOKEN`。它们**不会回退使用应用的上传密钥**。备份源 endpoint、bucket、region 和 path style 可分别用 `MEDIA_BACKUP_S3_…` 配置；未填才沿用应用的同名 S3 参数。endpoint 必须是无路径、参数和凭证的 HTTPS origin。

恢复使用独立的 `RESTORE_S3_ENDPOINT/BUCKET/REGION/ACCESS_KEY/SECRET_KEY/FORCE_PATH_STYLE`，临时凭证可带 `RESTORE_S3_SESSION_TOKEN`。目标桶名必须是小写 `novasite-restore-副本名`；不能与当前应用桶或归档源桶同名，即使在其他 endpoint。工具不会创建桶、开启版本、公开 ACL 或取得删除权限。

正式服务至少要实际支持版本枚举、指定版本读取和条件写入。版本列表完整分页需要对象键与版本两个继续标记，备份不会用目录聚合参数而遗漏子目录。[S3 版本列表](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectVersions.html)

备份账号按提供商配置只读源桶的版本状态、版本列表及指定版本读取权限；恢复账号仅对独立恢复桶授予空桶/分段上传检查、版本读取和写入权限。若使用 KMS 等额外加密，还需按真实服务配置受控解密权限，不能通过复制应用管理员密钥绕过。[S3 指定版本读取](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetObject.html)

这里写的是 S3 协议入口，不代表阿里云 OSS、其他兼容存储或特殊桶类型已经验收。某项 API 不可用、没有版本编号、未启用版本或分页异常，工具应停止；不能偷偷改成无版本读取。实际提供商支持及最小权限仍需在选择服务后核对。

## 3. 一次完整备份怎样操作

### 后台运行时先保存文件副本

如果暂时不能停写，可以先执行以下独立操作。它不导入应用、不连接数据库、不停后台、不移动原文件，也不修改文件访问开关。源目录、文件状态或大小在复制期间变化时，整个操作不标为成功；失败目录保留以便查明原因。

```bash
bash deploy/platform.sh media-snapshot-local --source /实际应用/public/media --directory /私有副本目录 --label before-private-storage
```

成功状态是 `live-file-copy-created`，清单格式为 `novasite-media-live-copy-v1`，明确记录 `maintenanceWindowConfirmed=false`、`databaseConsistency=not-verified`。列表把它放在 `fileCopies` 中；正式备份放在 `backups` 中。它不能充当暂停写入、数据库一致性或异地备份的证明，也不输出正式备份配套用的 `mediaCheckpoint`。

文件副本可按原工具另存到全新独立目录，但恢复计划和报告会保留“未停写、数据库未配套”的标记；不能直接恢复覆盖正在运行的网站。正式私有存储切换仍需重新安排下文完整的维护窗口与配套备份。

### 第一步：确认维护窗口和源位置

暂停客户上传、替换、删除以及会改变数据库的编辑、翻译保存和询盘写入。可安排整个应用和工作进程暂停的短维护窗口；若希望不中断公开只读访问，必须先实施受控停写能力，当前工具没有替你建立这个功能。

`--maintenance-window-confirmed` 只是维护人的明确确认，不会自动关闭网站或锁定所有写入。工具会在复制前后对照文件清单，但这不能证明数据库与文件之间是原子快照，也不能代替真实停写。未经确认不要在客户正常写入期间将归档标为正式恢复点。

本机模式要找到应用真正的媒体目录。容器内路径、宿主机卷路径、旧本机 `public/media` 是不同位置，不能随意填一个存在的空目录。演示资料位于 `public/template-demos`，不属于客户媒体源，不要导入客户业务库。

### 第二步：保存本机文件，或保存云桶当前版本

本机示例，替换成已确认的实际媒体源路径：

```bash
bash deploy/platform.sh media-backup-local --source /srv/novasite-app/public/media --directory /srv/novasite-backups/media --label before-upgrade --maintenance-window-confirmed
```

云端示例，桶名必须与私有备份源配置完全一致：

```bash
bash deploy/platform.sh media-backup-s3 --confirm-bucket YOUR_ACTUAL_SOURCE_BUCKET --directory /srv/novasite-backups/media --label before-upgrade --maintenance-window-confirmed
```

云端读取整个专用媒体桶，不只按默认 `media/` 前缀过滤，以保留历史文档前缀下的缩略图和附件。不要把混用其他系统/环境的共享桶当作本平台媒体源。保存当前仍存在的文件版本；最新为删除标记的键只进入删除清单，恢复到新空桶时保持不存在。以前已经删除的内容和所有历史文件版本不复制到这份归档，历史误删恢复需要另取对应旧版本。

旧对象可能具有 `null` 版本，工具仍按返回的版本与 ETag读取，并在结束时重新枚举。其一致性边界仍依赖维护窗口，不将 `null` 版本当成不可变备份证明。已启用版本也不能替代另一个位置的独立归档。

成功时会输出一个真实 UUID、实际目录、文件数、总字节和 `mediaCheckpoint`。目录内容如下：

```text
media-时间-随机名/
  operation.json           操作开始记录
  objects/00000001.bin     实际文件字节，不使用客户文件名作为归档块文件名
  objects/00000002.bin
  manifest.json            完成后才写出的成功清单
```

清单记录原路径/完整对象键、大小、SHA-256、云版本和必要的文件响应头。原文件名与客户信息可能出现在私有清单中，不要公开它。`.partial`、`failure.json`、`*.unconfirmed` 或没有成功清单表示操作未完成，不作为恢复输入。

### 第三步：在同一维护窗口保存数据库

把文件输出中的**实际 UUID**填入下面参数；不要使用示例、日期或手编编号：

```bash
bash deploy/platform.sh backup --confirm-database YOUR_ACTUAL_DATABASE --label before-upgrade --media-checkpoint REPLACE_WITH_ACTUAL_MEDIA_BACKUP_ID
```

记录这一组数据库归档路径、文件归档路径、UUID、应用版本及维护窗口开始/结束时间。数据库工具只是记录编号，没有自动定位或检查文件归档。数据库备份失败时，不能把单独文件成功当成整个恢复点成功；保持原文件不动，重新安排完整配套操作。

还需要保存对应代码镜像、私有配置及恢复所需的云资料到受控位置。完成同窗口备份后才能恢复写入；工具没有自动停机或恢复服务的操作。

### 第四步：查看清单并另存受控副本

```bash
bash deploy/platform.sh media-list --directory /srv/novasite-backups/media
```

列表只读本机成功清单和文件大小，不能证明哈希仍正确、已异地保存或可以打开。定时备份、归档加密、异地上传、生命周期/保留策略、磁盘告警和账单告警还未接入。正式小规模上线必须安排并实际完成这些措施；不能仅靠一次手工命令。

## 4. 恢复到新的本机目录

先准备一个私有恢复父目录。目标目录本身必须不存在，包括已创建但为空的目录也拒绝复用；命名为 `novasite-media-restore-副本名`，不允许与原媒体目录或归档相互包含，也不能放到 `public`。

先只显示计划：

```bash
bash deploy/platform.sh media-restore-plan --backup /srv/novasite-backups/media/ACTUAL_ARCHIVE_DIRECTORY --target /srv/novasite-restores/novasite-media-restore-20261001
```

计划不复制、校验所有文件 SHA-256 或写入目标，只说明源清单、总量和目标路径。确认具体隔离目标并获得实际操作授权后：

```bash
bash deploy/platform.sh media-restore-copy --backup /srv/novasite-backups/media/ACTUAL_ARCHIVE_DIRECTORY --target /srv/novasite-restores/novasite-media-restore-20261001 --apply --isolated-target-approved
```

实际复制前会把所有归档块校验后另存到私有操作目录；任何大小/SHA 不符，停止且不开始写目标。新目录中的文件放在 `files/`，保留清单路径，逐文件复制再核对哈希。报告位于单独的 `media-restore-operation-…/restore-report.json`。

本机归档恢复后是 `files/原相对路径`；云桶归档恢复后是 `files/完整对象键`，可能包括 `media/` 和历史前缀。它不是可以直接覆盖 `public/media` 的命令。应用副本如何读取这些前缀，需要与恢复的媒体记录一起核对。

报告 `files-copied-to-isolated-directory` 只表示文件复制程序完成，不代表数据库已恢复、网站可打开或客户业务已经验收。不会改当前站的文件路径，也不会启动应用。

## 5. 恢复到新的云端空桶

在所选云控制台独立创建恢复桶，并启用版本。它不能有当前对象、历史版本、删除标记或未完成分段上传；“控制台看起来没有文件”不一定等于完全空桶。配置仅写 `RESTORE_S3_…`，不要更改应用 `S3_…`。

云端归档保留完整对象键：

```bash
bash deploy/platform.sh media-restore-s3-plan --backup /srv/novasite-backups/media/ACTUAL_ARCHIVE_DIRECTORY --confirm-bucket novasite-restore-20261001
```

本机归档转到云端时必须额外明确前缀，例如实际适配器确认使用的 `media`：

```bash
bash deploy/platform.sh media-restore-s3-plan --backup /srv/novasite-backups/media/ACTUAL_LOCAL_ARCHIVE --confirm-bucket novasite-restore-20261001 --key-prefix media
```

`media` 只是现有常见配置示例，不是工具对所有媒体记录的自动证明；历史自定义前缀要先形成映射方案。云端归档不允许加前缀，避免变成 `media/media/…`。计划入口不连接云端，因此没有证明桶存在、密钥可用或为空。

实际恢复需明确确认新的独立桶：

```bash
bash deploy/platform.sh media-restore-s3-copy --backup /srv/novasite-backups/media/ACTUAL_ARCHIVE_DIRECTORY --confirm-bucket novasite-restore-20261001 --apply --isolated-target-approved
```

若输入是本机归档，沿用前一步的 `--key-prefix`。实际流程为：

1. 复制全部输入到私有操作目录，比对大小和 SHA-256；未通过不开始云端写入。
2. 查询桶版本状态、当前文件、历史版本/删除标记及未完成分段上传；不是独立空桶就停止。
3. 条件写入保留的恢复锁对象，再次确认桶内只有本次锁。
4. 每个文件用 `If-None-Match: *` 写入取得新版本，按该版本回读，逐个比较 SHA-256 和大小。
5. 更新私有 `copied-objects.ndjson`，结束时再核对完整目标清单和版本；确认后才写成功报告。

条件写入用于拒绝已经存在的对象；不同提供商的支持仍需演练，不能把请求成功当成其行为全部兼容。[S3 条件写入](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html)

本工具使用单次文件写入，不自动发起大文件分段上传。云端文件的内容类型、文件名展示、缓存、编码/语言头会保留；本机转云按常见文件扩展名设置内容类型，未知格式使用 `application/octet-stream`。对象 ACL、原桶策略、历史版本、标签、对象锁/KMS 规则和数据库地址不随文件清单自动迁移。[S3 写入 API](https://docs.aws.amazon.com/AmazonS3/latest/API/API_PutObject.html)

成功也保留 `.novasite-media-restore-lock`；失败保留已复制对象。工具不删除锁或恢复桶，不自动重新尝试同一个目标。再次实际演练用另一个新空桶，旧副本待查明原因并获得清理确认后再人工处理。

## 6. 文件恢复之后仍必须验收

与相同维护窗口的数据库副本、相同应用镜像配套，使用受控应用副本。翻译和通知进程保持关闭，副本不要接公网、不使用原生产写入凭证。确认以下内容后才讨论正式切换：

1. 至少两家公司原文件及媒体关系均正确，没有把演示图或另一公司的资料导入业务内容。
2. 图片原件和缩略图可读取；视频可播放、范围读取正常；客户自己的 PDF 可以打开。
3. 三套模板的已发布/草稿内容、默认语言和其他启用语言保持原状态。
4. 新客户仍为空，已有客户切换模板仍保留内容。
5. 文件与数据库 UUID、时间、总量、SHA、版本、缺失项及恢复耗时有实际记录。
6. 原站仍指向原库/原桶，没有被恢复副本的配置污染；是否继续翻译和通知任务需要另行决定。

正式恢复到生产涉及 DNS、应用/数据库/存储切换和恢复写入，是独立操作单。本工具没有一键替换生产目录或源桶的入口。

## 7. 常见失败与第一版剩余事项

| 现象 | 下一步 |
| --- | --- |
| 源位置为空或总量明显不对 | 核对实际运行卷/桶；不要把错位置的成功清单作为恢复点 |
| 文件或云版本清单在备份期间变化 | 查明哪些写入仍未暂停，重新安排维护窗口；不能手改清单冒充稳定 |
| 目录权限、符号链接或特殊对象键拒绝 | 整理隔离目录/对象键的明确方案，不通过关闭检查绕过 |
| 单文件/总量/版本扫描超限 | 核对数据量、磁盘与成本，再调整实际维护配置；不要截断备份 |
| 云 API、权限、加密或版本能力不支持 | 根据提供商形成具体适配与权限单；本轮不宣布兼容成功 |
| SHA、大小、云回读不符 | 停止，保留副本与报告，取得正确完整归档；不更改 SHA 让校验通过 |
| 目标不是空桶，或目标目录已经存在 | 另准备一个全新独立目标；不删除旧对象来重用它 |
| 断网、超时、满盘或进程被中断 | 不认定成功或一定完全回滚；保存独立操作目录，查清后用新目标操作 |

源码：`scripts/platform-media.mjs`、`scripts/lib/platform-media-tools.mjs`；统一入口：`deploy/platform.sh`。初稿回合只完成源码和说明；2026-10-02已执行本机配套归档、计划、全新目录恢复及文件字节对照。真实云选择、权限/接口兼容、加密异地与定时策略、应用恢复验收和实际服务器试运行仍未完成；不得据此把第一版标为完成。

## 2026-10-02 本机实际恢复补充

实际源是已经启用的`.private/media`，不是已移除的`public/media`。暂停原应用和翻译进程，文件归档前后清单一致；数据库归档记录同一媒体UUID，源库全部表及序列在备份前后对照一致。没有把以前不停写的文件副本冒充这次配套归档。

恢复目标位于新私有目录`novasite-media-restore-20261002-023521-23956aa2/files`，与源目录和归档都分开。先执行计划，再用已有恢复工具复制校验输入及目标文件，按清单逐个核对354个文件的大小／SHA-256，并核对数据库的354个文件引用；缺失数0。原站先恢复运行，恢复副本没有接入网站，原媒体目录及环境配置保持原状。演示图片仍位于模板演示目录，没有导入任何客户。

两个单项工具的原报告仍保留各自范围：文件报告不自行认证数据库一致性，数据库报告不自行声称恢复了媒体；本次综合证据另存配对UUID、维护窗口、数据库对照和文件对照。视频播放、PDF打开、网站登录、已发布／草稿页面读取及云桶版本／权限验收未进行，未购买云资源或删除原文件。
