# AiToEarn 首发 MVP 可执行计划

> 版本：v1（仅覆盖现有能力范围）  
> 范围声明：本计划**不含**任务市场、结算、佣金分账、互动任务、打卡推广、浏览器插件本体。仓储内 `channels/engagement`、`channels/relay` 等模块仅作为现存代码被沿用或规避，不新做变现域功能。

---

## 1. 范围边界

### 1.1 沿用开源（不改架构，只做收敛与验证）

| 能力 | 仓库落点 |
| --- | --- |
| 多平台授权 | `project/aitoearn-backend/apps/aitoearn-server/src/core/channels/auth/`、`channels/accounts/`、各平台 `<p>-auth.provider.ts` |
| 多平台发布流水线 | `channels/publish/flows/`、`channels/publish/tasks/`、`channels/publish/consumers/`、`channels/publish/scheduler/`、`channels/publish/schemas/` |
| 发布记录与回查 | `channels/publish/records/`、`core/publish-record/`、`channels/works/` |
| 14 平台适配器 | `channels/platforms/{bilibili,douyin,facebook,google-business,instagram,kwai,linkedin,pinterest,rednote,threads,tiktok,twitter,wechat,youtube}/` |
| 草稿与素材管理 | `core/content/`（material / media / material-group / media-group）、`core/assets/` |
| 批量草稿生成 | `apps/aitoearn-ai/src/core/draft-generation/`（planner → 队列 → 出图出视频）、`core/unified-mcp/draft-generation.mcp.controller.ts` |
| AI 会话 Agent（先沿用） | `apps/aitoearn-ai/src/core/agent/`（Claude Agent SDK + 路由 + skills） |
| MCP 开放能力 | `core/unified-mcp/`（apiPrefix `unified`）、`channels/mcp/`、`content/content.mcp.controller.ts`、`libs/nest-mcp` |

### 1.2 自研（本计划的真实工作量）

| 能力 | 现状问题 | 结论 |
| --- | --- | --- |
| 登录注册与多用户 | 后端**无任何 login 接口**；仅 `scripts/init.mjs` 用 `jwt.sign` 签发长期 token → 写入 `/data/init/token.txt` → `docker-compose.yml` 注入 `AUTO_LOGIN_TOKEN` → `src/app/[lng]/layout.tsx` → `src/store/user/index.ts#appInit` 静默登录 | 必须替换为真实账号体系；前端契约已存在，可直接对接 |
| 计费与配额 | 全仓无 quota/billing 实现（`api-key` 只管 Key 签发）；前端仅留了空壳字段 `creditsBalance` / `defaultPlanId`（`fetchCreditsBalance` 为空实现） | 最小可用：额度 + 用量账本 + 后台发放，不接支付网关 |
| 部署底座 | 依赖官方镜像 `aitoearn/aitoearn-ai:latest`、`pull_policy: always`；nginx CORS 白名单写死 `aitoearn.ai` 与 localhost | 自建镜像 + 自有域名 + 自管密钥 + Mongo 双库备份 |

---

## 2. 现状勘察结论（开发可直接落手的依据）

