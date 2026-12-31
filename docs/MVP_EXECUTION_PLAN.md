# AiToEarn 首发 MVP 可执行计划

> 版本：v3（D2 锁定中国版 Relay；明确"Relay 只服务小红书"；补入 TikTok 开发者应用作为 M3 显式前置）
>
> 范围声明：本计划**不含**任务市场、结算、佣金分账、互动任务、打卡推广、浏览器插件本体。仓储内 `channels/engagement`、`channels/relay` 等模块仅作为现存代码被沿用或规避，不新做变现域功能。
>
> v3 变更：D2 锁定为 `https://aitoearn.cn/api` 并写入决策表；明确 Relay 仅服务小红书（`relay.platforms = ['xhs']`），TikTok 走本地 OAuth 且需团队自备开发者应用；新增 M0 `T0.5`（TikTok 开发者应用申请）并纳入 M3 关键路径；D3 保持外部待确认并标注其阻塞的 5 个计费验收点；人日 111（缓冲后 128）。

---

## 1. 范围边界

### 1.1 沿用开源（不改架构，只做收敛与验证）

| 能力 | 仓库落点 |
| --- | --- |
| 多平台授权 | `project/aitoearn-backend/apps/aitoearn-server/src/core/channels/auth/`、`channels/accounts/`、各平台 `<p>-auth.provider.ts` |
| 官方 Relay 中转 | `channels/relay/`（`relay-client.service.ts`、`relay-exception.filter.ts`、`relay-callback.controller.ts`、`relay-auth.exception.ts`、`relay-account.exception.ts`） |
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
| 平台级 Relay 开关 | 当前 Relay 是**全局开关**：一旦配置 `relay` 段，`auth.service.ts:432` 与 `:877` 会把**所有平台**的授权请求转发给官方服务 | 必须改为按平台白名单，让小红书走 Relay、TikTok 走本地 OAuth |

### 1.3 已定口径与待确认假设

**已定（锁定，变更需走正式变更流程）：**

| 项 | 结论 |
| --- | --- |
| 首发平台 | 小红书（`AccountType.RedNote` = `xhs`）+ TikTok |
| Relay 站点 | **中国版 `https://aitoearn.cn/api`**（D2 已锁定），Key 必须为中国版 Key，不得混用国际版 |
| Relay 服务边界 | **Relay 只服务小红书**：`relay.platforms` 白名单只放 `xhs`；TikTok 全程不经过 Relay |
| 小红书授权与发布 | 走官方 Relay 中转（本地 `rednote` 适配器无 auth，`publish()` 只解析 `workLink`，不自研） |
| TikTok 授权与发布 | 本地 OAuth + 本地发布（`platforms/tiktok/tiktok-*.provider.ts`），**需团队自行申请 TikTok 开发者应用**（`clientId`/`clientSecret`、scope 审核、回调域名登记） |

**外部待确认（不阻塞开工，阻塞指定验收）：**

| 编号 | 待确认项 | 阻塞的验收点 | 未确认时的处置 |
| --- | --- | --- | --- |
| D3 | 官方 Relay 的额度口径与超限报错（是否限次/限会员、返回的错误码与 HTTP 状态） | T0.4 定价定稿；T4.1 单价表；**T4.2 中"本地额度不足"与"Relay 侧超限"的错误码区分**；T4.5 额度换算；T5.2 Relay 限流结论 | 先只实现并验收"本地额度不足"分支；Relay 超限分支打 `TODO(D3)` 并标注"待验收"，不阻塞 M4 主体交付 |

**按建议默认值写入的假设（待确认，确认前不得据此开发成品）：**

| 项 | 假设内容 | 影响范围 |
| --- | --- | --- |
| 计费单位 | 按点数（credit）；发布与 AI 生成分别计价 | M4 数据模型与前端交互 |
| 超额行为 | 直接拒绝并提示升级，不做静默降级 | M4 守卫与错误码 |
| 免费额度 | 新用户注册即发放一笔免费点数（额度值待定） | M2 用户初始化、M4 发放 |
| 支付 | 首版不接支付网关，只做后台发放 + 兑换码 | M4 范围（不含对账开票） |

> 这四项若被推翻，M4 的 T4.1/T4.2/T4.4 需要返工，请在 M4 启动前确认（见第 7 节 D5、D6）。

---

## 2. 现状勘察结论（开发可直接落手的依据）

1. **鉴权结构是"一个守卫 + 两处注入"**：`libs/aitoearn-auth/src/aitoearn-auth.guard.ts` 支持三种身份——`internalToken`、`x-api-key`（sha1 哈希查 `api_key` 集合）、Bearer JWT。JWT 的 `TokenPayload` 只有 `id/mail/name/shopDomain/exp`（`aitoearn-auth.config.ts`），无会话、无刷新。注入点在 `apps/aitoearn-server/src/app.module.ts:41` 与 `apps/aitoearn-ai/src/app.module.ts:33`，都为 `getTokenInfo → getOpenUser(userId)`。**结论：加登录只需补发 token 的入口，守卫可不动。**
2. **前端登录界面与接口契约已经写好，后端是空的**：`src/api/auth/auth.api.ts` 已在调用 `login/mail`、`login/mail/verify`、`login/phone`、`login/phone/verify`、`login/google`，页面在 `src/app/[lng]/auth/login/`、弹窗在 `src/app/layout/LoginDialog/`。**结论：后端按契约实现即可，前端主要是补注册与找回密码。**
3. **多租户数据层已具备**：`account.schema.ts` 有 `userId`，`content/material.service.ts` 的增删查改均带 `userId` 过滤，`publish-record` 查询为 `listByFlowIdAndUserId`。**结论：多用户不需要改数据模型，要做的是越权自测与补漏。**
4. **首发平台可用性由 `config.yaml` 的 `status` 决定**：`PlatformStatus` 有 `available / hidden / unavailable / coming_soon`（`platforms.interface.ts:976`），`platforms.config.ts:59` 用 `isUnavailable` 过滤。**结论：只开 2 个平台 = 改配置，0 代码风险。**
5. **小红书在本地代码里"只能授权转发、不能真实发布"**（本轮新增结论）：
   - `platforms/rednote/rednote.module.ts` 注册的 integration **只有 `publish` 与 `work`，没有 `auth`**，所以不配 Relay 时授权请求会直接 `PlatformNotSupported`。
   - `rednote-publish.provider.ts#publish()` 并不调用小红书接口，只解析 `option.workLink` 并返回 `platformWorkId`；真正的发布动作必须由官方 Relay 侧完成。
   - `rednote.config.ts` 要求 `appKey` / `appSecret` / `accessTokenUrl` 均为非空字符串才允许 `status: available`，否则服务启动校验失败。
