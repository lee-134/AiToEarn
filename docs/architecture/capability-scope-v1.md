# 能力取舍清单 v1（沿用开源 / 自研 / 暂缓）

**对象**：AiToEarn 上游（yikart/AiToEarn，MIT）→ 我方内容生产与多平台分发产品
**结论口径**：每一域给出「沿用 / 自研 / 暂缓」+ 一句理由 + 粗估工作量 + 风险与外部依赖，末尾按优先级排序并给 MVP 边界。
**工作量单位为「人日」，是粗估区间，用于排优先级，不用于对外承诺。**

---

## 0. 总览

| # | 能力域 | 结论 | 粗估 | 优先级 |
|---|---|---|---|---|
| 1 | 部署与运维 | 沿用（自建镜像） | 5–8 + 持续 | P0 |
| 2 | 登录注册与多用户 | **自研** | 8–12 | P0 |
| 3 | 多平台授权与发布 | 沿用（逐平台验收） | 5–8 起步，每平台 +3–5 | P0 |
| 4 | 计费与配额 | **自研** | 8–12（最小可用） | P0 |
| 5 | 草稿与素材管理 | 沿用 + 小改造 | 3–5 | P1 |
| 6 | 批量草稿生成 | 沿用 + 计费钩子 | 5–8 | P1 |
| 7 | MCP 开放能力 | 沿用 + 治理 | 2–3 | P1 |
| 8 | AI 会话 Agent | 先沿用，中期评估替换 | 3–5 跑通 / 15–25 替换 | P2 |
| 9 | 变现 / 任务市场 | **暂缓**（概念有、代码无） | 最小闭环 20–30 | P2 |
| 10 | 浏览器互动插件 | **暂缓** | 30–60 + 长期维护 | P3 |

---

## 1. 判断依据（仓库实测）