1. **鉴权结构是"一个守卫 + 两处注入"**：`libs/aitoearn-auth/src/aitoearn-auth.guard.ts` 支持三种身份——`internalToken`、`x-api-key`（sha1 哈希查 `api_key` 集合）、Bearer JWT。JWT 的 `TokenPayload` 只有 `id/mail/name/shopDomain/exp`（`aitoearn-auth.config.ts`），无会话、无刷新。注入点在 `apps/aitoearn-server/src/app.module.ts:41` 与 `apps/aitoearn-ai/src/app.module.ts:33`，都为 `getTokenInfo → getOpenUser(userId)`。**结论：加登录只需补发 token 的入口，守卫可不动。**
2. **前端登录界面与接口契约已经写好，后端是空的**：`src/api/auth/auth.api.ts` 已在调用 `login/mail`、`login/mail/verify`、`login/phone`、`login/phone/verify`、`login/google`，页面在 `src/app/[lng]/auth/login/`、弹窗在 `src/app/layout/LoginDialog/`。**结论：后端按契约实现即可，前端主要是补注册与找回密码。**
3. **多租户数据层已具备**：`account.schema.ts` 有 `userId`，`content/material.service.ts` 的增删查改均带 `userId` 过滤，`publish-record` 查询为 `listByFlowIdAndUserId`。**结论：多用户不需要改数据模型，要做的是越权自测与补漏。**
4. **首发平台可用性不由代码决定，由 `config.yaml` 的 `status` 决定**：`PlatformStatus` 有 `available / hidden / unavailable / coming_soon`（`platforms.interface.ts:976`），`platforms.config.ts:59` 用 `isUnavailable` 过滤。**结论：只开 2 个平台 = 改配置，0 代码风险。**
5. **两个平台的"资质可交付性"差异极大，必须先查再选**：
   - `rednote/` 只有 `rednote-publish.provider.ts`、`rednote-work.provider.ts`、`offline-qr/`，**没有 auth provider、没有 service**，且 `rednote.config.ts` 依赖外部 `accessTokenUrl`；发布校验走 `option.workLink`。
   - `douyin/` 配置为 `authType: qrcode`，带 `offline-qr/` 与 `miniapp` 分支。
   - `wechat/` 分 `official`（`coming_soon`）与 `channels`（订单回调走 `redirectUri: /api/platcallback`）。
   - 国际侧 `youtube/tiktok/twitter/instagram/facebook/pinterest/threads/linkedin` 为标准 OAuth，但需要海外开发者主体与 scope 审核。
   **结论：国内首选"抖音"或"视频号"更稳；小红书在自建环境下交付风险最高。**
6. **relay 是隐藏依赖**：`channels/relay/` + `config.relay.serverUrl` 默认 `https://aitoearn.ai/api`；`platforms.service.ts:153` 遇到 `account.relayAccountRef` 直接抛 `RelayAccountException`。**结论：自建不带 relay 时，凡是依赖 relay 的账号与能力都不可用，必须显式确认首发两平台不走 relay。**
7. **发布状态机的时间语义要注意**：`publish/scheduler/publish.scheduler.ts` 每 30 秒扫一次 24 小时窗口入队，每分钟扫一次 `Publishing` 超 30 分钟的任务做超时校验；`publish.consumer.ts` 并发 10；状态枚举含 `Queued(6)`、`PlatformScheduled(7)`、`WaitingForUserAction(8)`。**结论：验证必须覆盖"入队前回滚"与"超时回收"两条补偿路径。**
8. **计费唯一自然的扣减点是发布 flow**：`CreatePublishFlowDto.items` 是数组（`publish-flow.dto.ts`），一次提交跨 N 个平台 → 按 item 计费、`flowId` 天然可作为幂等键。AI 侧消耗点在 `draft-generation.controller.ts` 与 `agent.controller.ts`，需经 `serverClient`（`apps/aitoearn-ai/config/config.yaml` 已有 `serverClient.baseUrl`）+ `internalToken` 回调 server 扣减。
9. **备份必须做两个库**：主库 `dbName: aitoearn`，渠道库 `channel.channelDb.dbName: aitoearn_channel`（`apps/aitoearn-server/config/config.yaml`）。只备主库会丢渠道账号与凭据。
10. **配置里必须自填的密钥**：两处 `config.yaml` 的 `auth.secret`、`auth.internalToken`、`aiClient.token`（均 `min(32)`）；`auth.secret` 轮换会使已签发的所有 token 立即失效。

---

## 3. 里程碑总览

| 里程碑 | 目标 | 关键产出 | 建议顺序 |
| --- | --- | --- | --- |
| M0 决策与基线 | 把"选哪个平台、按什么口径收费"钉死 | 平台资质矩阵、计费口径一页方案、登录/额度原型 | 1 |
| M1 部署底座 | 自有域名跑起来、可备份 | 自建镜像、nginx+CORS、密钥管理、Mongo 备份脚本 | 2 |
| M2 登录注册与多用户 | 拆掉 init 长 token | 后端 auth 模块、验证码通道、token 刷新/撤销、越权自测 | 3 |
| M3 首发双平台打通 | OAuth → 发布 → 回查闭环 | 1 国内 + 1 国际端到端可发布、状态机补偿可复现 | 4 |
| M4 计费与配额 | 成本可控 | 额度账本、扣减守卫、AI 侧扣减、后台发放 | 5 |
| M5 上线打磨 | 能灰度、能回滚 | 可观测告警、压测结论、MCP 验证、合规页 | 6 |

