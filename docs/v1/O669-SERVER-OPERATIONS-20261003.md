# o669.com 单机部署与维护手册

更新时间：2026-10-04。本文对应香港 ECS `47.76.36.159`，Ubuntu 24.04，2核4GiB、40GiB磁盘。仅购买这台 ECS；PostgreSQL 软件和私有文件存储在同一机器上，不另购 RDS/OSS。后台、客户网站、翻译进程共用应用版本，以公司权限和域名区分客户。

当前网页版本已更新到 `v1-rc-20261004-2`，修复创建公司首次选择模板被拦截及默认导航并发初始化超时。翻译、数据库和HTTPS版本保持首次部署版本。详见[修复记录](../evidence/v1-company-creation-fix-20261004/README.md)。

## 访问与客户开通

后台地址：`https://admin.o669.com/login`。管理员邮箱由负责人指定，初始密码只保存在本机 `.private/deployment/ecs-47-76-36-159/runtime/admin-login.txt`，不写入本手册或聊天。

云端从空公司库开始。本机已有测试公司、产品、译文、图片和询盘不迁入；仅安装系统结构、平台管理员及第一版三套模板目录。模板演示页仍从独立演示资料读取。新公司选择模板不会获得演示产品，已有公司切换模板不会删除内容。

负责人首次登录后：

1. 先确认能进入公司选择页，并在用户与权限中修改自己的初始密码；把新密码保存到自己的密码管理工具。
2. 创建第一家客户公司，填写名称和站点标识。标识如 `customer-a`，以后临时域名为 `customer-a.o669.com`，不要使用 `admin`、`www`、`api` 等平台保留标识。
3. 选择古建筑、配电柜或紧固件模板；先预览模板的演示效果，再填写公司自己的内容。
4. 在站点设置中选择源语言和实际需要的语言站点，填写产品、分类、新闻、案例、关于我们、FAQ及联系方式。联系方式中的地址、邮箱、电话按现有规则必填，WhatsApp选填。
5. 发布内容和公司网站。未发布公司、未知公司标识不会获得公开网站证书；发布后访问自己的子域名，由 HTTPS 入口自动申请证书。
6. 勾选少量内容并提交翻译。云端一个工作进程依次处理，正在翻译的内容继续受锁保护，其他内容可正常维护。翻译到当前公司启用的目标语言。

上述界面和业务验收由负责人完成。上线检查只核对初始化、鉴权、HTTPS、服务健康及备份，不把界面打开等同于所有业务均完成验收。

## 服务器实际部署位置

| 位置 | 用途 |
| --- | --- |
| `/srv/novasite` | Compose、HTTPS配置、维护脚本 |
| `/srv/novasite-config/runtime.env` | 应用配置与密钥，权限0600 |
| `/srv/novasite-config/postgres.env` | 数据库维护账号配置，权限0600 |
| `/srv/novasite-config/tls` | 内部数据库TLS证书与服务器私钥 |
| `/srv/novasite-postgres` | PostgreSQL持久数据，不手工删改 |
| `/srv/novasite-media` | 客户上传文件与派生图片，应用UID1001 |
| `/srv/novasite-backups` | 加密数据库与媒体配对备份 |
| Docker `novasite-single_caddy_data` 卷 | 公网证书和ACME账户 |

数据库端口5432和应用3000没有发布到公网。Caddy对外提供80/443，并通过内部授权接口，只为平台及已发布客户的合法域名签发证书。内部数据库校验证书和 `postgres` 主机名，不关闭TLS校验。CA私钥只保存在负责人电脑，内部数据库服务器证书有效期三年，更新证书时须保留SAN `postgres`。

当前资源限制：网页1536MiB、翻译768MiB、数据库768MiB、Caddy128MiB；网页连接池5、翻译2、维护迁移2，数据库连接上限30。翻译执行并发为1，公司锁仍沿用原逻辑。资源上限不是实际内存使用量或容量保证。

## 日常看状态

在本机终端进入项目目录后连接，专用SSH配置保留已核对的服务器指纹和 `IPQoS none`：

```bash
cd '/Users/yunduo/Documents/ChatGPT/网站类/platform-v1'
ssh -F .private/deployment/ecs-47-76-36-159/ssh_config novasite-ecs
```

进入服务器后执行：