6. **Relay 是"请求级异常 + 全局过滤器"的实现，不是独立服务**（决定 M3 的改造方式）：
   - 授权：`auth.service.ts:432`（`getAuthSessionResult`）与 `:877`（`getBackendAuthIntegration`）在 `relayClientService.enabled` 为真时**无条件**抛 `RelayAuthException`，与平台无关。
   - `relay-exception.filter.ts` 捕获后把请求代理到 `${relay.serverUrl}${originalUrl}`：`buildForwardHeaders()`（`relay-exception.filter.ts:174-186`）**删除 `Authorization`、用 `relay.apiKey` 覆盖 `x-api-key`**，即所有用户共用一把 Relay Key。
   - 授权回调：过滤器生成一次性 ticket 存 Redis（30 分钟，`server-redis.service.ts:37-39`）拼到 `relay.callbackUrl`，官方服务 OAuth 完成后由浏览器 form POST 回 `/api/v2/channels/relay/callback?ticket=...`，`relay-callback.controller.ts` 用 ticket 换回本地 `userId` 并 `createRelayAccount`。
   - 发布：`publish-flow.service.ts:110-118` 若账号带 `relayAccountRef` 则抛 `RelayAccountException`，过滤器把整个请求转发给 Relay（URL 与 body 里的 accountId 替换为 `relayAccountRef`），并用 `replaceLocalUrls()` 把本地素材 URL 重新上传到 Relay 资产服务。
   - **关键：`publish-flow.service.ts:110-112` 存在"relay 账号与本地账号混发"直接报错 `ChannelPublishMixedRelayAndLocalAccounts = 15087` 的分支。**
7. **发布状态机的时间语义**：`publish/scheduler/publish.scheduler.ts` 每 30 秒扫一次 24 小时窗口入队，每分钟扫一次 `Publishing` 超 30 分钟的任务做超时校验；`publish.consumer.ts` 并发 10；状态含 `Queued(6)`、`PlatformScheduled(7)`、`WaitingForUserAction(8)`。
8. **计费唯一自然的扣减点是发布 flow 入口**：`CreatePublishFlowDto.items` 是数组（`publish-flow.dto.ts`），一次提交跨 N 个平台 → 按 item 计费、`flowId` 天然幂等。配额守卫挂在 controller 层，先于 service 抛 `RelayAccountException`，因此**转发到 Relay 的请求也能正常预占额度**。
9. **Relay 出错的对外表现是"服务不可用"**：`relay-client.service.ts` 把所有 Relay 失败统一包成 `RelayServerUnavailable = 19001`，原始错误码只进日志，前端无法区分"Relay 挂了"和"用户 token 过期"。
10. **备份必须做两个库**：主库 `aitoearn`、渠道库 `aitoearn_channel`（`apps/aitoearn-server/config/config.yaml`）。只备主库会丢渠道账号与凭据。
11. **配置里必须自填的密钥**：两处 `config.yaml` 的 `auth.secret`、`auth.internalToken`、`aiClient.token`（均 `min(32)`）；`auth.secret` 轮换会使已签发 token 全部失效。

---

## 3. 里程碑总览

| 里程碑 | 目标 | 关键产出 | 建议顺序 |
| --- | --- | --- | --- |
| M0 决策与基线 | 钉死平台口径与计费口径 | 平台/Relay 资质与站点确认、计费口径方案、登录与额度原型 | 1 |
| M1 部署底座 | 自有域名跑起来、可备份、**公网可达** | 自建镜像、nginx+CORS、密钥管理、Mongo 双库备份、公网回调链路 | 2 |
| M2 登录注册与多用户 | 拆掉 init 长 token | 后端 auth 模块、验证码通道、token 刷新/撤销、越权自测 | 3 |
| M3 首发双平台（**已重排**） | 小红书走中国版 Relay 打通、TikTok 走本地 OAuth 打通 | 平台级 Relay 开关（仅 xhs）、Relay 接入配置、TikTok 开发者应用凭证接入、两条授权链路、发布与回查、降级开关 | 4 |
| M4 计费与配额 | 成本可控 | 额度账本、扣减守卫、AI 侧扣减、后台发放 + 兑换码 | 5 |
| M5 上线打磨 | 能灰度、能回滚 | 可观测告警、压测结论、MCP 验证、合规页 | 6 |

依赖关系（M3 有**三个**硬前置，其中两个是外部门）：① T0.2 拿到中国版 Relay Key 且官方确认小红书可用 → 解锁 T3.3 起的 Relay 链路；② **T0.5 TikTok 开发者应用审核通过、`clientId`/`clientSecret` 到手、回调域名已登记 → 解锁 T3.7**（外部门，需最早启动）；③ T1.7 公网可达回调链路 → 解锁 T3.5。另有 T3.2 平台级 Relay 开关，是"TikTok 不被 Relay 接管"的代码前置。M2 是 M4 的前置；M3 收敛后的 flow 入口是 M4 的扣减点。

---

## 4. 里程碑任务清单

### M0 决策与基线（11 人日）

| # | 任务 | 仓库落点 | 负责人 | 前置 | 验收标准 | 人日 |
| --- | --- | --- | --- | --- | --- | --- |
| T0.1 | 架构基线确认：鉴权三入口、Relay 转发路径、发布链路、AI 链路、MCP 出口画成一张图 | `libs/aitoearn-auth/`、`core/channels/`（含 `relay/`）、`apps/aitoearn-ai/src/core/` | 架构师 | — | 产出 1 页架构图 + 落点清单，含 Relay 转发的两个触发点与"仅 xhs 走 Relay"的边界标注 | 2 |
| T0.2 | 中国版 Relay 开通与小红书可用性确认：申请 `https://aitoearn.cn/api` 的中国版 Key；书面确认小红书在**中国版**站点可完成授权与发布；确认 Key 有效期/续期方式 | `config.yaml` 的 `relay` 段 | 架构师 | D2 已锁定 | 中国版 Key 到手并入库（env）；有官方书面确认；记录 Key 归属、到期时间与站点（`aitoearn.cn`） | 2 |
| T0.5 | **TikTok 开发者应用申请（M3 外部门）**：开发者账号与主体材料、创建应用、申请 scope（`user.info.basic`、`user.info.profile`、`video.upload`、`video.publish`、`video.list`）、登记回调域名、跟踪审核 | TikTok 开发者后台；落点 `config.yaml` 的 `channel.tiktok`（`clientId`/`clientSecret`/`redirectUri`/`scopes`） | 产品原型师 + 架构师 | D1 已锁定 | `clientId`/`clientSecret` 到手并入库（env）；应用状态为可授权；后台登记的回调域名与 `channel.tiktok.redirectUri` **逐字符一致**并留档截图 | 2 |
| T0.3 | 登录 / 注册 / 找回密码 / 额度用尽 原型 | `src/app/[lng]/auth/login/`、`src/app/layout/LoginDialog/` | 产品原型师 | T0.2 | 可点击原型 + 中英文案，含错误态、频控提示、"小红书授权维护中"占位态 | 4 |
| T0.4 | 计费口径一页方案（按 1.3 假设细化）：点数换算、发布与生成各自单价、免费额度、超额拒绝的错误码 | 待新建 `docs/billing.md` | 架构师 | — | 输出扣减点、幂等键、错误码定义；确认或推翻 1.3 假设；**单价部分标注"待 D3 确认后定稿"** | 1 |

### M1 部署底座（15 人日）