依赖关系：M0 的 D1（平台）解锁 M3；M0 的 D2（口径）解锁 M4；M1 解锁 M2/M3 的联调环境；M2 是 M4 的前置（额度归属用户）；M3 与 M4 可并行，但 M4 的扣减点依赖 M3 收敛后的 flow 入口。

---

## 4. 里程碑任务清单

### M0 决策与基线（约 10 人日）

| # | 任务 | 仓库落点 | 负责人 | 前置 | 验收标准 | 人日 |
| --- | --- | --- | --- | --- | --- | --- |
| T0.1 | 架构基线确认：鉴权三入口、发布链路、AI 链路、MCP 出口画成一张图 | `libs/aitoearn-auth/`、`core/channels/`、`apps/aitoearn-ai/src/core/` | 架构师 | — | 产出 1 页架构图 + 落点清单，全栈可据此认领任务 | 2 |
| T0.2 | 首发平台资质矩阵：开发者主体、类目、回调域名、scope、审核周期、限流、是否依赖 relay | `config.yaml` 各平台段、`channels/platforms/<p>/` | 架构师 + 产品原型师 | — | 候选 ≥4 个平台（2 国内 2 国际）逐项打勾，标出"代码未实现 auth provider"的红灯项 | 3 |
| T0.3 | 登录 / 注册 / 找回密码 / 额度用尽 三套原型 | `src/app/[lng]/auth/login/`、`src/app/layout/LoginDialog/` | 产品原型师 | T0.2 | 可点击原型 + 文案（中英），标注错误态与频控提示 | 4 |
| T0.4 | 计费口径一页方案：计价单位、免费额度、超额行为（拒绝/降级）、套餐是否首发 | 待新建 `docs/billing.md` | 架构师 | — | 决策会通过 D2，输出扣减点与幂等键定义 | 1 |

### M1 部署底座（约 13 人日）

| # | 任务 | 仓库落点 | 负责人 | 前置 | 验收标准 | 人日 |
| --- | --- | --- | --- | --- | --- | --- |
| T1.1 | 自建镜像：去掉 `pull_policy: always` 与官方镜像名，改为自有 registry | `docker-compose.yml`、`scripts/build-docker.mjs`、`project/aitoearn-backend/Dockerfile`、`project/aitoearn-web/Dockerfile` | 全栈工程师 | T0.1 | 新机器从私仓拉镜像 `up -d` 全绿，`/_nhealth` 返回 200 | 2 |
| T1.2 | 自有域名与 CORS：改 `$cors_origin` 白名单、`server_name`、`/api` 前缀转发、`/oss/` 静态代理 | `nginx/nginx.conf` | 全栈工程师 | T1.1 | 白名单域 OPTIONS 返回 204 且回显 ACAO；非白名单域被拒；前端走 `/api/` 无跨域报错 | 2 |
| T1.3 | 配置与密钥基线：密钥走 compose env / secrets，不进仓库；平台 `redirectUri`、`cdnEndpoint`、`publicEndpoint`、`shortLink.baseUrl` 全部换自有域名 | `apps/aitoearn-server/config/config.yaml`、`apps/aitoearn-ai/config/config.yaml`、`.gitignore` | 架构师 + 全栈工程师 | T1.2 | `git grep` 无明文密钥；`auth.secret`/`internalToken`/`aiClient.token` 均 ≥32 且由环境注入；服务正常启动 | 2 |
| T1.4 | Mongo 备份与恢复：两库（`aitoearn` + `aitoearn_channel`）定时 dump、保留策略、恢复脚本 | 待新建 `scripts/backup-mongo.sh`、`scripts/restore-mongo.sh`；参考 `docker-compose.yml` 的 `mongodb` / `mongodb-rs-init` | 全栈工程师 | T1.1 | 空实例恢复后 `user/mine`、账号列表、发布记录均可查；在 staging 实跑一次恢复演练并留记录 | 3 |
| T1.5 | 运行时加固：Redis 开 AOF（BullMQ 延迟任务不能丢）、容器资源限制、日志落盘策略 | `docker-compose.yml`、`libs/aitoearn-queue/` | 全栈工程师 | T1.1 | 强杀 Redis 容器后重启，延迟发布任务不丢；单容器 CPU/内存有上限 | 2 |
| T1.6 | 部署文档同步：环境变量、域名、备份、升级流程 | `DOCKER_DEPLOYMENT_CN.md`、`DOCKER_DEPLOYMENT_EN.md`、`README*.md`（如涉及用户可见能力需三语同步） | 全栈工程师 | T1.2–T1.4 | 文档按步骤可在干净机器复现部署；`git diff --check` 通过 | 2 |

