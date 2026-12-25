# 定时备份与加密异地保存操作手册

日期：2026-10-01。状态：工具、配置及定时任务样例已编写，尚未启用或执行。没有采购云资源、上传数据、安装定时器、迁移或重启后台。PDF 专项延期，已存在的文件随媒体一起保存。

本机备份是“原件旁边的一份复印件”。本流程准备把数据库文字和媒体复印件装进加密文件，再存到独立的位置。它不等于已经做过恢复，也不代替云数据库自动备份。

## 1. 启用后执行的流程

| 环节 | 实际动作 | 边界 |
| --- | --- | --- |
| 定时 | 每天北京时间约 03:00–03:10 触发 | 本轮未安装，不停止网站 |
| 数据库 | 同主版本 PostgreSQL 工具导出完整数据库 | 不迁移、不删表、不过滤客户及内部任务表 |
| 图片和视频 | 本机在线副本，或版本云桶当前对象在线副本 | 不假装停写，不称为同一时点快照 |
| 加密 | tar 输出直接交给 age 公钥加密 | 不生成明文 tar，服务器不放私钥 |
| 远端 | 密文按最大 128MiB 分片上传，核对真实版本和 SHA-256，最后保存索引 | 不覆盖同名对象、不自动删除旧归档或失败片段 |
| 状态 | 私有阶段/失败记录；36 小时无新成功需要处理 | 未接邮件、短信或外部告警 |
| 保留 | 最近 7 天、4 周、6 月及最新成功归档的建议 | 只列计划，不执行删除 |