| # | 任务 | 仓库落点 | 负责人 | 前置 | 验收标准 | 人日 |
| --- | --- | --- | --- | --- | --- | --- |
| T1.1 | 自建镜像：去掉 `pull_policy: always` 与官方镜像名，改自有 registry | `docker-compose.yml`、`scripts/build-docker.mjs`、`project/aitoearn-backend/Dockerfile`、`project/aitoearn-web/Dockerfile` | 全栈工程师 | T0.1 | 新机器从私仓拉镜像 `up -d` 全绿，`/_nhealth` 返回 200 | 2 |
| T1.2 | 自有域名与 CORS：改 `$cors_origin` 白名单、`server_name`、`/api` 前缀转发、`/oss/` 静态代理 | `nginx/nginx.conf` | 全栈工程师 | T1.1 | 白名单域 OPTIONS 204 且回显 ACAO；非白名单被拒；前端走 `/api/` 无跨域错误 | 2 |
| T1.3 | 配置与密钥基线：密钥走 env/secrets；平台 `redirectUri`、`cdnEndpoint`、`publicEndpoint`、`shortLink.baseUrl` 换自有域名 | 两处 `config.yaml`、`.gitignore` | 架构师 + 全栈工程师 | T1.2 | `git grep` 无明文密钥；`auth.secret`/`internalToken`/`aiClient.token` ≥32 且来自环境 | 2 |
| T1.4 | Mongo 双库备份与恢复演练 | 待新建 `scripts/backup-mongo.sh`、`scripts/restore-mongo.sh` | 全栈工程师 | T1.1 | 空实例恢复后 `user/mine`、账号列表（含 `relayAccountRef`）、发布记录均可查 | 3 |
| T1.5 | 运行时加固：Redis 开 AOF（BullMQ 延迟任务 + Relay ticket 都依赖 Redis）、容器资源限制 | `docker-compose.yml`、`libs/aitoearn-queue/` | 全栈工程师 | T1.1 | 强杀 Redis 容器重启后延迟任务不丢；Relay ticket 在 30 分钟窗口内可读 | 2 |
| T1.6 | 部署文档同步：环境变量、域名、备份、升级流程 | `DOCKER_DEPLOYMENT_CN.md`、`DOCKER_DEPLOYMENT_EN.md`、必要时三语 README | 全栈工程师 | T1.2–T1.5 | 干净机器可复现部署；`git diff --check` 通过 | 2 |
| T1.7 | **公网可达性验收（Relay 硬前置）**：自有域名 HTTPS 证书、`/api/v2/channels/relay/callback` 从公网可达、无反代拦截、form POST 能进 Nest | `nginx/nginx.conf`、`apps/aitoearn-server/src/main.ts`、`channels/relay/relay-callback.controller.ts` | 全栈工程师 | T1.2 | 从外网机器 `curl -X POST https://<domain>/api/v2/channels/relay/callback?ticket=xxx` 能进业务逻辑并返回预期错误码（不是 404/502）；证书链完整；无 IP 白名单阻挡 | 2 |

### M2 登录注册与多用户（23 人日）

| # | 任务 | 仓库落点 | 负责人 | 前置 | 验收标准 | 人日 |
| --- | --- | --- | --- | --- | --- | --- |
| T2.1 | 后端 auth 模块：按前端既有契约实现 `login/mail`、`login/mail/verify`、`login/phone`、`login/phone/verify`、`login/google`，返回 `{ token, userInfo }` | 待新建 `apps/aitoearn-server/src/core/auth/`，在 `app.module.ts` 注册 | 全栈工程师 | T2.3 | 五个接口可调通；验证码 TTL、一次性、频控生效；`user/mine` 用新 token 可读 | 4 |
| T2.2 | 验证码通道：国内短信 + 国际邮件（provider 抽象） | `core/auth/`（新增 provider 接口）、`libs/common/src/enums/auth-state.enum.ts` | 架构师 + 全栈工程师 | T0.1 | 国内手机号与国际邮箱各真实送达 1 条；密钥走环境变量 | 3.5 |
| T2.3 | Token 策略：短期 access + 刷新或可撤销会话；扩展 `TokenPayload` 与守卫校验 | `libs/aitoearn-auth/src/aitoearn-auth.config.ts`、`aitoearn-auth.guard.ts`、两处 `app.module.ts` | 架构师 + 全栈工程师 | T0.1 | 过期返回 401 且前端能刷新；登出后旧 token 立即失效；`internalToken`/API Key 行为不回归 | 3 |
| T2.4 | 注册与用户初始化：`popularizeCode` 逻辑下沉服务层；新用户默认 `status=OPEN`、默认 aiConfig、默认免费额度（按 1.3 假设） | `scripts/init.mjs`、`core/user/user.service.ts`、`libs/mongodb/src/repositories/user.repository.ts` | 全栈工程师 | T2.1 | 新用户注册后可完成一次草稿生成与一次 TikTok 发布 | 2 |
| T2.5 | 拆除 init 自动登录（四处联动） | `scripts/init.mjs`、`docker-compose.yml`、`src/app/[lng]/layout.tsx`、`src/app/layout/Providers.tsx`、`src/store/user/index.ts#appInit` | 全栈工程师 | T2.1 | 不设 `AUTO_LOGIN_TOKEN` 时进入登录页；除 `@Public` 外无匿名路径 | 2.5 |
| T2.6 | 前端登录/注册/找回密码 | `src/app/[lng]/auth/login/`（`EmailLoginForm.tsx`、`PhoneLoginForm.tsx`、`useCountdown.ts`）、`src/app/layout/LoginDialog/`、`src/store/login-dialog/`、`src/api/auth/auth.api.ts` | 产品原型师 + 全栈工程师 | T0.3、T2.1 | 手机号、邮箱、Google 按环境开关可用；失败态文案明确；移动端正常 | 4 |
| T2.7 | 多用户隔离自查：账号、素材、发布记录的 `userId` 过滤补漏 + 越权用例 | `core/channels/accounts/`、`core/content/material*.ts`、`core/publish-record/`、`channels/publish/records/` | 全栈工程师 | T2.1 | 3 条越权用例（账号/素材/发布记录）全部被拒；补单测 | 2 |
| T2.8 | 退出与账号安全：登出、解绑第三方渠道（含 Relay 账号解绑）、删除账号（软删） | `core/user/user.controller.ts`、`channels/accounts/accounts.controller.ts`、`src/store/user/index.ts` | 全栈工程师 | T2.3 | 登出清 token；解绑后账号不可用；软删用户所有接口返回未授权 | 2 |

### M3 首发双平台：小红书（中国版 Relay）+ TikTok（本地 OAuth）（32 人日，已重排）

> **服务边界（锁定）**：Relay **只服务小红书**。`relay.platforms` 白名单只放 `xhs`，TikTok 的授权、发布、回查全部走本地实现，不产生任何 Relay 请求。
>
> **重排原因**：小红书在本地适配器里没有 auth、也不能真实发布，必须走官方 Relay；而 Relay 在当前代码里是**全局开关**，一旦开启会把 TikTok 授权也一起转发。因此 M3 增加了一个"平台级开关"的代码改造任务，工期从 24 人日增至 32 人日。
>
> **三个硬前置**：① T0.2（中国版 Relay Key + 小红书可用性确认）；② **T0.5（TikTok 开发者应用审核通过，`clientId`/`clientSecret`/回调域名就绪）**；③ T1.7（公网可达回调链路）。