### M2 登录注册与多用户（约 23 人日）

| # | 任务 | 仓库落点 | 负责人 | 前置 | 验收标准 | 人日 |
| --- | --- | --- | --- | --- | --- | --- |
| T2.1 | 后端 auth 模块：按前端既有契约实现 `login/mail`、`login/mail/verify`、`login/phone`、`login/phone/verify`、`login/google`，返回 `{ token, userInfo }` | 待新建 `apps/aitoearn-server/src/core/auth/`（controller/service/dto/vo/module），在 `app.module.ts` 注册 | 全栈工程师 | T2.3 | 五个接口可调通；验证码 TTL、一次性、频控生效；`user/mine` 用新 token 可读 | 4 |
| T2.2 | 验证码通道接入：国内短信 + 国际邮件（provider 抽象，便于换供应商） | `apps/aitoearn-server/src/core/auth/`（新增 provider 接口）、参考 `libs/common` 的 `VerificationCodeStatus`（`libs/common/src/enums/auth-state.enum.ts`） | 架构师 + 全栈工程师 | T0.1 | 国内手机号与国际邮箱各真实送达 1 条；供应商密钥走环境变量 | 3.5 |
| T2.3 | Token 策略：短期 access + 刷新或可撤销会话；扩展 `TokenPayload` 与守卫校验 | `libs/aitoearn-auth/src/aitoearn-auth.config.ts`、`aitoearn-auth.guard.ts`、两处 `app.module.ts` 的 `getTokenInfo` | 架构师 + 全栈工程师 | T0.1 | 过期返回 401 且前端能刷新；登出后旧 token 立即失效；`internalToken` 与 API Key 行为不回归 | 3 |
| T2.4 | 注册与用户初始化：把 `scripts/init.mjs` 内的 `popularizeCode` 生成逻辑下沉到服务层；新用户默认 `status=OPEN`、默认 aiConfig、默认免费额度 | `scripts/init.mjs`、`core/user/user.service.ts`、`libs/mongodb/src/repositories/user.repository.ts` | 全栈工程师 | T2.1 | 新用户注册后可完成一次草稿生成与一次发布；无覆盖率空洞（初始化可重入） | 2 |
| T2.5 | 拆除 init 自动登录（三处联动） | `scripts/init.mjs`（删 `jwt.sign` 与 `token.txt`）、`docker-compose.yml`（`aitoearn-init` / `aitoearn-web` 的 `AUTO_LOGIN_TOKEN` 注入）、`src/app/[lng]/layout.tsx`、`src/app/layout/Providers.tsx`、`src/store/user/index.ts#appInit` | 全栈工程师 | T2.1 | 不设 `AUTO_LOGIN_TOKEN` 时进入登录页；除显式 `@Public` 的接口外无匿名可访问路径；`docker compose up` 不再依赖 token 文件 | 2.5 |
| T2.6 | 前端登录/注册/找回密码：沿用现有表单组件，补注册页、协议勾选、错误与频控提示 | `src/app/[lng]/auth/login/`（`EmailLoginForm.tsx`、`PhoneLoginForm.tsx`、`useCountdown.ts`）、`src/app/layout/LoginDialog/`、`src/store/login-dialog/`、`src/api/auth/auth.api.ts` | 产品原型师 + 全栈工程师 | T0.3、T2.1 | 手机号、邮箱、Google 三种方式按环境开关可用；失败态有明确文案；移动端布局正常 | 4 |
| T2.7 | 多用户隔离自查：账号、素材、发布记录的 `userId` 过滤补漏 + 越权用例 | `core/channels/accounts/`、`core/content/material*.ts`、`core/publish-record/`、`channels/publish/records/` | 全栈工程师 | T2.1 | 3 条越权用例（读他人账号、读他人素材、读他人发布记录）全部被拒；补充对应单测 | 2 |
| T2.8 | 退出与账号安全：登出、解绑第三方渠道、删除账号（软删） | `core/user/user.controller.ts`、`channels/accounts/accounts.controller.ts`、`src/store/user/index.ts` | 全栈工程师 | T2.3 | 登出清 token；解绑后 `account` 不可再用；软删用户所有接口返回未授权 | 2 |

