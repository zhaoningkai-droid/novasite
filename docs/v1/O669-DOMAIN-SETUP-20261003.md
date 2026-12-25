# o669.com域名接入步骤

2026-10-04 云端单机部署完成：正式后台 `https://admin.o669.com/login` 已获得公开可信证书；实际管理员登录303跳转至公司选择页，鉴权访问200。网页、PostgreSQL和翻译进程健康，Caddy运行。云端仅1名管理员、3套模板目录、0家公司，没有迁入本机业务内容。已安装全部28个受控迁移；初始迁移前备份保留，日常配对备份定时任务启用。具体备份取回结果和版本见[实际上线记录](../evidence/v1-single-ecs-deployment-20261003/README.md)，负责人操作见[维护手册](./O669-SERVER-OPERATIONS-20261003.md)。下方“未部署”等为此前历史状态，不代表当前状态。客户页面及内容验收仍由负责人执行，未重复UI测试或提交AI计费任务。

当前四条A记录保持DNS only；无需再次修改解析。后台证书已签发且公网HTTPS返回200。Cloudflare账户Overview的Active状态本轮未读取，不将证书成功等同于账户状态确认。www仍为平台保留名称，不作为客户或正式后台入口。

2026-10-03，负责人已购买`o669.com`（首字符为字母o），并确认已在自己的Cloudflare账号添加、可以管理DNS记录。ECS公网IP `47.76.36.159`，Docker环境已安装。云端从空公司库开始的规则保持有效。

最新状态：负责人已修正四条A记录，admin、通配、主域名、www均为`47.76.36.159`、DNS only，并报告Overview的NS匹配。Codex从ECS查询公共DNS-over-HTTPS，实得主域名/admin/随机子域名的A值均为`47.76.36.159`，NS为cheryl/rory，说明查询所用公网解析器已读到新配置。最新截图仍显示Pending，Cloudflare账户激活不能标为完成；在Overview重新触发检查即可先等待结果，不需反复修改已正确记录。公网解析器结果不等同于所有地区缓存已更新，也不等同于网站已部署。

上一轮截图核对：Cloudflare自己的域名页面仍显示Pending；`*.o669.com`和`www.o669.com`指向`47.76.36.159`，主域名`o669.com`却指向`47.76.100.132`，三条均为橙色Proxied。以上为修正前历史状态。

阿里云EIP截图显示`47.76.36.159`状态“已分配”，绑定ECS `i-j6c9v3svkmfeu2kcq01o`，与现有部署目标一致。未操作解绑、释放或额外购买，未通过API核对EIP计费。上述均为负责人提供截图中的实际状态，记录修改尚未由Codex执行。

## 负责人先配置DNS

1. 登录Cloudflare，选择`o669.com`，进入“DNS → 记录（Records）”。阿里云的DNS服务器设置保持现状，此域名当前由Cloudflare管理解析。
2. 按下表添加或编辑记录。已有同名A记录时直接编辑，避免重复；同名CNAME/实际源站AAAA冲突时先提供记录内容再处理，不删除其他记录。

| 类型 | 名称 | IPv4地址 | 代理状态 | TTL |
| --- | --- | --- | --- | --- |
| A | @ | 47.76.36.159 | 仅DNS / DNS only（灰色云朵） | 自动 |
| A | admin | 47.76.36.159 | 仅DNS / DNS only（灰色云朵） | 自动 |
| A | * | 47.76.36.159 | 仅DNS / DNS only（灰色云朵） | 自动 |

`@`对应主域名；`admin`对应统一后台；`*`给各公司一级子域名提供解析。DNS通配不代表所有子域名都有客户站，应用仍只允许已授权、已发布的公司。客户子域名无需逐个购买。

初次接入先让实际IP直接解析，便于接入服务器HTTPS。正式HTTPS完成后，再单独安排Cloudflare代理与Full (strict)；不使用Flexible来代替源站HTTPS。邮箱用的MX/TXT和其他验证记录保持现状。

Cloudflare官方：[记录的添加与编辑](https://developers.cloudflare.com/dns/manage-dns-records/how-to/create-dns-records/)、[灰色/橙色云朵含义](https://developers.cloudflare.com/dns/proxy-status/)、[Full (strict)](https://developers.cloudflare.com/ssl/origin-configuration/ssl-modes/full-strict/)。

## 负责人检查ECS网页端口

在阿里云ECS打开公网IP为`47.76.36.159`的实例，进入“安全组 → 入方向规则”。网页入口需要TCP 80及443，来源`0.0.0.0/0`。已有允许规则不重复添加；其他拒绝规则冲突时先提供实际规则再处理。不要用“一键全部放行”，数据库与应用内部端口保持不对公网开放，现有SSH维护规则保持原样。

[阿里云安全组说明](https://help.aliyun.com/zh/ecs/user-guide/start-using-security-groups)。

## 随后由Codex完成的内容

采用域名配置：

- 平台根域名：`o669.com`
- 正式后台：`https://admin.o669.com`
- 客户入口：`https://公司标识.o669.com`
- 域名配置片段：`deploy/.env.domain.o669.example`，仅含域名，不是完整可启动配置。

仍需准备单机Compose与生产预检、内部PostgreSQL TLS及持久数据、私有媒体挂载、资源配置；用真实后台域名重新构建固定版本，上传部署；受控初始化空库和管理账号，启动翻译及询盘保存、申请HTTPS并安排服务器外备份。本机原数据和独立模板演示不导入客户库。

DNS配置只是指路：网站尚未部署时浏览器打不开不代表DNS配置失败。本轮没有操作Cloudflare后台、安全组或数据库，也没有重新构建/发布网站。

## 本轮只读查询结果

通过ECS访问Cloudflare公共DNS-over-HTTPS，NS为`cheryl.ns.cloudflare.com`、`rory.ns.cloudflare.com`；主域名、admin与随机子域名的A记录均返回Cloudflare代理IP `104.21.65.137`、`172.67.163.164`，同时返回Cloudflare IPv6代理地址。公共代理响应不能证明控制台内源站IP是什么；这些IPv6响应也不证明控制台存在源站AAAA记录。下一步以负责人控制台中的实际记录为准。

本机系统解析另外返回198.18段地址，未将其当作公网权威记录；没有因此更改域名或声称解析失败。