| # | 任务 | 仓库落点 | 负责人 | 前置 | 验收标准 | 人日 |
| --- | --- | --- | --- | --- | --- | --- |
| T3.1 | 平台收敛：仅 `rednote`、`tiktok` 为 `available`，其余改 `hidden`；确认小红书 `appKey/appSecret/accessTokenUrl` 非空（schema 要求）；确认 TikTok 凭证位已被 T0.5 填好 | 两处 `config.yaml` 的 `channel.<platform>.status`、`channels/platforms/platforms.controller.ts`、`src/app/[lng]/accounts/` | 全栈工程师 | T0.2、T0.5 | 前端只出现小红书与 TikTok；直接调 `publish/flows` 传其他平台返回明确错误码；服务启动配置校验通过（两平台的必填凭证均非空） | 1 |
| T3.2 | **平台级 Relay 开关（核心改造）**：`relay` 段新增可选 `platforms` 白名单，`auth.service.ts:432/:877` 改为"仅当当前平台命中白名单才抛 `RelayAuthException`"，其余平台走本地 provider | `apps/aitoearn-server/src/config.ts#relayConfigSchema`、`channels/relay/relay-client.service.ts`（新增 `enabledFor(platform)`）、`channels/auth/auth.service.ts:427-435`、`:872-895`、`channels/relay/relay-exception.filter.ts` | 架构师 + 全栈工程师 | T0.1 | `platforms: ['xhs']` 时小红书转发、TikTok 走本地 provider 且 `getAuthSessionResult` 正常轮询；`platforms` 未配置时行为与改造前一致（全量转发）保持兼容 | 4 |
| T3.3 | Relay 接入配置（**中国版锁定**）：`relay.serverUrl = https://aitoearn.cn/api`、中国版 `relay.apiKey`（env）、`relay.callbackUrl = https://<自有域名>/api/v2/channels/relay/callback`、`relay.platforms = ['xhs']` | `apps/aitoearn-server/config/config.yaml`、`docker-compose.yml`（env 注入）、`src/config.ts#relayConfigSchema` | 架构师 + 全栈工程师 | T1.7、T3.2、T0.2 | 四项全部走环境变量；**站点固定 cn，配置中不得出现 `aitoearn.ai`**；错配/错站点有明确报错与日志 | 3 |
| T3.4 | 站点与 Key 匹配冒烟（负向用例集） | 待新建 `scripts/relay-smoke.mjs`（或 e2e 用例） | 全栈工程师 | T3.3 | 4 条用例：cn Key+cn URL 通、**ai Key+cn URL 401**、**cn Key+ai URL 401**、错误 Key 401；结果写入验收记录 | 1 |
| T3.5 | 小红书授权链路验证：授权入口 → Relay 转发 → OAuth → 公网回调（ticket）→ 本地 `relayAccountRef` 落库 → 账号出现在列表与分组 | `channels/auth/auth.controller.ts`、`channels/relay/relay-exception.filter.ts:76-111`、`channels/relay/relay-callback.controller.ts`、`channels/accounts/account.service.ts#createRelayAccount`、`common/redis/server-redis.service.ts:37-46` | 全栈工程师 | T3.3、**T1.7（P3）** | 真实小红书账号授权成功；`account.relayAccountRef` 非空；ticket 一次性（重放返回 CSRF 错误）；超 30 分钟失效；回调来自公网域名而非 localhost | 3 |
| T3.6 | 小红书发布与回查：flow 提交 → `RelayAccountException` 转发 → 媒体 `replaceLocalUrls` 重新上传 → Relay 侧记录 → 本地回查 fallback | `channels/publish/flows/publish-flow.service.ts:100-120`、`channels/relay/relay-exception.filter.ts:145-172`、`channels/publish/records/publish-record-read.service.ts:270-335` | 全栈工程师 | T3.5 | 真实发布 1 条成功；本地能查到该记录并映射回本地 `accountId`；本地素材被替换为 Relay 可访问 URL（非 127.0.0.1/内网地址） | 4 |
| T3.7 | TikTok 本地 OAuth 端到端：`clientId`/`clientSecret`/`redirectUri` 接入 → 授权 → 账号落库 → 发布 → 作品回查（**全程不经过 Relay**） | `apps/aitoearn-server/config/config.yaml#channel.tiktok`、`docker-compose.yml`（凭证 env）、`channels/platforms/tiktok/tiktok-auth.provider.ts`、`tiktok-publish.provider.ts`、`tiktok-work.provider.ts`、`channels/accounts/credential.service.ts`、`channels/auth/auth.service.ts` | 全栈工程师 | **T0.5（应用审核通过 + 凭证到手）**、T3.2 | 真实 TikTok 账号授权并发布 1 条成功；回调域名与 TikTok 后台登记逐字符一致；token 过期能自动刷新；记录带平台作品 ID；服务日志中该链路**无任何 Relay 请求** | 5 |
| T3.8 | 混发限制与产品约束：`15087` 场景的产品策略（前端按 relay/本地分组提交，或后端自动拆两个 flow），并把限制写进接口文档 | `channels/publish/flows/publish-flow.service.ts:110-118`、`src/api/platforms/publish.api.ts`、`src/app/[lng]/draft-box/` | 全栈工程师 | T3.6、T3.7 | 用户同时勾选小红书与 TikTok 时不再报 15087，而是按策略拆单或提示；两条记录都可查 | 2 |
| T3.9 | 状态机与定时发布验证：入队窗口、失败回滚、超时回收（两条链路各跑一遍） | `publish/scheduler/publish.scheduler.ts`、`tasks/publish-state.service.ts`、`tasks/publish-queue.service.ts`、`consumers/publish.consumer.ts` | 全栈工程师 | T3.6、T3.7 | 三用例可复现：①提前 1 分钟入队 ②入队失败回滚 `WaitingForPublish` ③`Publishing` 超 30 分钟被回收；小红书与 TikTok 各验一次 | 3 |
| T3.10 | 错误映射：`RelayServerUnavailable(19001)`、`15087`、Relay 业务错误码透传、TikTok 平台错误分类 | `channels/relay/relay-client.service.ts`（补充错误码透传）、`channels/platforms/platforms.exception.ts`、`libs/common/src/i18n/messages.ts`、`src/app/[lng]/tasks-history/` | 全栈工程师 | T3.6 | 用户能看到"Relay 服务暂不可用"与"平台限流/权限不足"的区分；原始错误码进日志可查 | 2 |
| T3.11 | 降级与运维开关：Relay 故障时隐藏/禁用小红书入口、在途任务只失败不重试打爆、TikTok 不受影响；关闭开关后 xhs 自动 `hidden` | `config.yaml`、`channels/platforms/platforms.controller.ts`、`src/app/[lng]/accounts/accountCore.tsx` | 全栈工程师 | T3.10 | 模拟 Relay 下线（改错 `serverUrl`）：TikTok 授权与发布正常，小红书入口显示维护提示，无 5xx 雪崩；恢复后自动可用 | 2 |
| T3.12 | 发布前端联调：多平台勾选、按平台覆盖内容、发布记录详情（含小红书"跳转原帖"） | `src/api/platforms/publish.api.ts`、`src/app/[lng]/draft-box/`、`src/app/[lng]/tasks-history/` | 全栈工程师 | T3.6、T3.7 | 一次提交两平台（或按策略拆单）均成功；记录详情可见每平台状态与失败原因 | 2 |