### M3 首发双平台打通（约 24 人日）

| # | 任务 | 仓库落点 | 负责人 | 前置 | 验收标准 | 人日 |
| --- | --- | --- | --- | --- | --- | --- |
| T3.1 | 平台收敛：仅首发 2 平台 `available`，其余改 `hidden`；核对前端平台选择来源 | 两个 `config.yaml` 的 `channel.<platform>.status`、`channels/platforms/platforms.controller.ts`、`src/app/[lng]/accounts/` | 全栈工程师 | D1 | 前端只出现 2 个平台；直接调 `publish/flows` 传其他平台被拒并返回明确错误码 | 1 |
| T3.2 | 资质与回调落地：开发者账号、类目、回调域名、scope 最小化提交 | `config.yaml` 对应 `redirectUri` / `scopes`、`channels/auth/auth.controller.ts` | 架构师 + 产品原型师 | T0.2 | 两平台应用审核通过，回调域名与自有域名一致，scope 清单留档 | 3 |
| T3.3 | 国内平台端到端：授权 → 账号落库 → 发一条内容 → 回查带上平台作品 ID | `channels/platforms/<p>/<p>-auth.provider.ts`、`<p>-publish.provider.ts`、`<p>-work.provider.ts`、`channels/accounts/credential.service.ts`、`channels/auth/auth.service.ts` | 全栈工程师 | T3.2、M1 | 真实账号发布 1 条成功；`works` 回查拿到平台 ID；token 过期能自动刷新 | 6 |
| T3.4 | 国际平台端到端（同上，走标准 OAuth） | 同上，另一平台目录；`channels/publish/consumers/media-finalize.consumer.ts`（媒体转码/上传分支） | 全栈工程师 | T3.2、M1 | 同 T3.3；视频上传与多段媒体上传均成功 | 6 |
| T3.5 | 状态机与定时发布验证：入队窗口、失败回滚、超时回收 | `channels/publish/scheduler/publish.scheduler.ts`、`tasks/publish-state.service.ts`、`tasks/publish-queue.service.ts`、`consumers/publish.consumer.ts` | 全栈工程师 | T3.3 | 三个可复现用例：①定时任务提前 1 分钟入队 ②入队失败回滚到 `WaitingForPublish` ③`Publishing` 超 30 分钟被回收为失败并可重试 | 3 |
| T3.6 | 平台错误映射与退避：限流、权限缺失、内容违规分类可读 | `channels/platforms/platforms.exception.ts`、`channels/utils/google-api-error.util.ts`、前端 `src/app/[lng]/tasks-history/` | 全栈工程师 | T3.3 | 触发平台限流时任务不丢、按退避重试；前端显示可读原因与"去处理"入口 | 2 |
| T3.7 | relay 依赖审计与降级路径确认 | `channels/relay/`、`channels/platforms/platforms.service.ts:150-155`、`account.relayAccountRef` | 架构师 | T0.2 | 书面确认首发两平台不触发 `RelayAccountException`；若有依赖，给出替代平台或明确能力缺口 | 1 |
| T3.8 | 发布前端联调：多平台勾选、按平台覆盖内容、发布记录详情 | `src/api/platforms/publish.api.ts`、`src/app/[lng]/draft-box/`、`src/app/[lng]/tasks-history/` | 全栈工程师 | T3.3、T3.4 | 一次提交发两平台成功；记录详情可见每平台状态与失败原因 | 2 |