定时样例采用 UTC 19:00，最多增加十分钟错峰；漏过计划时间后可在服务器再次启动时补触发。实际安装与触发未验证。[systemd 官方说明](https://github.com/systemd/systemd/blob/main/man/systemd.timer.xml)

数据库与媒体分别保存，清单始终保留 `maintenanceWindowConfirmed=false`、`databaseConsistency=not-verified`、`restoreRehearsal=not-run`。装在同一包里不意味着同一业务时点。云来源必须启用版本管理，按真实版本读取并比较前后清单；本机也比较前后文件清单。复制期间上传、替换、删除导致清单变化时，本轮失败，客户仍可操作。

没有自动重试整个作业；下次定时触发使用新目录。正式迁移、存储切换和重要升级仍需维护窗口内的配套备份。云数据库自动备份/时间点恢复及媒体版本管理需另行配置。

## 2. 正式服务器启用前准备

这部分等资源选定后执行，不把密码或密钥发进聊天。

1. 建立可信的专用维护账号和私有备份目录，目录 700、配置及归档 600；不能放进网站 public。备份卷与应用数据卷建议分开，容量要容纳原始副本、密文和历史作业。
2. 安装支持 `--env-file` 的 Node、tar、age，以及同主版本 PostgreSQL 工具；Docker 镜像预先下载并固定 digest。真实工具组合仍待演练。[age 官方项目](https://github.com/FiloSottile/age)
3. 数据库维护账号能读取全部应用 schema、表与序列，不允许改业务数据。连接使用验证服务器身份的 TLS 和真实 CA，不能关闭远程证书验证。
4. 云来源凭证只能列出并读取文件版本；不复用网站上传密钥。本机模式给维护账号源文件读取权限，不把源目录改成所有人可写。
5. 选择独立账号/地域的备份桶。工具无法仅凭名字证明异地，`BACKUP_OFFSITE_CONFIRMED=true` 表示部署负责人确认实际位置，收据保留此声明。
6. 目标桶专用凭证允许新对象写入、指定版本读取和读取版本/公开策略；权限策略应拒绝删除和修改桶配置。桶开启版本管理及完整公开访问阻止，工具不会修改桶策略。
7. 目标须支持条件写入、真实版本、SHA-256、`GetPublicAccessBlock` 和 `GetBucketPolicyStatus`。不能假定所有 S3 兼容服务满足；不支持就停止。真实提供商兼容尚未验证。[S3 官方写入说明](https://docs.aws.amazon.com/AmazonS3/latest/API/API_PutObject.html)

### 公钥与私钥

在自己可信的维护电脑创建 age 密钥，只把公钥保存成服务器 `recipients.txt`，一行一个 `age1...` 公钥。私钥不要放服务器、仓库或备份包。

```bash
age-keygen -o /你的私有离线目录/novasite-backup-key.txt
age-keygen -y /你的私有离线目录/novasite-backup-key.txt
```

第二条输出公钥。服务器公钥文件权限 600、属主为维护账号；工具拒绝把私钥当作公钥。私钥需另存到能找回的安全位置，丢失就无法解密；尚未确认恢复前不能删明文归档。本轮未生成真实密钥。

## 3. 专用配置

参考 `deploy/.env.backup.example`，另建 `deploy/.env.backup`。真实配置已被 Git 忽略，Docker 构建也排除环境文件。不要复制 AI、邮件、应用写库密钥或 PAYLOAD_SECRET。

| 配置 | 内容 |
| --- | --- |
| DATABASE_*、POSTGRES_* | 只读连接、真实 CA、同版本工具 |
| BACKUP_MEDIA_SOURCE_MODE | local 或 s3；local 必须填 BACKUP_LOCAL_MEDIA_DIRECTORY |
| MEDIA_BACKUP_S3_* | 来源桶专用只读凭证，s3 模式使用 |
| BACKUP_AGE_RECIPIENT_FILE | 公钥文件绝对路径 |
| BACKUP_S3_* | 独立备份桶、地域、HTTPS origin、专用写入/读取凭证 |
| BACKUP_OFFSITE_CONFIRMED | 确认真实独立账号/地域后才设 true |
| BACKUP_AUTOMATION_ENABLED | 默认 false，正式安排启用后改 true |
| BACKUP_JOB_DIRECTORY | 私有备份卷，不能与原媒体源相互包含 |
| BACKUP_MAX_CIPHERTEXT_BYTES | 默认 512GiB，应按真实容量调整 |
| BACKUP_MIN_FREE_BYTES | 默认 20GiB，运行前及运行期间检查剩余空间 |
| BACKUP_STALE_HOURS | 默认 36，超过后需要处理 |
| BACKUP_KEEP_* | 保留建议，不表示自动删除 |

空间水位不是预留配额，不能保证突然耗尽永不发生。旧作业全部保留，需定期整理容量，不能任由每日全量副本积累。

先看计划；只显示缺项名称和流程，不连接数据库/云存储，不运行加密、不暴露凭证，也不验证兼容：

```bash
PLATFORM_ENV_FILE=/srv/novasite/deploy/.env.backup bash /srv/novasite/deploy/platform.sh backup-plan
```

## 4. 安装定时任务

以下是将来的服务器操作，本轮没有执行。先确认维护账号能读专用配置、公钥、CA及源媒体，能写备份卷，Node/tar/age 已安装。示例路径和账号必须按实际服务器调整。

Docker 工具需要 Docker socket；Docker 组可以控制主机，不能把它描述成只读权限，只交给可信维护账号。用本机 PostgreSQL 工具时删除示例的 `SupplementaryGroups=docker`。示例不用 PrivateTmp，避免 daemon 看不到临时密码文件挂载位置。

```bash
sudo cp /srv/novasite/deploy/systemd/novasite-backup.service.example /etc/systemd/system/novasite-backup.service
sudo cp /srv/novasite/deploy/systemd/novasite-backup.timer.example /etc/systemd/system/novasite-backup.timer
sudo systemctl daemon-reload
sudo systemctl enable --now novasite-backup.timer
```

定时器不会自动改启用开关；资源、公钥和权限没准备好不能开启。平台 start/build/restart 不会安装定时器、迁移或触发备份。

## 5. 日常查看

下列平台命令均使用专用 PLATFORM_ENV_FILE：

| 目的 | 命令 | 说明 |
| --- | --- | --- |
| 手动一次 | bash deploy/platform.sh backup-run | 新作业，不停止后台 |
| 状态 | bash deploy/platform.sh backup-status | disabled/running/recorded-healthy/attention-required；异常或过旧退出码 2 |
| 时间 | systemctl list-timers novasite-backup.timer | 上次和下次计划 |
| 服务 | systemctl status novasite-backup.service | 查看退出失败；私有日志不要公开发送 |
| 保留建议 | bash deploy/platform.sh backup-retention-plan | 仅建议，未完成作业不参与删除计划 |

没有向后台网站数据面板加入运维或收费功能。状态来自本机记录，不重读云端，不能证明对象此刻仍存在、定时器已装或私钥可解密。外部告警未接入，需要维护人查看，不能称为无人值守。

作业有独立锁和阶段记录，正常退出释放自己的锁。断电/SIGKILL 可能留下锁；先确认无备份进程再处理，不能直接启动多个任务，不删原媒体或客户库。

## 6. 失败和恢复边界

- 数据库失败：保留私有日志，核对只读权限、TLS和版本，不启动应用触发 schema push。
- 媒体清单变化：此次未完成，选择上传较少时重做；重要切换另安排维护窗口。
- 加密工具/公钥不符：副本仍在新作业目录，用新作业重做。
- 桶不私有、版本未开或不兼容：停止，不关闭检查；工具不会改桶策略。
- 上传后核对失败/网络中断：没有成功收据不算完成，片段保留，凭作业 ID 检查，不自动清理。
- 空间不足：停止新作业，整理确认过的归档或增容，不能删网站原件。

远端 index.json 只包含密文片段编号、大小、哈希和版本，不含客户内容、文件原名或明文密钥；原始清单和内部日志装在密文中。恢复需按索引版本下载并校验，依编号拼接，再用离线私钥解密到新私有目录。不能直接把密文交给数据库工具。

下载/重组/解密入口已在后续源码中补齐：backup-recovery-plan、backup-download、backup-unpack，使用维护电脑独立只读配置与可信上传收据，详见[取回与解包手册](./BACKUP-RETRIEVAL-HANDBOOK-20261001.md)。尚未运行取回、解密或真实恢复演练，不能标为完成。解密后按原两份手册恢复到独立副本，不覆盖原库/原媒体。运行配置、云账户恢复资料和可信上传收据须另行受控保存，不在业务备份包里。

相关：[数据库手册](./DATABASE-BACKUP-RESTORE-HANDBOOK-20261001.md)、[媒体手册](./MEDIA-BACKUP-RESTORE-HANDBOOK-20261001.md)、[本次记录](../evidence/v1-automatic-backup-20261001/README.md)。