#### 4.3.1 Relay 服务边界与 M3 显式前置（D2 锁定）

**边界（一句话）**：Relay 只承担小红书，TikTok 全部在本地完成；两者在配置、凭证、故障域上完全隔离。

| 维度 | 小红书 | TikTok |
| --- | --- | --- |
| 授权 | 经中国版 Relay 转发（`https://aitoearn.cn/api`） | 本地 OAuth（`tiktok-auth.provider.ts`） |
| 发布 | 经 Relay 转发（账号带 `relayAccountRef`） | 本地 provider 直连 TikTok API |
| 回查 | 本地无记录时 fallback 到 Relay | 本地 `work` provider |
| 凭证来源 | 官方 Relay Key（我们申请，全站共用一把） | **团队自行申请的 TikTok 开发者应用**：`clientId`/`clientSecret` |
| 故障影响 | 小红书不可用（走 T3.11 降级） | 不受 Relay 影响 |
| 是否进 `relay.platforms` | 是（`xhs`） | **否** |

**为什么不能让 Relay 代做 TikTok 授权**：① D2 已锁定中国版站点，TikTok 属国际平台，跨站点既不匹配也没经过官方确认；② 当前 Relay 是全局开关，转发时用同一把 Key 覆盖 `x-api-key` 并删除用户 `Authorization`（`relay-exception.filter.ts:174-186`），一旦接管 TikTok，TikTok 的授权与发布就完全依赖官方服务可用性。

**M3 的三个显式前置条件（缺一不可开工对应任务）：**

| 前置 | 内容 | 产出/凭证 | 阻塞 | 负责人 |
| --- | --- | --- | --- | --- |
| P1（T0.2） | 中国版 Relay Key 申请 + 小红书在 cn 站点可用性的书面确认 | `RELAY_API_KEY`（cn）、官方确认记录 | T3.3 起的全部 Relay 链路 | 架构师 |
| P2（T0.5） | **TikTok 开发者应用**：开发者账号与主体材料、创建应用、scope 审核（`user.info.basic`/`user.info.profile`/`video.upload`/`video.publish`/`video.list`）、**回调域名登记** | `TIKTOK_CLIENT_ID`、`TIKTOK_CLIENT_SECRET`、审核通过的应用、登记的回调域名 | T3.7（以及 T3.1 的凭证校验） | 产品原型师 + 架构师 |
| P3（T1.7） | 自有域名 HTTPS + 回调路径公网可达 | 可外网访问的 `https://<域名>/api/v2/channels/relay/callback` | T3.5 | 全栈工程师 |

> P2 是**纯外部审批**，审核周期不受我们控制，必须与 P1 同时启动，且早于任何 TikTok 联调；若审核被拒，只能改 scope 重提，T3.7 顺延，不影响小红书主线。

#### 4.3.2 Relay 接入要点（T3.3 的执行细则）

**1) 四个配置项（站点已锁定中国版）**

```yaml
relay:
  serverUrl: https://aitoearn.cn/api      # 已锁定中国版；本期不配置 aitoearn.ai
  apiKey: ''                              # 中国版 Key；与站点不匹配即 401
  callbackUrl: https://<自有域名>/api/v2/channels/relay/callback
  platforms:                              # 平台级白名单（T3.2 新增），只放小红书
    - xhs
```

- `serverUrl` 会与 `request.originalUrl` 直接字符串拼接（`relay-exception.filter.ts:64`、`:96`），因此**不能带尾斜杠**，且必须包含 `/api` 前缀。
- `apiKey` 通过 `x-api-key` 头下发给 Relay（`relay-exception.filter.ts:185`、`relay-client.service.ts:97`），**全站用户共用一把 Key**，转发时会删掉用户自己的 `Authorization`。
- `callbackUrl` 必须是**公网 HTTPS 且不带 query**（ticket 由代码追加），路径固定 `/api/v2/channels/relay/callback`。

**2) Key 与站点匹配（硬规则）**

| 组合 | 结果 |
| --- | --- |
| 中国版 Key + `aitoearn.cn` | 通 |
| 国际版 Key + `aitoearn.ai` | 通 |
| 中国版 Key + `aitoearn.ai`（或反之） | **401** |
| `serverUrl` 带尾斜杠 / 缺 `/api` | 拼接出错误 URL，表现为 404 或 19001 |

小红书属于国内平台，D2 已锁定使用**中国版** Relay（`aitoearn.cn` + 中国版 Key）。**本期不考虑国际版站点**：若后续要扩国际平台，需另做站点级改造（当前 `relay` 只有一组 `serverUrl`/`apiKey`，一个实例只能连一个站点），届时再评估。

**3) 公网可达性（最容易漏，且是 T1.7 的验收对象）**

- 自有域名必须能接收**外部发起的 form POST**，且不能被 WAF、IP 白名单、Basic Auth 拦掉——回调方是用户的浏览器，不是我们的服务器。
- nginx 的 `client_max_body_size`（当前 50m）要覆盖回调 body；`/api/` 前缀必须能转发到 `aitoearn-server:3002`（`nginx/nginx.conf`），且不要给该路径加缓存。
- Redis 必须可用：ticket 存活 30 分钟（`server-redis.service.ts:37`），Redis 重启或未开 AOF 会导致回调换取用户失败。

**4) 前端授权轮询同样走 Relay**

`getAuthSessionResult`（`auth.service.ts:427`）在启用 Relay 时也抛异常被转发，所以前端的授权结果轮询依赖 Relay 侧 session——这意味着 Relay 的可用性直接决定小红书授权体验，不能当作"只在提交时依赖"。

#### 4.3.3 验证路径（按顺序执行，每步留证据）

1. **配置生效**：启动日志确认 `relay.serverUrl` 为 `https://aitoearn.cn/api`、`platforms` 白名单只含 `xhs`。
2. **负向匹配**：4 条组合冒烟（T3.4）——cn Key+cn URL 通，其余三种（ai Key+cn、cn Key+ai、错误 Key）必须 401，而不是 19001 或超时。
3. **授权转发**：访问 `GET /api/v2/channels/accounts/auth/xhs?...` → 期望被代理到 Relay 并返回授权跳转，而不是本地 `PlatformNotSupported`。
4. **回调闭环**：完成小红书授权 → 浏览器被回跳到 `/api/v2/channels/relay/callback?ticket=...` → 本地账号出现且 `relayAccountRef` 非空；同一 ticket 重放应失败。
5. **媒体公网化**：提交带本地素材的 flow → 在 Relay 请求日志中确认素材 URL 已是 Relay 存储地址（不是内网/`localhost`）。
6. **发布与回查**：flow 提交成功 → `publish/records` 能查到该 flow 的记录 → 记录里 `accountId` 是本地 ID。
7. **定时发布**：`publishAt` 设为 2 分钟后 → 观察 Relay 侧状态变化与本地回查一致。
8. **TikTok 独立链路（前置 P2）**：同一实例上授权 TikTok → 走本地 provider，`getAuthSessionResult` 轮询返回本地 session；发布与回查成功；服务日志中该链路**零 Relay 请求**。
9. **故障注入**：把 `relay.serverUrl` 改错 → 小红书入口走降级提示（T3.11），TikTok 全链路仍可用；恢复配置后小红书自动恢复。