### M4 计费与配额最小可用（约 17 人日）

| # | 任务 | 仓库落点 | 负责人 | 前置 | 验收标准 | 人日 |
| --- | --- | --- | --- | --- | --- | --- |
| T4.1 | 数据模型与仓储：额度账户、用量账本、套餐；账本唯一索引保证幂等 | 待新建 `libs/mongodb/src/schemas/quota.schema.ts`、`libs/mongodb/src/repositories/quota.repository.ts`，在 `libs/mongodb/src/index.ts` 导出 | 全栈工程师 | D2 | 100 并发扣减不超扣；同 `refType+refId` 重复写入只记一次 | 3 |
| T4.2 | 配额服务与守卫：`@Quota('publish')` 装饰器 + 守卫，在发布入口按 `items.length` 预占 | 待新建 `apps/aitoearn-server/src/core/quota/`（service/guard/decorator/controller/module），挂到 `channels/publish/flows/publish-flow.controller.ts`，在 `app.module.ts` 注册 | 全栈工程师 | T4.1 | 额度不足返回统一错误码（前端可识别）；失败发布自动返还；`x-api-key` 与 JWT 两条路径都受控 | 4 |
| T4.3 | AI 侧扣减与回滚：草稿生成与 Agent 会话按次扣减，经 `serverClient` + `internalToken` 回调 | `apps/aitoearn-ai/src/core/draft-generation/draft-generation.controller.ts`、`agent/agent.controller.ts`、`apps/aitoearn-ai/config/config.yaml#serverClient` | 全栈工程师 | T4.2 | 一次生成扣 1 次；生成失败（含队列失败）不扣；AI 服务不可回连 server 时有兜底记录待补扣 | 3 |
| T4.4 | 前端额度接入：把空壳字段接上真实接口，额度用尽禁用生成/发布 | `src/store/user/index.ts#fetchCreditsBalance`、`src/app/[lng]/ai-social/components/HomeChat/index.tsx:260`、`src/api/`（新增 billing） | 全栈工程师 | T4.2 | 额度变化后页面同步；额度不足时按钮禁用并给升级提示；不做假数据回退 | 2 |
| T4.5 | 后台发放与兑换码（不做支付网关） | `apps/aitoearn-server/src/core/quota/`（后台接口）、前端最小管理页 | 全栈工程师 | T4.1 | 运营发放后用户额度立即可见；兑换码一次有效、可作废 | 2 |
| T4.6 | 用量对账：按用户/按天汇总发布次数与 AI 消耗 | `libs/mongodb/src/schemas/ai-log.schema.ts`、`core/quota/`（汇总任务） | 全栈工程师 | T4.3 | 日汇总与账本明细可对齐；差异有日志可查 | 2 |

### M5 上线打磨（约 13 人日）

| # | 任务 | 仓库落点 | 负责人 | 前置 | 验收标准 | 人日 |
| --- | --- | --- | --- | --- | --- | --- |
| T5.1 | 可观测与告警：发布失败率、队列堆积、AI 失败率、401 突增 | `libs/aitoearn-queue/src/queue-metrics.service.ts`、`src/app/healthz/`、`libs/common` 日志 | 全栈工程师 | M3、M4 | 四类指标有看板与阈值告警；健康检查覆盖 server / ai / web | 3 |
| T5.2 | 压测与容量结论：发布并发、AI 队列、Mongo 连接 | `channels/publish/consumers/publish.consumer.ts`（concurrency）、`apps/aitoearn-ai/src/config.ts` | 架构师 + 全栈工程师 | M3 | 给出并发上限与瓶颈点；压测期间无任务丢失、无重复发布 | 3 |
| T5.3 | MCP 对外验证：`/api/unified/mcp` 与 `x-api-key` 全链路 | `core/unified-mcp/`、`channels/mcp/channels.mcp.controller.ts`、`content/content.mcp.controller.ts`、`core/api-key/api-key.service.ts` | 全栈工程师 | M2、M3 | 用 API Key 完成"列平台 → 建 flow → 查记录"三步；错误 Key 返回 401 | 2 |
| T5.4 | 合规与协议：隐私政策、服务条款、平台授权范围说明 | `src/app/[lng]/websit/privacy-policy/`、`terms-of-service/`、`data-protection-agreement/` | 产品原型师 + 架构师 | M2 | 三份文档与实际采集字段、scope 一致；中英双版本 | 3 |
| T5.5 | 上线演练：备份恢复 + 镜像回滚 + 灰度名单 | `scripts/restore-mongo.sh`、`docker-compose.yml`、发布手册 | 全栈工程师 | M1、M5.2 | 演练记录含耗时与决策点；回滚到上一版镜像后服务可用 | 2 |