```bash
/srv/novasite/single-ecs.sh status
df -h /
free -m
docker stats --no-stream
systemctl list-timers novasite-backup.timer
```

正常情况下数据库、网页、翻译均显示健康，Caddy显示运行。磁盘使用达到75%时先取回备份、检查媒体增长及搬运包，随后按阿里云步骤扩盘；不要删除数据库目录、上传目录或Caddy证书卷来腾空间。持续内存不足、容器反复重启或翻译积压时再考虑升级规格。

## 备份及下载到电脑

每日北京时间约03:00执行配对备份，允许随机延后五分钟。备份期间暂停网页和翻译写入，生成数据库转储与完整上传文件归档，并将运行配置及内部数据库证书纳入同一个加密包。脚本结束会恢复此前正在运行的服务。数据多时会有短暂不可访问，需按实际备份耗时调整维护窗口。

服务器保留最近约七天完整备份。AES-256-CBC加PBKDF2加密；文件SHA-256校验用于检查传输完整性。解密口令只在本机私有文件和服务器私有配置目录中保存，不跟备份一起公开分享。同一磁盘上的备份不足以应对整机丢失，必须保留本机副本。

手工立即生成：

```bash
/srv/novasite/backup-single-ecs.sh
```

从服务器取回最近一份，在负责人电脑执行：

```bash
cd '/Users/yunduo/Documents/ChatGPT/网站类/platform-v1'
bash deploy/pull-single-ecs-backup.sh
```

保存位置：本机 `.private/server-backups/ecs-47-76-36-159`。建议至少每周取回一次；大量修改、升级或迁移之前先备份并取回。电脑关机时这个手工命令不会自动执行，不要误认为已经自动完成异地备份。

需要检查定时备份失败原因时在服务器运行：

```bash
systemctl status novasite-backup.service
journalctl -u novasite-backup.service --since '2 days ago' --no-pager
```

## 更新和故障处理

更新必须先配对备份并下载，之后用正式域名打包新的固定版本。不能在4GiB服务器上运行开发编译，不用 `latest` 覆盖正在使用的版本，也不重新执行演示seed或空库初始化。

一般故障先查看日志，不重新安装操作系统：

```bash
/srv/novasite/single-ecs.sh logs app
/srv/novasite/single-ecs.sh logs translation-worker
/srv/novasite/single-ecs.sh logs caddy
```

普通容器启动不会自动迁移或重建数据库。确有新迁移时，先在独立空库或备份副本演练，再执行有明确标志的入口：

```bash
/srv/novasite/single-ecs.sh migrate --approved-backup-and-rehearsal
/srv/novasite/single-ecs.sh up
```

应用版本回退先还原之前的固定镜像标识，不删除客户内容。数据库恢复只能在另一个空目录/空数据库中进行，核对数据库、媒体和配置属于同一配对备份后再切换；本手册不提供直接覆盖在线客户库的恢复命令。

## 首次部署的检查记录

空库迁移演练发现历史迁移缺少 `users.expires_at` 及九组语言枚举的西班牙语、阿拉伯语、德语值。本次新增非破坏性迁移 `20261003_010000_runtime_schema_gaps`，与后台原有字段及语言定义对齐，不增加模板专属功能。本机原库未执行这次迁移。

正式网页镜像版本：`v1-rc-20261003-2`；翻译与单机迁移工具为同版加兼容补丁的 `v1-rc-20261003-2-loader1`，构建URL为 `https://admin.o669.com`。单机迁移工具复用同版工作镜像的依赖和代码，仅加入受控预检与空库管理员初始化脚本，避免传输第二份Next构建目录。已完成HTTPS及实际认证；具体结果见[上线记录](../evidence/v1-single-ecs-deployment-20261003/README.md)。

Node 22 的后端脚本加载钩子改为异步 register，避免同步钩子与 tsx 导致 source 返回值错误。此补丁只影响后台工作脚本的模块加载，不改变网页CSS。已部署的迁移命令使用普通 Payload CLI；空库管理员初始化已经完成，初始化许可标志已移除，禁止重新初始化。源脚本补充了成功后退出，用于将来的明确初始化流程；本次云端初始化完成后已停止一次性容器。兼容镜像可从已有同版基础镜像通过 `deploy/Dockerfile.node-loader-compat` 重建，构建上下文为项目根目录；实际镜像ID记在上线记录中。