#### 4.3.4 依赖官方 Relay 的风险与降级方案

| 风险 | 表现 | 降级方案 |
| --- | --- | --- |
| Relay 侧不支持小红书（或只对特定套餐开放） | 授权直接失败或发布返回业务错误 | T0.2 在 M3 开工前书面确认；若确认不支持，**升级为决策项**（站点已锁 cn，不得私自换国际版），暂停 T3.3 之后的 Relay 任务 |
| Relay 契约漂移（官方改 `/v2/...` 路径或字段） | 转发 404 或字段校验失败，用户侧表现为 19001/参数错误 | 版本对齐写入部署检查单；T5.1 增加"每日 1 次 Relay 契约冒烟"（生成授权 URL + 查记录），失败即告警 |
| Relay 不可用 / 网络抖动 | 统一 `19001`，小红书全链路不可用 | T3.11 开关：小红书入口显示维护态，隐藏"授权"与"发布"按钮；在途任务标记失败可重试，不做无界重试；TikTok 完全不受影响 |
| 共享一把 Relay Key，额度/会员在 Relay 侧另有上限（D3 未知） | 用户被 Relay 侧限流或超额，但我们本地额度仍显示充足 | 把 Relay 业务错误码映射为"服务繁忙，请稍后重试"并上报；本地配额只做我们自己的成本控制；D3 回复后回填 T4.2 的错误码映射 |
| 我们的媒体存储对 Relay 不可达 | 转发时 `replaceLocalUrls` 上传失败或 Relay 拉不到素材，发布失败 | `cdnEndpoint` 必须公网 HTTPS；T3.6 验收明确检查替换后的 URL；NAT/内网部署时提前暴露对象存储 |
| 回调被网络策略拦截 | 授权完成后账号不落库，前端轮询超时 | T1.7 从外网实机验证；上线前把回调域名加入监控探活 |
| 单实例只能连一个 Relay 站点（cn 已锁定） | 若后续要上国际平台，无法复用同一实例 | 本期不做站点级改造；扩国际平台时按平台拆分 Relay 配置（独立实例或新增 `platforms → 站点` 映射），作为下一期设计项 |

#### 4.3.5 M3 工期与关键路径变化

| 项 | v1（平台待定） | v2（小红书 cn Relay + TikTok 本地） | 变化 |
| --- | --- | --- | --- |
| M3 人日 | 24 | 32 | +8（平台级开关 4、Relay 配置与冒烟 4、混发约束 2；抵消掉小红书开放平台资质与自研授权的工作量） |
| M0 人日 | 10 | 11 | +1：拆出 T0.5 TikTok 开发者应用申请与审核跟踪 |
| 新增代码改造 | 无 | T3.2 平台级 Relay 白名单（仅 `xhs`） | 原方案假设"改配置即可"，实际必须动 3 个文件 |
| 外部依赖 | 平台开放平台审核 | ① 中国版 Relay Key 与小红书可用性确认（P1）② **TikTok 开发者应用审核（P2）**③ Relay 契约稳定 | 依赖从"我们自己可控的申请"变成"别人的服务 + 另一条独立审批" |
| 关键路径 | T0.2 → T3.2(资质) → T3.3/T3.4 | **P1/T0.2 → T3.2 → T3.3 → T3.5 → T3.6**；TikTok 支线 **P2/T0.5 → T3.7** 与主线并行 | 双外部门并行，路径更宽但更不可控；TikTok 支线不再受 Relay 影响，是压缩工期的抓手 |
| 风险归属 | 技术侧 | 小红书侧转移到官方服务；TikTok 侧仍在我们自己的开发者资质 | 两个平台的失败域彼此独立，任一平台延期不阻塞另一个 |

关键路径说明（v2）：

1. **P1（T0.2）是小红书主线的唯一入口**：Key 未到、或官方未书面确认 cn 站点支持小红书，T3.3 之后全部停摆；因此 T0.2 必须在 M0 第一周就发起。
2. **P2（T0.5）是 TikTok 支线的唯一入口**：`clientId`/`clientSecret` 与回调域名审核通过后才能进入 T3.7；审核周期不受我们控制，**应与 P1 同时启动**，且回调域名必须等到 D8（域名）确定后才能提交，这两项要提前对齐。
3. **T3.2 是代码侧的关键节点**：未完成平台级白名单前，任何 `relay` 配置都会连带接管 TikTok 授权，所以 M3 顺序固定为 T3.2 → T3.3，不可并行。
4. **T3.8/T3.9/T3.12 是汇合点**：必须等 T3.6 与 T3.7 都完成，混发策略、状态机、前端联调才能一次验完。

排期建议：M3 一开始就让一名全栈并行做 T3.7（TikTok，纯本地，只受 P2 约束），架构师与另一名全栈推进 T3.2 → T3.3 → T3.5，T3.6 完成后再做 T3.8/T3.9/T3.12。若 P2 审核滞后，T3.7 顺延但**不要**用 Relay 兜底 TikTok（会破坏边界并让两平台同域故障）。

### M4 计费与配额最小可用（17 人日，按 1.3 假设）

> **D3 阻塞标记**：以下验收项依赖"官方 Relay 额度口径与超限报错"，D3 未回复前只能交付前半段，回填后补验——
> - T4.1：单价表定稿（可先做模型，价格档位标 `TODO(D3)`）
> - **T4.2：「本地额度不足」与「Relay 侧超限」的错误码区分**（先只验本地分支）
> - T4.5：兑换码点数换算
> - T5.2：Relay 限流/转发耗时结论

| # | 任务 | 仓库落点 | 负责人 | 前置 | 验收标准 | 人日 |
| --- | --- | --- | --- | --- | --- | --- |
| T4.1 | 数据模型与仓储：额度账户、用量账本、套餐；账本唯一索引保证幂等 | 待新建 `libs/mongodb/src/schemas/quota.schema.ts`、`libs/mongodb/src/repositories/quota.repository.ts`，在 `libs/mongodb/src/index.ts` 导出 | 全栈工程师 | 1.3 假设确认 | 100 并发扣减不超扣；同 `refType+refId` 重复写入只记一次；**单价档位标 `TODO(D3)`，不阻塞模型与索引验收** | 3 |
| T4.2 | 配额服务与守卫：`@Quota('publish')` + 守卫，在发布入口按 `items.length` 预占；**必须在 Relay 转发前完成预占**（守卫在 controller 层，早于 service 抛 `RelayAccountException`） | 待新建 `apps/aitoearn-server/src/core/quota/`，挂到 `channels/publish/flows/publish-flow.controller.ts`，在 `app.module.ts` 注册 | 全栈工程师 | T4.1、T3.6、假设 D5 | 本地额度不足返回统一错误码；失败发布自动返还；JWT 与 `x-api-key` 两条路径都受控；小红书（转发）与 TikTok（本地）都扣减正确；**Relay 侧超限的错误码映射待 D3，先标 `TODO(D3)` 并留分支** | 4 |
| T4.3 | AI 侧扣减与回滚：草稿生成与 Agent 会话按次扣减，经 `serverClient` + `internalToken` 回调 | `apps/aitoearn-ai/src/core/draft-generation/draft-generation.controller.ts`、`agent/agent.controller.ts`、`apps/aitoearn-ai/config/config.yaml#serverClient` | 全栈工程师 | T4.2 | 一次生成扣 1 次；生成失败（含队列失败）不扣；AI 无法回连时有待补扣记录 | 3 |
| T4.4 | 前端额度接入：接上真实接口，额度用尽禁用生成/发布 | `src/store/user/index.ts#fetchCreditsBalance`、`src/app/[lng]/ai-social/components/HomeChat/index.tsx:260`、`src/api/`（新增 billing） | 全栈工程师 | T4.2 | 额度变化页面同步；不足时按钮禁用并提示升级；无假数据回退 | 2 |
| T4.5 | 后台发放与兑换码（不接支付网关） | `apps/aitoearn-server/src/core/quota/`（后台接口）、前端最小管理页 | 全栈工程师 | T4.1 | 发放后额度立即可见；兑换码一次有效、可作废 | 2 |
| T4.6 | 用量对账：按用户/按天汇总发布次数与 AI 消耗 | `libs/mongodb/src/schemas/ai-log.schema.ts`、`core/quota/`（汇总任务） | 全栈工程师 | T4.3 | 日汇总与账本明细可对齐；差异有日志可查 | 2 |