---

## 5. 人日汇总

| 里程碑 | 人日 | 其中产品 | 其中架构 | 其中全栈 |
| --- | --- | --- | --- | --- |
| M0 决策与基线 | 10 | 5 | 5 | 0 |
| M1 部署底座 | 13 | 0 | 2 | 11 |
| M2 登录注册与多用户 | 23 | 2 | 2.5 | 18.5 |
| M3 首发双平台 | 24 | 1 | 4 | 19 |
| M4 计费与配额 | 17 | 0 | 1 | 16 |
| M5 上线打磨 | 13 | 2 | 2 | 9 |
| 小计 | **100** | **10** | **16.5** | **73.5** |
| 缓冲（15%，用于平台审核回退与联调返工） | 15 | — | — | — |
| **合计** | **≈115 人日** | | | |

并行说明：M3 与 M4 可在 M2 完成后并行推进；国内/国际两个平台可拆给两名全栈并行（T3.3 / T3.4 互不阻塞），这是压缩关键路径的主要手段。关键路径是 T0.2 → T3.2（平台审核）→ T3.3/T3.4，其余任务都可挂在它两侧。

---

## 6. 风险清单

| # | 风险 | 影响 | 缓解 |
| --- | --- | --- | --- |
| R1 | 平台资质审核周期不可控，且国内平台多要求企业主体与内容类目 | 直接卡住 M3，是最大不确定项 | M0 就把资质作为决策门；同时准备 2 个国内候选，任一通过即可开工；代码侧先做 Mock 账号演练链路 |
| R2 | 小红书无 auth provider（只有 `offline-qr` + `workLink` 校验），且依赖外部 `accessTokenUrl` | 自建环境下链路可能不完整 | 首发不选小红书；若业务强制，单列为独立评估项，不要塞进 M3 |
| R3 | relay 隐藏依赖：`relayAccountRef` 分支会把账号打成"需中转" | 部分账号能力不可用且报错含义模糊 | T3.7 显式审计；前端对 `RelayAccountException` 给明确提示，避免用户以为系统故障 |
| R4 | 平台与 AI 供应商限流外部不可控 | 高峰期任务堆积、失败率上升 | 队列削峰 + 退避重试 + 失败率告警；发布任务避免同一账号高频并发 |
| R5 | `auth.secret` 轮换或迁移导致全部 token 失效 | 切换期用户被强制登出 | 在 M2 一次切换、提前公告；切换窗口选低峰；保留旧 secret 校验的过渡期开关（仅短期） |
| R6 | 当前无任何配额上限，AI 与发布成本可被无限放大 | 直接成本失控 | M4 是上线前置项而非可选项；上线前先落"硬上限 + 全局限流"两道闸 |
| R7 | 发布状态机依赖时间窗口判定 | 漏入队、任务卡在 `Publishing` | T3.5 三用例必须实测；部署时统一 NTP，禁止宿主机时钟漂移 |
| R8 | 备份漏掉 `aitoearn_channel` 库 | 恢复后账号与凭据全丢 | T1.4 明确双库；恢复演练以"能查账号并发布"为验收 |
| R9 | Redis 无持久化时延迟任务丢失 | 定时发布静默丢失 | T1.5 开 AOF；队列堆积告警兜底 |
| R10 | `config-editor` 在线改配置 + 重启接口暴露在生产 | 误操作可让服务进入错误配置 | 生产默认关闭或加管理员二次确认；配置变更走发布流程 |
| R11 | 登录契约若改动会连带改前端 `src/api/auth/` 与三个表单组件 | 返工 | T2.1 严格沿用现有前端契约，先实现再加字段 |
| R12 | 跨境数据与用户授权范围合规（国际版） | 上架/审核风险 | T5.4 与 scope 最小化同步；授权说明写清用途与撤回方式 |