- 后端是 Nx monorepo，只有两个可运行服务：`apps/aitoearn-server`（3002）与 `apps/aitoearn-ai`（3010）；[AGENTS.md](file:///workspace/AiToEarn-soj9jej2/project/aitoearn-backend/AGENTS.md) 里提到的 `payment`/`task`/`admin` 服务在仓库中不存在。
- 数据层是 MongoDB **副本集**（`docker-compose.yml` 用 keyfile 起 `rs0`），分 `aitoearn` 与 `aitoearn_channel` 两库；队列/事件基于 Redis（BullMQ + Redis Stream）。
- 平台适配器共 12 个 `available`（bilibili、facebook、kwai、instagram、linkedin、pinterest、rednote、threads、tiktok、twitter、wechat 视频号、youtube），抖音为 `hidden`（代码在、默认关闭），google-business `hidden`，微信服务号 `coming_soon`。见 [config.yaml](file:///workspace/AiToEarn-soj9jej2/project/aitoearn-backend/apps/aitoearn-server/config/config.yaml#L55-L219)。
- 前端 6 个业务页：`draft-box`、`ai-social`、`tasks-history`、`accounts`、`agent-assets`、`chat`，导航表见 [routerData.tsx](file:///workspace/AiToEarn-soj9jej2/project/aitoearn-web/src/app/layout/routerData.tsx#L27-L58)。
- 部署是「拉预构建镜像」模式（`aitoearn/*:latest`），不是源码构建；nginx CORS 白名单只放行 `*.aitoearn.ai` 与 localhost。

---

## 2. 逐域清单

### 2.1 部署与运维 —— 沿用（自建镜像）｜P0

**理由**：compose 已把 Mongo 副本集、Redis、S3 兼容存储（rustfs）、init、server、ai、web、nginx 编排好，改密钥与域名即可跑；自研没有收益。

**要动的地方**：
- 两份 [config.yaml](file:///workspace/AiToEarn-soj9jej2/project/aitoearn-backend/apps/aitoearn-server/config/config.yaml#L13-L15) 的 `auth.secret`、`auth.internalToken`、`aiClient.token` 必填（≥32 字符），`JWT_SECRET` 必须与 `auth.secret` 一致，否则 [init.mjs](file:///workspace/AiToEarn-soj9jej2/scripts/init.mjs#L15-L20) 直接抛错。
- nginx CORS 白名单必须加自己的域名，否则前端全挂。见 [nginx.conf](file:///workspace/AiToEarn-soj9jej2/nginx/nginx.conf#L31-L37)。
- 镜像改为自建流水线（当前 compose 依赖 Docker Hub 上游镜像，版本不可控）。
- 补：Mongo 定时备份、日志采集、健康检查告警、升级与回滚流程。

**风险/依赖**：Mongo 副本集是硬依赖（事务 + change stream），托管数据库必须支持副本集；对象存储要 S3 兼容并支持预签名直传。

**粗估**：5–8 人日（不含长期运维）。

---

### 2.2 登录注册与多用户 —— 自研｜P0（上线阻塞）

**理由**：后端只有 `user/mine`、`user/info/update` 这类「已登录后」接口（[user.service.ts](file:///workspace/AiToEarn-soj9jej2/project/aitoearn-backend/apps/aitoearn-server/src/core/user/user.service.ts#L18-L43)），**没有任何 login/register 控制器**；前端 [auth.api.ts](file:///workspace/AiToEarn-soj9jej2/project/aitoearn-web/src/api/auth/auth.api.ts#L1-L50) 却在调 `login/mail`、`login/mail/verify`、`login/phone`、`login/google` —— 这些接口在服务端不存在。当前能登录，靠的是 [init.mjs](file:///workspace/AiToEarn-soj9jej2/scripts/init.mjs#L50-L80) 造一个默认管理员 + 100 年有效期 JWT，通过 `AUTO_LOGIN_TOKEN` 注入前端，本质是**单用户演示模式**。

**自研范围**：
1. 邮箱验证码注册/登录（含发码限流、防刷、验证码存储走 Redis）。
2. OAuth（Google / 微信）与手机号登录——按目标市场二选一或全做。
3. JWT 签发/刷新/吊销；替换 `AUTO_LOGIN_TOKEN` 单用户旁路。
4. 多用户隔离：确认 `userId` 在素材、账号、发布记录、草稿任务、API Key 上全部强制过滤（现有 Service 基本都带 `userId`，需逐条回归）。
5. 团队/子账号（可选，MVP 后置）。

**风险/依赖**：邮件与短信服务商（SendGrid/阿里云短信）账号与模板审核；OAuth 需要各平台开发者资质；改成多用户后，`init.mjs` 的自动登录逻辑必须下线，否则是越权漏洞。

**粗估**：8–12 人日（不含短信/邮件商接入审批周期）。

---

### 2.3 多平台授权与发布 —— 沿用｜P0

**理由**：这是仓库最扎实的部分，自研等于重写。授权侧 [auth.service.ts](file:///workspace/AiToEarn-soj9jej2/project/aitoearn-backend/apps/aitoearn-server/src/core/channels/auth/auth.service.ts#L55-L97) 已支持 OAuth2 / 浏览器 / 插件 / 二维码四种授权形态，state 存 Redis 5 分钟过期；发布侧 [publish-flow.service.ts](file:///workspace/AiToEarn-soj9jej2/project/aitoearn-backend/apps/aitoearn-server/src/core/channels/publish/flows/publish-flow.service.ts#L55-L76) 做流程编排、账号归属校验、relay 分流，[publish-state.service.ts](file:///workspace/AiToEarn-soj9jej2/project/aitoearn-backend/apps/aitoearn-server/src/core/channels/publish/tasks/publish-state.service.ts#L49-L97) 是带条件更新的状态机（WaitingForPublish → Queued → Publishing → Published），配合 consumers（发布/回查/媒体落定）与 scheduler（定时发布）闭环。

**要动的地方**：
- 每平台单独验收：授权 → 发布 → 记录回查 → 失败重试，一个平台约 3–5 人日（含平台后台配置与回调联调）。
- 回调域名、短链服务 `channel.shortLink.baseUrl`、`appDomain` 必须换成自己的。
- `relay` 是上游的托管发布/上传通道（[relay-client.service.ts](file:///workspace/AiToEarn-soj9jej2/project/aitoearn-backend/apps/aitoearn-server/src/core/channels/relay/relay-client.service.ts#L19-L21)），不开通就必须自己有平台资质，二选一。

**风险/外部依赖（重点）**：
- **平台开放资质**：抖音/视频号/小红书/微博等服务商审核周期长，个人主体常拿不到发布权限；这是全项目最大的外部不确定性。
- **限流与配额**：各平台发布频次、视频大小、内容审核规则不同，平台侧拒绝会产生「发布成功但限流」的假成功。
- **合规**：平台 ToS 对自动化发布与多账号矩阵有明确限制，需法务确认；relay 方案本质是把授权交给第三方，用户数据出境风险要评估。
- 上游不接收外部 PR，所有适配改动只能留在自己 fork（与上游同步会产生冲突成本）。

**粗估**：底座 5–8 人日；每新增一个平台 +3–5 人日。

---

### 2.4 计费与配额 —— 自研｜P0

**理由**：仓库里**没有** billing/payment/quota 任何实现。`user` 表只有 `usedStorage`/`storage.total` 字段（[user.schema.ts](file:///workspace/AiToEarn-soj9jej2/project/aitoearn-backend/libs/mongodb/src/schemas/user.schema.ts#L138)），全仓库没有任何地方校验或扣减；草稿生成虽有 `pricing` 返回（`DraftGenerationPricingVo`），但只用于前端展示，不产生扣费。不补这层，模型调用成本完全裸露。

**自研最小范围**：
1. 用量事件表（模型调用、图片/视频生成、发布次数、存储）——埋点位置：`aitoearn-ai` 的生成入口 + `channels` 的发布入口。
2. 配额中间件：按套餐/账户余额在请求入口拦截，超限返回明确业务码。
3. 套餐与充值：MVP 可先「后台人工开通 + 到期时间」，不做在线支付。
4. 账单/用量查询页。

**风险/依赖**：模型供应商按 token/张/秒计费，单价会变；视频生成成本高，必须有单次上限与熔断，否则一次批量任务可能烧掉整天预算。

**粗估**：8–12 人日（不含支付渠道接入）。

---

### 2.5 草稿与素材管理 —— 沿用 + 小改造｜P1

**理由**：`core/content` 已有素材库（`material`/`media`/`material-group`）、视频自动截帧封面、S3 预签名上传与分组；前端 `draft-box` 已在用。属于「能直接用」的资产。

**要动的地方**：多用户权限回归、存储桶与 CDN 换自己的、素材容量统计接进配额（当前 `usedStorage` 没人写）。

**风险**：对象存储跨域与公网读策略配置错误会导致图片裂图；大文件上传要限流。

**粗估**：3–5 人日。

---

### 2.6 批量草稿生成 —— 沿用 + 计费钩子｜P1

**理由**：`draft-generation.service.ts` 约 1400 行，已含 planner（结构化产出 title/description/topics/imagePrompts/videoPrompt，见 [draft-generation-planner.service.ts](file:///workspace/AiToEarn-soj9jej2/project/aitoearn-ai/src/core/draft-generation/draft-generation-planner.service.ts#L14-L30)）、任务队列（低优先级并发 2）、consumer、记忆库、按平台的内容规格适配。批量下发（`taskIds[]`）是现成的。

**要动的地方**：把生成入口接进 2.4 的用量记账与配额；默认模型换成自建网关可用的；`config.ai.openai/gemini/anthropic.baseUrl` 当前默认指向 `https://aitoearn.ai/api/ai`（[config.yaml](file:///workspace/AiToEarn-soj9jej2/project/aitoearn-backend/apps/aitoearn-ai/config/config.yaml#L747-L773)），不改就是替上游付费。

**风险**：视频模型单价高、失败重试有放大效应（配置里有 `retry: 1`）；异步任务需可取消与超时回收。

**粗估**：5–8 人日。

---

### 2.7 MCP 开放能力 —— 沿用 + 治理｜P1

**理由**：`libs/nest-mcp` 同时支持 SSE 与 Streamable HTTP，`channels.mcp` 暴露发布流程/记录/分析/互动/作品校验，`unified-mcp` 聚合草稿生成，认证走 `x-api-key`（`ai_` 前缀 + SHA1 哈希入库，见 [api-key.service.ts](file:///workspace/AiToEarn-soj9jej2/project/aitoearn-backend/apps/aitoearn-server/src/core/api-key/api-key.service.ts#L16-L53)）。这是低成本高杠杆的分发渠道，砍掉可惜。

**要动的地方**：MCP 工具消费必须计入配额、加工具白名单与调用审计；`/api/unified/mcp` 的公网地址与鉴权头要和自己的域名对齐。

**风险**：API Key 是长期凭证，一旦泄露等于账号被接管（仅 SHA1 哈希存储，无过期/轮换）；开放工具面过大容易被刷量。

**粗估**：2–3 人日（治理层），不含对外文档。

---

### 2.8 AI 会话 Agent —— 先沿用，中期评估替换｜P2

**理由**：`core/agent` 基于 Claude Agent SDK **spawn 子进程**跑会话，配 SSE 流式、Redis PubSub 中断、任务超时调度与 skills 初始化（[agent.service.ts](file:///workspace/AiToEarn-soj9jej2/project/aitoearn-backend/apps/aitoearn-ai/src/core/agent/agent.service.ts#L37-L78)）。能力完整，但运维形态重（子进程 + 长连接 + 外部模型网关 `config.agent.baseUrl`），且是黑盒，难以做细粒度计费与审计。

**策略**：MVP 直接沿用，能跑通即用；等 2.4 的记账体系稳定后，再评估把「会话编排」换成自研（模型调用自有 SDK 直连），预计 15–25 人日。

**风险**：子进程在容器内的资源与并发控制；`config.agent.apiKey` 目前是占位值；上游 skills 目录标注 Proprietary，商用需法务确认，不能直接打包分发。

**粗估**：3–5 人日跑通；替换 15–25 人日。

---

### 2.9 变现 / 任务市场 —— 暂缓｜P2

**理由**：README 用 CPS/CPE/CPM 讲得很完整，但**代码里没有**任务、报名、结算、对账、提现任何实现；前端只有首页文案与 i18n 词条，没有对应页面路由。这是纯自研域，且强依赖资金与合规（分账、发票、税务、商家资质）。

**若要最小闭环**：任务发布 + 创作者报名 + 内容回链校验（`works` 里已有 `verifyOwnership` 可复用）+ 人工结算台账，20–30 人日，不含自动打款。

**风险**：涉及资金清结算需支付牌照或与持牌机构合作；平台对「有偿发帖」普遍有限制，存在封号与合规风险。**建议第一版产品先不做交易，只做工具。**

---

### 2.10 浏览器互动插件 —— 暂缓｜P3

**理由**：仓库只有前端占位与引导页（`components/Plugin/*`、`websit/plugin-guide`、多语言词条），**插件本体不在仓库**。服务端的 `engagement` 是走平台开放接口的 API 级互动，不依赖插件。插件要覆盖抖音/小红书这类无开放互动接口的平台，只能做 DOM 注入与模拟点击，维护成本极高且直接违反平台规则。

**建议**：MVP 用「API 级互动 + 评论聚合看板」替代；插件等产品验证后再立项。

**风险**：平台反自动化、账号封禁、浏览器扩展商店审核、每次平台改版都要修；这是长期负债而不是一次性投入。

**粗估**：若要自研 30–60 人日 + 持续维护。

---

## 3. 优先级排序（执行顺序）

1. **P0 部署与运维**：先把环境跑起来（填密钥、换域名、改 CORS、自建镜像），否则后面无法验收。
2. **P0 登录注册与多用户**：下掉单用户自动登录，否则不能对外。
3. **P0 多平台授权与发布**：先打通 1 个国内 + 1 个国际平台，验证「授权 → 发布 → 回查」闭环，再复制。
4. **P0 计费与配额（最小）**：在放量前拦住模型成本。
5. **P1 草稿与素材管理** → **P1 批量草稿生成**（接上配额）→ **P1 MCP 治理**。
6. **P2 AI 会话 Agent**（沿用跑通，替换后置）→ **P2 变现/任务市场**（先不碰交易）。
7. **P3 浏览器互动插件**。

排序逻辑：先「能上线」（部署 + 账号），再「能交付价值」（发布 + 创作），再「不亏钱」（计费），最后才是「差异化与变现」。

---

## 4. 第一版 MVP 能力边界

**做（Must）**
- 多用户账号体系：邮箱验证码登录 + JWT 刷新，彻底移除自动登录旁路；素材/账号/发布记录按 `userId` 强隔离。
- 平台发布：**只开 2 个平台**（建议 1 个国内 + 1 个国际，优先选开放接口成熟、审核快的），支持立即发布 + 定时发布 + 发布记录与失败重试。
- 内容生产：素材库（上传/分组/封面）+ 图文草稿单条生成；批量生成先限制单次条数（如 ≤5）并纳入配额。
- 用量与配额：模型调用记账、套餐额度拦截、后台人工开通；用量查询页。
- 部署：自建镜像 + 自有域名 + HTTPS + Mongo 备份 + 健康检查告警。
- MCP：仅暴露「发布 + 查记录 + 查平台」三个工具，接入配额与审计。

**不做（Not now）**
- 浏览器互动插件（含自动点赞/关注/评论回复）。
- 任务市场、CPS/CPE/CPM 结算、提现与分账。
- 自动注册裂变、邀请返佣、团队子账号。
- 在线支付与自助续费（先人工开通）。
- 视频生成全量放开（成本不可控，先灰度白名单）。
- Agent 会话替换（先沿用）。

**MVP 验收口径（一句话）**：一个新用户能自己注册登录 → 绑定 1 个平台账号 → 生成 1 条图文草稿 → 定时发布成功并能查到记录 → 用量在额度内被正确扣减。

---

## 5. 需要拍板的三件事

1. **平台选择**：首发做哪两个平台？取决于公司主体能拿到哪家开放平台资质（这是排期最大变量）。
2. **relay 用不用**：用上游 relay 能立刻绕开资质，但授权与内容数据过境；不用就要先跑平台审核。
3. **是否做交易**：确认第一版是否只做工具型产品（建议是），否则合规与资金链路会把上线时间拖垮。