### M5 上线打磨（13 人日）

| # | 任务 | 仓库落点 | 负责人 | 前置 | 验收标准 | 人日 |
| --- | --- | --- | --- | --- | --- | --- |
| T5.1 | 可观测与告警：发布失败率、队列堆积、AI 失败率、401 突增，**新增 Relay 契约日检与 19001 计数** | `libs/aitoearn-queue/src/queue-metrics.service.ts`、`src/app/healthz/`、`libs/common` 日志 | 全栈工程师 | M3、M4 | 五类指标有看板与阈值告警；Relay 探活失败 5 分钟内告警 | 3 |
| T5.2 | 压测与容量结论：发布并发、AI 队列、Mongo 连接、Relay 转发耗时 | `channels/publish/consumers/publish.consumer.ts`（concurrency）、`apps/aitoearn-ai/src/config.ts` | 架构师 + 全栈工程师 | M3 | 给出并发上限与瓶颈点；压测期间无任务丢失、无重复发布；记录 Relay 转发 P95 耗时 | 3 |
| T5.3 | MCP 对外验证：`/api/unified/mcp` 与 `x-api-key` 全链路 | `core/unified-mcp/`、`channels/mcp/channels.mcp.controller.ts`、`content/content.mcp.controller.ts`、`core/api-key/api-key.service.ts` | 全栈工程师 | M2、M3 | 用 API Key 完成"列平台 → 建 flow → 查记录"；错误 Key 401；小红书通过 MCP 也能发 | 2 |
| T5.4 | 合规与协议：隐私政策、服务条款、平台授权范围说明（含"授权经第三方中转服务完成"的披露） | `src/app/[lng]/websit/privacy-policy/`、`terms-of-service/`、`data-protection-agreement/` | 产品原型师 + 架构师 | M2 | 三份文档与采集字段、scope、Relay 数据流向一致；中英双版本 | 3 |
| T5.5 | 上线演练：备份恢复 + 镜像回滚 + Relay 降级开关演练 | `scripts/restore-mongo.sh`、`docker-compose.yml`、发布手册 | 全栈工程师 | M1、T5.2 | 演练记录含耗时与决策点；回滚后服务可用；Relay 降级开关切换 < 1 分钟 | 2 |

---

## 5. 人日汇总

| 里程碑 | 人日 | 其中产品 | 其中架构 | 其中全栈 |
| --- | --- | --- | --- | --- |
| M0 决策与基线 | 11 | 5 | 6 | 0 |
| M1 部署底座 | 15 | 0 | 1 | 14 |
| M2 登录注册与多用户 | 23 | 2 | 2 | 19 |
| M3 首发双平台（cn Relay + TikTok） | 32 | 0 | 2 | 30 |
| M4 计费与配额 | 17 | 0 | 1 | 16 |
| M5 上线打磨 | 13 | 2 | 2 | 9 |
| 小计 | **111** | **9** | **14** | **88** |
| 缓冲（15%，用于 Relay 联调与 TikTok 审核回退） | 17 | — | — | — |
| **合计** | **≈128 人日** | | | |

与 v1 对比：总计 100 → 111 人日（缓冲后 115 → 128）。增量来自 M1 +2（公网回调验收）、M3 +8（平台级开关、Relay 配置与冒烟、混发约束）、M0 +1（TikTok 开发者应用申请与审核跟踪）。

并行说明：M3 的两条支线（小红书 Relay / 本地 TikTok）可分别交给两名全栈，是压缩工期的唯一有效手段；关键路径为 P1(T0.2) → T3.2 → T3.3 → T3.5 → T3.6，TikTok 支线 P2(T0.5) → T3.7 独立并行。M4 需等 T3.2/T3.6 稳定后再定稿扣减点，避免 Relay 转发改变请求形态导致守卫位置返工；D3 未回复不影响 M4 主体，只影响其中 5 个验收点（T0.4 定价定稿、T4.1 单价档位、T4.2 超限错误码、T4.5 额度换算、T5.2 Relay 限流结论）。

---

## 6. 风险清单