---

## 7. 需用户拍板的前置决策

| 编号 | 决策 | 选项 | 为什么必须现在定 | 建议默认 |
| --- | --- | --- | --- | --- |
| D1 | 首发 2 个平台具体是谁 | 国内：抖音 / 视频号 / B 站 / 小红书；国际：YouTube / TikTok / Instagram / X | 决定 M3 全部工作量与资质办理起点，是全盘关键路径 | 国内优先抖音（有完整 auth + publish + work provider），国际优先 YouTube（OAuth 与上传链路最完整）；小红书排除 |
| D2 | 计费口径 | 按点数（credit）vs 按次（发布/N 次生成）；免费额度；超额是拒绝还是降级 | 决定 M4 的数据模型与前端交互，晚定则 M4 返工 | 按点数、发布与生成分别定价、超额直接拒绝并提示升级 |
| D3 | 首版是否接支付 | 只做后台发放 + 兑换码 / 接微信支付宝 / 接 Stripe | 支付接入是独立工程量，会挤占 M3 资源 | 首版只做发放 + 兑换码，支付放下一阶段 |
| D4 | 部署形态 | 单机 Docker Compose / 云托管 K8s / 托管 Mongo+Redis | 决定 M1 的备份、扩容与告警做法 | 首发单机 Compose，但 Mongo 与对象存储用云托管，降低备份风险 |
| D5 | 域名与主体 | 自有域名 + 备案（国内）/ 国际域名；是否双环境双域名 | 影响 `redirectUri`、CORS 白名单、平台应用审核材料 | 一域名一环境，先国际域名跑通再补国内备案 |
| D6 | 多租户形态 | 单工作区单用户 / 单账号多成员子账号 | 影响 `userId` 之外的权限模型（当前代码只有 `userId`） | 首版单用户单工作区，团队协作放后续 |
| D7 | AI 供应商 | 沿用官方网关 vs 自备 OpenAI 兼容 | 决定 `apps/aitoearn-ai/config/config.yaml` 的 `ai.models` 配置与成本结构 | 自备 OpenAI 兼容网关 + 1 个备用供应商 |
| D8 | 登录方式 | 国内手机号 / 国际邮箱 / Google / 全部 | 决定 T2.2 短信与邮件通道投入 | 国内版手机号，国际版邮箱 + Google |
| D9 | 生产是否保留 `config-editor` | 保留 / 关闭 | 线上误操作风险与运维便利性的取舍 | 生产关闭，改配置走发布 |

---

## 8. 关键取舍记录（ADR 摘要）

| 决策 | 选择 | 放弃的方案 | 理由 |
| --- | --- | --- | --- |
| 账号体系 | 在 `libs/aitoearn-auth` 之外新增 `core/auth` 实现登录，守卫不动 | 直接替换守卫实现 | 守卫已同时承接 `internalToken`、API Key、JWT 三类身份，动它等于动全部 MCP 与内部调用；新增发 token 的入口成本最低 |
| 平台收敛 | 用 `config.yaml` 的 `status` 隐藏非首发平台 | 删掉 14 个适配器代码 | 隐藏是零风险可逆操作；删代码会让后续扩平台重新实现 |
| 配额扣减点 | 挂在 `publish/flows` 入口按 item 计费 | 挂在 consumer 里扣 | 入口能"预占 + 失败返还"，避免用户看到发布成功却扣费失败；`flowId` 天然幂等 |
| 计费范围 | 只做额度与账本 | 做完整订阅/发票/分账 | 分账属变现域，本期明确排除；额度足以控成本 |
| 备份 | 双库 dump 到对象存储 | 只依赖云盘快照 | 快照无法单表恢复，且跨库一致性差 |
| AI 能力 | 沿用现有 Agent，不替换 | 自研 Agent 框架 | 本期目标是打通闭环，替换 Agent 无收益且风险高 |