| # | 风险 | 影响 | 缓解 |
| --- | --- | --- | --- |
| R1 | **官方确认小红书在 cn 站点不可用 / 不覆盖** | M3 小红书主线直接失效 | T0.2 在 M3 开工前书面确认；站点已锁 cn，出现此情况升级为决策项，不得私自改国际版；确认前不进入 T3.3 |
| R2 | **Relay 是全局开关**，直接配置会连带接管 TikTok 授权 | TikTok 授权行为不可控、双平台故障域合并 | T3.2 平台级白名单（仅 `xhs`）为 M3 前置；未改完不配置 `relay` 段 |
| R3 | **Key 与站点错配**（cn Key + ai URL 或反之） | 全部 Relay 调用 401，表现为授权失败、发布失败 | T3.4 四条负向用例纳入验收；配置检查单写明"站点与 Key 必须同源" |
| R4 | **回调地址不可公网达**（WAF/IP 白名单/证书问题） | 授权完成后账号不落库，用户反复授权 | T1.7 外网实机验收；上线前加入监控探活 |
| R5 | **全站共用一把 Relay Key**，Relay 侧另有额度/会员限制（**D3 未知**） | 用户被 Relay 侧限流，本地额度却显示充足，投诉难定位；且 T4.2 的"超限"分支无法验收 | 错误码区分与日志透传（T3.10）；D3 回复前 T4.2 只验本地分支并标 `TODO(D3)`；不把 Relay 额度当我们的额度 |
| R6 | Relay 契约版本漂移（`/v2/...` 路径或字段变更） | 转发 404/校验失败，表现为 19001 | 锁定版本；T5.1 每日契约冒烟 + 告警；升级前先在 staging 跑授权与发布 |
| R7 | `mixed relay + local accounts` 限制（错误码 15087） | 用户同时勾选小红书与 TikTok 直接报错 | T3.8 前端分组或后端拆单；接口文档明示 |
| R8 | 我们的素材存储对 Relay 不可达 | 转发时素材上传失败，发布失败 | `cdnEndpoint` 必须公网 HTTPS；T3.6 检查替换后 URL；内网部署提前暴露对象存储 |
| R9 | Relay 故障被统一包装成 19001，无法定位 | 排障时间变长，用户误以为是账号问题 | T3.10 透传 Relay 原始错误码到日志；前端文案区分"服务不可用"与"账号需重新授权" |
| R10 | Redis 未开 AOF 导致 Relay ticket 丢失 | 授权回调换不到用户，报 CSRF 错误 | T1.5 开 AOF；ticket TTL 30 分钟与 Redis 可用性纳入上线检查单 |
| R11 | 平台与 AI 供应商限流外部不可控 | 高峰期任务堆积、失败率上升 | 队列削峰 + 退避重试 + 失败率告警；同一账号避免高频并发 |
| R12 | `auth.secret` 轮换导致全部 token 失效 | 切换期用户被强制登出 | M2 一次性切换、提前公告；选低峰窗口 |
| R13 | 当前无任何配额上限，AI 与发布成本可被无限放大 | 成本失控 | M4 为上线前置项；上线前先落"本地硬上限"，不依赖 Relay 侧额度 |
| R14 | 发布状态机依赖时间窗口判定 | 漏入队、任务卡在 `Publishing` | T3.9 三用例对两条链路各实测一次；部署统一 NTP |
| R15 | 备份漏掉 `aitoearn_channel` 库 | 恢复后账号与凭据全丢 | T1.4 明确双库；恢复演练以"能查账号并发布"为验收 |
| R16 | `config-editor` 在线改配置 + 重启接口暴露生产（可直接改 `relay` 段） | 误操作可让 Relay 链路瞬间全挂 | 生产关闭或加管理员二次确认；Relay 配置变更走发布流程（决策 D4） |
| R17 | 登录契约若改动会连带改前端 `src/api/auth/` 与三个表单组件 | 返工 | T2.1 严格沿用现有前端契约 |
| R18 | 小红书授权经第三方中转，用户数据流向需披露 | 合规与信任风险 | T5.4 在隐私政策中说明"授权与发布经第三方中转服务完成" |
| R19 | **TikTok 开发者应用审核被拒或长期滞后**（P2） | T3.7 无法开工，首发平台只剩 1 个 | T0.5 与 P1 同时启动；scope 按最小集提交（先 `user.info.basic`/`video.upload`/`video.publish`）；准备"仅小红书先上线、TikTok 后补"的发布预案 |

---

## 7. 需用户拍板的前置决策

| 编号 | 决策 | 状态 | 选项与建议 |
| --- | --- | --- | --- |
| D1 | 首发平台 | **已锁定** | 小红书 + TikTok |
| D2 | Relay 站点 | **已锁定（不可变更）** | 中国版 `https://aitoearn.cn/api` + 中国版 Key。变更需走正式变更流程；涉及国际平台时另行设计多站点方案。仍需官方书面确认"小红书在该站点可完成授权与发布"（T0.2 的验收项，不改变已定的站点选择） |
| D3 | Relay 侧的额度口径与超限报错 | **外部待确认（不阻塞开工，阻塞 4 个验收点）** | 需明确：同一把 Key 下是否限次/限会员、超限返回什么错误码与 HTTP 状态。**阻塞：T0.4 定价定稿、T4.1 单价档位、T4.2"本地额度不足 vs Relay 超限"的错误码区分、T4.5 兑换码换算、T5.2 Relay 限流结论**。未回复前的处置：T4.2 只交付并验收本地分支，Relay 超限分支标 `TODO(D3)` 待回填 |
| D4 | 生产是否保留 `config-editor` | 待定 | 建议关闭（其重启接口可直接改坏 `relay` 段） |
| D5 | 计费口径 | **假设待确认**（已按建议默认值写入计划） | 当前假设：按点数；发布与生成分开计价；超额直接拒绝；新用户赠送免费额度。若改口径，M4 的 T4.1/T4.2/T4.4 需返工 |
| D6 | 首版是否接支付 | **假设待确认**（已按建议默认值写入计划） | 当前假设：不接支付网关，仅后台发放 + 兑换码。若接支付，需追加独立工程量并推迟上线 |
| D7 | 部署形态 | 待定 | 建议单机 Compose + 云托管 Mongo/对象存储；**对象存储必须是公网 HTTPS**（R8） |
| D8 | 域名与主体 | 待定 | 一域名一环境；回调域名一经平台/Relay 绑定不要频繁变更 |
| D9 | 多租户形态 | 待定 | 首版单用户单工作区（当前代码只有 `userId`） |
| D10 | AI 供应商 | 待定 | 建议自备 OpenAI 兼容网关 + 1 个备用 |
| D11 | 登录方式 | 待定 | 国内版手机号；国际版邮箱 + Google |

---

## 8. 关键取舍记录（ADR 摘要）

| 决策 | 选择 | 放弃的方案 | 理由 |
| --- | --- | --- | --- |
| 小红书授权与发布 | 走官方 Relay | 自研小红书授权与发布 | 本地 `rednote` 适配器没有 auth，`publish()` 只解析 `workLink` 不真正发布；自研等于从零做一套小红书发布，超出本期范围 |
| Relay 站点 | 锁定中国版 `aitoearn.cn` | 国际版 `aitoearn.ai` / 双站点并存 | 小红书是国内平台，D2 已锁定；当前 `relay` 只有一组 `serverUrl`/`apiKey`，单实例只能连一个站点，双站点需另做改造 |
| TikTok 接入方式 | 本地 OAuth + 自备开发者应用 | 也走 Relay 代授权 | Relay 在中国版站点，TikTok 属国际平台，跨站点未经验证；且 Relay 是全局开关，会让两平台共享同一故障域 |
| Relay 作用域 | 改造成平台级白名单（仅 `xhs`） | 保持全局开关（两平台都走 Relay） | 全局开关会把 TikTok 授权也转发，等于把 TikTok 也押在官方服务上；且 cn/ai Key 不通用，单站点难以同时服务两平台 |
| Relay 失败处理 | 降级开关 + 错误码透传 | 自动重试到成功 | Relay 是外部服务，无界重试会打爆并污染发布记录；失败即失败、可手工重试 |
| 混发（小红书 + TikTok） | 前端分组或后端拆两个 flow | 放开混发 | `publish-flow.service.ts` 已有 15087 硬限制，改它等于改转发语义（accountId 全量替换），风险高于收益 |
| 账号体系 | 新增 `core/auth`，守卫不动 | 替换守卫实现 | 守卫同时承接 `internalToken`、API Key、JWT 三类身份，动它会波及全部 MCP 与内部调用 |
| 配额扣减点 | 挂在 `publish/flows` 入口按 item 计费 | 在 consumer 里扣 | 入口能"预占 + 失败返还"，且守卫先于 Relay 转发，小红书与 TikTok 都能正确扣减 |
| 计费范围 | 只做额度与账本 | 做完整订阅/发票/分账 | 分账属变现域，本期明确排除；额度足以控成本 |
| 备份 | 双库 dump 到对象存储 | 只依赖云盘快照 | 快照无法单表恢复，跨库一致性差 |
| AI 能力 | 沿用现有 Agent，不替换 | 自研 Agent 框架 | 本期目标是打通闭环，替换 Agent 无收益且风险高 |
