# 变现域技术方案 v1（MVP 含变现）

> 口径：第一版 MVP 即包含变现闭环；此前「变现暂缓」作废。
> 范围：任务（发布/领取/提交/审核）、互动任务（浏览器插件）、佣金与分账结算、计费与配额、资金与合规边界。
> 性质：只读分析产出的设计方案，未修改仓库任何代码。目标功能面参照 `presentation/monetize-cn.png` 与本次截图（淘金广场 / 发布推广 / 我的任务 / 我的频道 / 每次可赚 ¥0.10 等）。

---

## 0. 结论先行

| 决策点 | 结论 | 一句话理由 |
| --- | --- | --- |
| 进程形态 | MVP 用「模块化单体」：新增 `libs/earn-db`、`libs/ledger`，业务挂在 `aitoearn-server`；账户与账本独立 Mongo 库 | 团队规模小，独立服务运维成本 > 收益；库与事务边界先切开，后续可平滑拆服务 |
| 账务内核 | 自建**复式记账 + 只追加分录**，不直接改 `user` 上的余额字段 | 分账、退款、对账、审计都要求可重放；余额只是投影 |
| 资金模式 | 商家**预付**预算，任务才能上线；平台不垫资、不做资金池 | 规避二清与垫资风险，是上线前置条件 |
| 收款/代付 | 不自建支付通道：充值走对公转账 + 后台确认（MVP），提现走持牌代付（1.1） | 自建资金池在国内属违规；支付能力必须外部化 |
| 互动任务 | 只走浏览器插件链路，不做服务端「点赞/评论」批量调用 | 主流平台不开放第三方对他人内容的点赞/评论权限 |
| 计费 | AI 积分与任务佣金**彻底分账**：`credit` 非货币、不可提现 | 混账会导致余额、提现、税务三处口径互相污染 |
| 奖励模型 | MVP 只支持固定单价（按篇 / 按次），CPM/CPE/CPS 先只做展示 | CPM/CPE 需要稳定高频数据采集 + 反作弊，MVP 阶段不具备结算可信度 |
| 与发布域的关系 | 复用 `publishRecord` 作为作品唯一事实源，不新建作品表 | 已有作品归属与链接核验能力，避免双事实源 |

关键取舍的影响：**MVP 不做自动打款、不做 CPM 自动结算、不做多级分销**。这三项是后续版本的主线，但都会显著抬高合规与对账成本。

---

## 1. 现状核对（设计的事实基础）

### 1.1 已具备、可直接复用

| 能力 | 位置 | 变现域用法 |
| --- | --- | --- |
| JWT + API Key 双通道鉴权（Key 走 sha1 摘要 + `lastUsedAt`） | [app.module.ts](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-backend/apps/aitoearn-server/src/app.module.ts#L41-L65) | 用户端接口鉴权；插件/第三方走 API Key |
| 多平台发布 Flow（一次请求生成多平台任务） | [publish-flow.controller.ts](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-backend/apps/aitoearn-server/src/core/channels/publish/flows/publish-flow.controller.ts#L13-L38) | 任务要求的「发布到指定平台」直接复用 |
| 发布记录事实源：`uniqueId = accountType + dataId`、`workLink`、`platformWorkId`、状态机 | [publish-record.schema.ts](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-backend/libs/mongodb/src/schemas/publish-record.schema.ts#L155-L237) | 提交作品的归属核验与去重 |
| 作品数据快照（播放/曝光/点赞/评论/收藏/分享等指标） | [channel-work-data-snapshot.schema.ts](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-backend/libs/channel-db/src/schemas/channel-work-data-snapshot.schema.ts#L19-L76) | CPM/CPE 的计量底座（需补调度） |
| 平台互动能力（like/comment/bookmark/follow，按账号凭证） | [engagement.service.ts](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-backend/apps/aitoearn-server/src/core/channels/engagement/engagement.service.ts#L102-L248) | 发布方自己作品的评论互动；不可用于「给他人作品点赞」结算 |
| 浏览器插件桥（`window.AIToEarnPlugin.proxyRequest`、抖音/小红书点赞评论收藏私信） | [store/plugin/index.ts](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-web/src/store/plugin/index.ts#L1-L40)、[plats/types.ts](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-web/src/store/plugin/plats/types.ts#L1-L80) | 互动任务的执行端 |
| Redis EventStream / Bull 队列 / Redlock / 事务装饰器 | `libs/aitoearn-queue`、`libs/redis`、`libs/redlock`、`libs/channel-db/src/decorators` | 结算事件、异步审核、领取并发控制 |
| Mongo 副本集（`mongodb-rs-init`，支持事务） | [docker-compose.yml](file:///workspace/AiToEarn-gtdn3p90/docker-compose.yml) | 记账与「冻结预算 + 生成领取单」需在同一事务 |
| 存储配额字段（`user.storage` / `usedStorage`） | [user.schema.ts](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-backend/libs/mongodb/src/schemas/user.schema.ts#L79-L147) | 配额展示可复用，不必新建 |

### 1.2 缺失、必须新建

| 缺口 | 证据 | 影响 |
| --- | --- | --- |
| 无钱包/余额/流水/提现任何模型 | `libs/mongodb/src/schemas/` 与 `libs/channel-db/src/schemas/` 全部 schema 中无资金相关字段 | 账务域整套新建 |
| 前端积分为空壳 | [store/user/index.ts](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-web/src/store/user/index.ts#L100-L112)：`fetchCreditsBalance` 只置 `initialized`，无接口 | 计费必须先落后端，否则「余额不足」无法约束生成 |
| 无作品数据的周期性采集 | 全仓 `@Cron` 只有发布调度、凭证健康检查、AI 任务轮询、资源清理；作品分析数据由 [works.controller.ts](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-backend/apps/aitoearn-server/src/core/channels/works/works.controller.ts#L105) 按需触发 | CPM 结算没有可信数据源，故 MVP 不做 CPM 自动结算 |
| 无用户注册/登录/实名 | `apps/aitoearn-server/src` 无登录/注册 controller，token 由外部签发 | 提现主体、KYC、发票抬头无载体 |
| 无任务广场/变现路由 | `src/app/[lng]/` 只有 accounts/ai-social/chat/draft-box/tasks-history 等 | 前端整块新建 |
| 无审核后台 | 无 admin 应用；后端 `AGENTS.md` 提到的 `payment:serve`/`task:serve`/`admin:serve` 脚本尚不存在 | 审核台需自建（可先做内部页面） |
| 枚举重复定义 | `libs/mongodb/src/enums` 的 `UserType = CREATOR｜BUSINESS_OWNER`，`libs/common/src/enums/user-type.enum.ts` 的 `UserType = user｜admin｜system`，且 `asset.schema.ts` 用的是后者 | 变现域角色判定必须只用前者，并在评审中标注清理项 |

### 1.3 命名冲突（必须提前定，否则后续返工）

- `publishRecord.taskId`（[:L35-38](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-backend/libs/mongodb/src/schemas/publish-record.schema.ts#L35-L38)）语义是**发布任务 ID**，不是变现任务 ID。
- `engagementTask` / `engagementSubTask` 已被 AI「评论回复」场景占用，且在 `libs/channel-db` 与 `libs/mongodb` 各有一份重复定义（[channel-db 版](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-backend/libs/channel-db/src/schemas/engagement-task.schema.ts)、[mongodb 版](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-backend/libs/mongodb/src/schemas/engagement.task.schema.ts)）。

**约定：变现域一律加 `earn` 前缀** —— 集合 `earnTask` / `earnClaim` / `earnSubmission` / `earnInteractionTask`；`publishRecord` 侧只新增 `earnTaskId`、`earnSubmissionId` 两个可选字段，不复用 `taskId`。

---

## 2. 服务边界

### 2.1 逻辑分层

```
用户端 Web / 浏览器插件 / Agent(MCP)
        │  /api/v1/earn/**            (JWT 或 API Key)
        ▼
┌─────────────────────────────────────────────────────┐
│ aitoearn-server (3002)                              │
│  ├─ earn/task      任务发布·领取·提交·审核           │
│  ├─ earn/interaction 互动任务下发·回执·抽检          │
│  ├─ earn/credit    积分额度预扣·结算·限额            │
│  ├─ earn/wallet    余额查询·提现申请·收款账户        │
│  └─ earn/admin     审核台·对账·人工打款标记          │
└───────┬───────────────────────┬─────────────────────┘
        │ 同进程（MVP）          │ HTTP + internalToken（可拆期）
        ▼                       ▼
┌──────────────────┐   ┌──────────────────────────────┐
│ libs/earn-db     │   │ libs/ledger  (账务内核)       │
│ DB aitoearn_earn │   │ DB aitoearn_ledger           │
│ 任务·领取·提交    │   │ 账户·分录·事务·结算·提现      │
└──────────────────┘   └──────────────────────────────┘
        │ 只读/只写事件
        ▼
┌─────────────────────────────────────────────────────┐
│ 既有域：channels(publish/analytics/engagement/accounts) │
│         content(草稿·素材) · user · assets            │
│         aitoearn-ai(生成·配额消耗点)                  │
└─────────────────────────────────────────────────────┘
```

### 2.2 为什么不是一开始就拆微服务

约束：团队 2 后端 + 1 前端量级；已有两进程（server/ai）+ Mongo/Redis/S3 四件套，运维面已经不小；账务域需要与任务域同事务（「扣预算 + 建领取单」）。

结论：MVP 同进程、不同库、不同 `libs`，模块间**只允许通过 service 接口与领域事件交互**，禁止跨模块直接读对方 repository。拆分触发条件写死为以下任意一条，达到即拆 `aitoearn-payment`（与 `AGENTS.md` 已预留的 `payment:serve` 对齐）：

1. 日结算单量 > 50 万条，或对账任务影响主服务 P99；
2. 需要独立合规审计（账本单独部署、单独权限）；
3. 需要独立扩缩（提现批量打款占满 CPU）。

### 2.3 数据库划分

| 库 | 内容 | 理由 |
| --- | --- | --- |
| `aitoearn`（既有） | user、publishRecord、content、asset | 不动 |
| `aitoearn_channel`（既有） | 渠道凭证、作品数据快照、AI 互动任务 | 不动，只读 |
| `aitoearn_earn`（新） | 变现任务、领取、提交、审核、互动任务与回执 | 高频写、状态机独立 |
| `aitoearn_ledger`（新） | 账本账户、分录、结算批次、提现单、发票单 | 只追加、独立备份、独立权限 |

分库而非分集合：账本的备份策略、保留期限、访问控制与业务库完全不同；且拆分时无需迁移。

---

## 3. 数据模型

### 3.1 通用约定

- 金额：`number` 整数，单位**最小货币单位**（人民币为分），字段名统一 `amountInCents` 之类显式后缀；`currency: 'CNY' | 'USD'`。禁止浮点、禁止在金额上做除法后落库。
- 比率：基点整数（`platformFeeBps: 1000` = 10%）。
- 时间：`Date`，所有「冻结到期」「领取超时」用绝对时间而非布尔标记，便于补算。
- 幂等：所有产生资金变动或状态推进的写接口都必须带 `idempotencyKey`，并在账务库建唯一索引。
- 索引：所有列表接口的排序键都必须有复合索引（`status + createdAt`），否则审核台会全表扫。

### 3.2 任务域集合（`aitoearn_earn`）

**earnTask（变现任务主表）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id / publisherId | string | 发布方用户 ID |
| taskKind | enum | `CONTENT`（内容任务）/ `INTERACTION`（互动任务）/ `OFFLINE`（到店打卡，后续） |
| title / description / requirements | string | 要求文案 |
| platforms | AccountType[] | 允许接单的平台 |
| rewardModel | enum | `PER_WORK` / `PER_ACTION`（MVP）；`CPM` / `CPE` / `CPS` 仅展示 |
| unitAmountInCents / currency | number/string | 单价 |
| budgetTotalInCents / budgetFrozenInCents | number | 预算与已冻结（**投影**，事实在账本） |
| quotaTotal / quotaClaimed / quotaApproved | number | 名额与进度 |
| perUserLimit | number | 单用户可接次数，默认 1 |
| claimTtlMinutes | number | 领取后未提交自动释放（默认 120） |
| startAt / endAt | Date | 任务窗口 |
| reviewPolicy | enum | `AUTO` / `MANUAL` / `SAMPLING` |
| status | enum | `DRAFT` / `PENDING_REVIEW` / `ACTIVE` / `PAUSED` / `EXHAUSTED` / `ENDED` / `CANCELED` |
| fundedAt | Date? | 预算到账时间，**未到账不得 ACTIVE** |
| policySnapshot | object | 下单时冻结的费率快照（`platformFeeBps` 等），保证历史可复算 |

关键索引：`{status, startAt}`、`{publisherId, createdAt desc}`、`{platforms:1, status:1, rewardModel:1}`（广场筛选）。

**earnClaim（领取单）**

| 字段 | 说明 |
| --- | --- |
| taskId / userId / accountId / platform | 领取主体 |
| status | `CLAIMED` / `SUBMITTED` / `APPROVED` / `REJECTED` / `EXPIRED` / `VOID` |
| expireAt | 超时释放时间 |
| submissionId? | 关联提交 |

唯一索引 `{taskId, userId}`（`perUserLimit=1` 时）；名额扣减用条件更新，不用分布式锁。

**earnSubmission（提交）**

| 字段 | 说明 |
| --- | --- |
| claimId / taskId / userId / accountId / platform | 归属 |
| submitKind | `PUBLISHED_WORK`（发布类）/ `INTERACTION_PROOF`（互动类） |
| platformWorkId / workUrl / publishRecordId? | 作品定位；优先用 `publishRecordId` |
| evidenceAssetIds | 截图/回执，复用 `AssetsModule` |
| verifyResult | `PASS` / `MISMATCH` / `UNREACHABLE`，含 `verifiedAt`、`verifier` |
| status | `PENDING` / `NEED_HUMAN` / `APPROVED` / `REJECTED` / `APPEALING` |
| reviewNote / reviewedBy / reviewedAt | 审核留痕 |
| metricsSnapshot | 提交时点数据（CPM 类后续用） |

唯一索引 `{platform, platformWorkId}`（同一作品不可重复结算）+ `{taskId, userId, status}` 部分索引。

**earnReviewLog（审核流水，只追加）**：`submissionId / action / fromStatus / toStatus / operator / reason / createdAt`。

### 3.3 互动任务集合

**earnInteractionTask**：`taskId / platform / targetWorkId / targetUrl / actionType(LIKE|COMMENT|FAVORITE|FOLLOW|DM) / commentTemplate / unitAmountInCents / quotaTotal / quotaDone / perAccountLimit / dedupeWindowHours / status`。

**earnInteractionLease（租约，防刷核心）**

| 字段 | 说明 |
| --- | --- |
| interactionTaskId / userId / accountId | 执行主体 |
| leaseToken | 服务端 HMAC 签发，一次性 |
| issuedAt / expiresAt | 默认 120s |
| consumedAt? | 消费后置位，重复回执直接拒绝 |

**earnInteractionReceipt（回执）**

| 字段 | 说明 |
| --- | --- |
| leaseId / interactionTaskId / userId / accountId / actionType | 归属 |
| result | `SUCCESS` / `FAILED` / `NEED_HUMAN` |
| dedupeHash | `sha1(taskId+userId+accountId+actionType+targetId+dayBucket)`，唯一索引 |
| screenshotAssetId / pluginVersion / clientTs / appearedAt | 证据与端侧时间 |
| ip / ua / deviceHash | 风控 |
| status | `ACCEPTED` / `PENDING_REVIEW` / `REJECTED_FRAUD` |

### 3.4 账务域集合（`aitoearn_ledger`）

**ledgerAccount（账户）**：`ownerType(USER|PLATFORM|TASK_BUDGET) / ownerId / currency / availableInCents / frozenInCents / pendingInCents / version`。`version` 用于乐观锁；余额**只能**由分录推导，任何直接改余额的代码视为缺陷。

**ledgerTransaction（事务头）**：`txnId / bizType / bizId / status(POSTED|REVERSED) / operator / reason / createdAt`。

**ledgerEntry（分录，不可变）**：`txnId / accountId / direction(DEBIT|CREDIT) / amountInCents / currency / balanceAfter / bizType / bizId / idempotencyKey`。唯一索引 `idempotencyKey`；每个 `txnId` 的借贷必须配平（由服务层断言 + 日终校验任务双重保障）。

**ledgerBizType 取值**：`TASK_PREPAY`（商家充值）、`BUDGET_FREEZE`（任务上线冻结）、`BUDGET_RELEASE`、`COMMISSION_ACCRUAL`（审核通过计提）、`COMMISSION_SETTLE`（冻结期满转可用）、`PLATFORM_FEE`、`TAX_WITHHOLD`、`REFUND`、`WITHDRAW_HOLD`、`WITHDRAW_PAID`、`WITHDRAW_FAILED`、`ADJUST`。

**settlementBatch / settlementItem**：批次 `periodStart/periodEnd/status(CALCULATED|CONFIRMED|PAID)/totals`；明细到 `submissionId`，含 `grossInCents / platformFeeInCents / taxInCents / netInCents`。

**withdrawalOrder**：`userId / amountInCents / channel(ALIPAY|BANK|WECHAT) / payoutAccountId / status(APPLIED|REVIEWING|APPROVED|PAYING|PAID|REJECTED|FAILED) / externalTransferId / idempotencyKey`。

**payoutAccount**：`ownerType(INDIVIDUAL|SOLE_PROPRIETOR|COMPANY) / name / idNoEnc / bankAccountEnc / alipayEnc / kycStatus`。敏感字段用 KMS 信封加密，仅存密文与指纹（末四位）。

**invoiceRequest**：`publisherId / amount / titleType / taxNo / status / externalInvoiceId`。

**commissionPolicy**：`platformFeeBps / withholdBps / settleDelayDays / effectiveFrom / effectiveTo`，版本化，任务下单时快照。

### 3.5 计费与配额集合

**creditAccount**：`userId / scope(GENERAL|SEEDANCE) / totalInUnits / usedInUnits / reservedInUnits / expiresAt`。`scope` 取值对齐前端已有 [credits.types.ts](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-web/src/api/_shared/credits.types.ts) 的 `general | seedance`。

**creditEntry**（只追加）：`accountId / direction / units / bizType(AI_GENERATE|REFUND|GRANT|EXPIRE) / bizId / idempotencyKey`。

**quotaPolicy**：`planCode / dailyGenerateLimit / monthlyGenerateLimit / maxConcurrentAgentTasks / storageBytes / priceInCents`，用于「免费额度 + 套餐」两种形态。

**idempotencyRecord**（也可直接落在 `ledgerEntry.idempotencyKey`，轻量场景不单开表）。

---

## 4. 状态机与核心时序

### 4.1 任务

```
DRAFT ──提交审核──> PENDING_REVIEW ──通过──> ACTIVE
                          │                    │├─名额耗尽/预算耗尽──> EXHAUSTED
                          └─驳回──> DRAFT       │├─发布方暂停──> PAUSED ──恢复──> ACTIVE
                                                │└─到期──> ENDED
CANCELED：仅 DRAFT/PENDING_REVIEW/PAUSED 可取消；ACTIVE 取消需先结清已通过提交
```

硬约束：`fundedAt` 为空 → 不允许 `ACTIVE`；`budgetFrozenInCents >= 预估剩余支出` → 才允许继续领单。

### 4.2 领取

```
CLAIMED ──提交──> SUBMITTED ──通过──> APPROVED ──计提入账──> 结算批
   │                  └──驳回──> REJECTED ──申诉──> SUBMITTED
   └─超时(claimTtl)/任务取消──> EXPIRED/VOID（释放名额）
```

### 4.3 提交

```
PENDING ──自动核验通过 + reviewPolicy=AUTO──> APPROVED
   ├──需要人工──> NEED_HUMAN ──> APPROVED / REJECTED
   └──核验失败──> REJECTED（reason 可直接展示给创作者）
```

### 4.4 主时序（发布 → 领取 → 提交 → 审核 → 入账）

```
商家            变现域                          账务域                  既有渠道域
 │  创建任务草稿  │                              │                        │
 │──────────────>│ DRAFT                        │                        │
 │  充值/对公转账 │                              │                        │
 │──────────────>│ 记 TASK_PREPAY ─────────────>│ publisher_deposit +100 │
 │  上线任务      │                              │                        │
 │──────────────>│ ACTIVE + BUDGET_FREEZE ─────>│ frozen +50             │
 │               │                              │                        │
创作者          │ 领单（条件更新扣名额）        │                        │
 │──────────────>│ CLAIMED                      │                        │
 │  发布作品      │──────────────────────────────┼───────────────────────>│ publishRecord
 │  提交作品链接  │                              │                        │
 │──────────────>│ 核验归属(uniqueId/uid)       │                        │
 │               │ NEED_HUMAN → 后台审核         │                        │
 │               │ APPROVED + COMMISSION_ACCRUAL>│ creator_pending +4.5  │
 │               │                              │ platform_fee +0.5     │
 │               │ T+7 日终 COMMISSION_SETTLE ──>│ pending→available     │
 │  申请提现      │ WITHDRAW_HOLD ───────────────>│ available -4.5        │
 │               │ 代付回调 WITHDRAW_PAID ──────>│ 关闭冻结              │
```

---

## 5. 接口契约

### 5.1 统一约定（沿用仓库既有规范）

- 路由：controller 注释写 `@Controller({ path: '/earn/tasks', version: '1' })`，服务内路径为 `/v1/earn/**`；对外经 nginx 暴露为 `/api/v1/earn/**`（nginx `location /api/` 会剥掉 `/api` 前缀，见 [nginx.conf](file:///workspace/AiToEarn-gtdn3p90/nginx/nginx.conf#L91-L94)；既有渠道域同理由 `/v2/channels/**` 暴露为 `/api/v2/channels/**`）。
- 全部用 `createZodDto` 定义 DTO、`createPaginationVo` 定义分页 VO、`@ApiDoc` 注解，错误统一 `AppException + ResponseCode`。
- 用户端接口 `@GetToken()`；插件/第三方用 API Key（既有 `apiKey` 通道）；服务间调用用 `auth.internalToken`。
- 金额字段命名 `*InCents`；响应同时返回 `currency`，前端用 `appCurrencySymbol` 展示（不得硬编码 `¥`）。
- 写接口必须带 `Idempotency-Key` 请求头，服务端 24h 去重。

### 5.2 发布方（商家 / BUSINESS_OWNER）

| 方法 | 路径 | 说明 | 关键约束 |
| --- | --- | --- | --- |
| POST | `/v1/earn/publisher/tasks` | 创建任务草稿 | 单价 × 名额 = 预算，超出上限（可配置）拒绝 |
| PATCH | `/v1/earn/publisher/tasks/:id` | 编辑（仅 DRAFT） | |
| POST | `/v1/earn/publisher/tasks/:id/fund` | 创建充值单 | 返回对公转账信息；不接在线支付 |
| POST | `/v1/earn/publisher/tasks/:id/submit-review` | 提交平台审核 | 内容合规检查（极限词/类目） |
| POST | `/v1/earn/publisher/tasks/:id/activate` | 上线 | `fundedAt` 非空 + 审核通过 |
| POST | `/v1/earn/publisher/tasks/:id/pause` `resume` `cancel` | 状态操作 | 取消需结清 |
| GET | `/v1/earn/publisher/tasks` | 我发布的任务 | 分页；与广场列表分路径，避免 `:id` 路由冲突 |
| GET | `/v1/earn/publisher/tasks/:id/stats` | 发布效果 | 领取/提交/通过/消耗预算 |

### 5.3 接单方（创作者 / CREATOR）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/earn/tasks` | 广场列表：平台、奖励类型、排序、只看可接 |
| GET | `/v1/earn/tasks/:id` | 详情 + 我可接次数 |
| POST | `/v1/earn/tasks/:id/claims` | 领单（幂等键必填），返回 `claimId` 与 `expireAt` |
| GET | `/v1/earn/claims/mine` | 我的任务（进行中/已提交/已结算） |
| POST | `/v1/earn/claims/:id/submit` | 提交作品：`{submitKind, workUrl?, publishRecordId?, evidenceAssetIds[]}` |
| POST | `/v1/earn/submissions/:id/appeal` | 申诉 |

### 5.4 互动任务

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/earn/interactions/next` | 拉取下一条可执行互动任务，返回 `{leaseToken, expiresAt, platform, targetUrl, actionType, commentTemplate?}` |
| POST | `/v1/earn/interactions/:id/receipt` | 回执：`{leaseToken, result, screenshotAssetId, pluginVersion, clientTs, appearedAt}`；重复 lease 直接 409 |
| GET | `/v1/earn/interactions/mine` | 我的互动记录与收益 |

插件侧（前端）：新增 `src/store/plugin/earn/*`，在既有 `proxyRequest` 与 `plats/douyin`、`plats/xhs` 交互能力之上编排「拉任务 → 打开目标页 → 执行动作 → 截图上传 → 回执」。回执必须带服务端签发的 lease，插件不能自造。

### 5.5 钱包与结算

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/earn/wallet` | `{available, frozen, pending, currency}`（替换前端 stub） |
| GET | `/v1/earn/wallet/entries` | 分录分页（业务类型 + 时间倒序） |
| GET/POST | `/v1/earn/payout-accounts` | 收款账户（加密存储，返回掩码） |
| POST | `/v1/earn/withdrawals` | 提现申请：金额、账户；校验最低额/单笔上限/风控状态 |
| GET | `/v1/earn/withdrawals` | 提现记录 |
| GET | `/v1/earn/settlements` | 结算批次与明细 |

### 5.6 后台（`/v1/admin/earn/**`，仅内部角色）

`GET /tasks?status=PENDING_REVIEW`、`POST /tasks/:id/review`、`POST /submissions/:id/review`、`POST /withdrawals/:id/approve|mark-paid|reject`、`GET /reconciliation/daily?date=`、`POST /adjustments`（人工调账，必须双人复核字段）。

### 5.7 计费与配额

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/earn/credits/balance` | `{general:{total,used,reserved}, seedance:{...}, expiresAt}` |
| GET | `/v1/earn/credits/entries` | 积分流水 |
| POST | `/v1/earn/credits/reserve` `commit` `release` | 内部接口（internalToken），供 `aitoearn-ai` 预扣/结算 |

### 5.8 错误码（新增到 `ResponseCode`）

`EarnTaskNotFound`、`EarnTaskNotActive`、`EarnBudgetInsufficient`、`EarnQuotaExhausted`、`EarnClaimLimitReached`、`EarnClaimExpired`、`EarnWorkAlreadyUsed`、`EarnWorkOwnerMismatch`、`EarnSubmissionNotReviewable`、`EarnWithdrawBelowMinimum`、`EarnWithdrawRiskHold`、`EarnInsufficientBalance`、`EarnCreditInsufficient`、`EarnIdempotencyConflict`。

---

## 6. 与既有域的集成点

### 6.1 发布域（最关键）

- 复用 `POST /v2/channels/publish/flows` 作为「任务指定内容发布」的执行器；任务域只在 `publishRecord` 上打 `earnTaskId` / `earnSubmissionId` 关联字段（[schema L27-50](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-backend/libs/mongodb/src/schemas/publish-record.schema.ts#L27-L50) 已有 `userId/flowId/taskId/materialId`）。
- 核验算法（`EarnSubmissionVerifier`）：
  1. 由 `workUrl` 解析出 `platform + platformWorkId`（平台适配层已具备解析能力）；
  2. 用 `uniqueId = ${accountType}_${dataId}` 精确查 `publishRecord`；
  3. 校验 `publishRecord.userId === claim.userId` 且 `accountId === claim.accountId` → 否则 `EarnWorkOwnerMismatch`（防盗用他人作品结算）；
  4. 走到平台侧拉作品详情核对作者 uid（`works`/`analytics` provider）→ 二次确认，避免伪造本地记录；
  5. `uniqueId` 已存在于其他 submission → `EarnWorkAlreadyUsed`。
- 不允许「先发布后领单」绕开名额：提交时必须存在有效 `CLAIMED` 领取单。

### 6.2 内容域

任务可绑定草稿箱 `materialGroupId`（商家提供素材，创作者一键取用），复用 `content` 模块的素材与草稿能力；素材使用次数已有 `increaseMaterialUseCount` 逻辑（[publish-record.service.ts](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-backend/apps/aitoearn-server/src/core/publish-record/publish-record.service.ts#L56-L60)）。

### 6.3 账号与「我的频道」

- 复用 `AccountRepository` / `AccountType`；接单时的 `accountId` 必须是该用户名下已完成授权的账号。
- **relay 账号限制**：`account.relayAccountRef` 存在时会抛 `RelayAccountException`（见 [engagement.service.ts L299-318](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-backend/apps/aitoearn-server/src/core/channels/engagement/engagement.service.ts#L299-L318)），这类账号拿不到平台分析数据。策略：relay 账号可接「按篇固定价」任务（仅需作品链接核验），**不可接 CPM/CPE 类**。

### 6.4 数据统计域

- 复用 `analytics.service.fetchWorkAnalytics` 与 `channelWorkDataSnapshot`，但需**新增周期采集任务**（当前只有按需触发，见 §1.2）。CPM 结算口径：
  - 只认我方采集快照的**增量**（`max(snapshot) - baseline`），不认截图；
  - 每条提交限 7 天窗口、单日增量上限、异常陡增（1 小时内涨幅 > 阈值）转人工；
  - 快照少于 2 条不结算（无法算增量）。
- 虽然 MVP 不结算 CPM，采集仍要尽早开启：**没有历史快照，后续 CPM 上线首月无法结算**，这是排期上的隐性依赖，必须进 MVP。

### 6.5 互动域

- 服务端 `EngagementService`（like/comment/bookmark/follow）只用于「发布方对自己作品的评论运营」，不得作为互动任务执行通道（平台权限仅限自有内容）。
- 互动任务 100% 走插件；插件端已有抖音/小红书点赞、评论、收藏、私信能力与 `proxyRequest` 透传，新增的只是「租约 + 回执 + 抽检」。
- 风险必须在产品文案与 ToS 中写明：自动化互动可能触发平台风控（限流/封号），平台不承诺账号安全。

### 6.6 用户体系

- 复用 JWT（`getTokenInfo` 校验 `status === OPEN` 且未删除）与 API Key 双通道。
- 角色判定**只用** `libs/mongodb` 的 `UserType = CREATOR | BUSINESS_OWNER`；新用户默认 CREATOR，首次「发布任务」时引导升级为 BUSINESS_OWNER（需要资质）。
- 变现域另建 `earnProfile`：`userId / roles[] / kycStatus(NONE|PENDING|VERIFIED|REJECTED) / realNameEnc / idNoEnc / payoutAccountId / riskLevel / bannedUntil`。**同一用户可以同时是商家与创作者**，不要用单一 userType 卡死。
- 前置依赖：注册/登录/实名在仓库中缺失（§1.2），需与「用户体系自研」任务合并排期，KYC 是提现的硬门槛。

### 6.7 事件与队列

- 复用 `@yikart/redis` 的 `EventStream / EventTopic`（`publish-record.service.ts` 已用 `@OnEventStream`）。
- 新增事件：`earn.submission.approved`、`earn.settlement.due`、`earn.withdrawal.paid`、`earn.risk.flagged`。
- Bull 队列：`earn-verify`（作品核验/数据拉取）、`earn-settlement`（批量计提）、`earn-payout`（批量代付）。

### 6.8 配置

在 [config.ts](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-backend/apps/aitoearn-server/src/config.ts) 的 `appConfigSchema` 增加 `earn` 段（`platformFeeBps`、`settleDelayDays`、`withdrawMinInCents`、`withdrawDailyLimitInCents`、`claimTtlMinutes`、`taskBudgetMaxInCents`、`kycRequired`、`interactionEnabled`），运行时热更新走 `config-editor`，不要把费率写进代码常量。

### 6.9 前端

- 新路由 `src/app/[lng]/earn/`：`page.tsx`（赚钱广场）、`tasks/[id]`、`mine`、`wallet`、`publish`（发布任务）。
- 新 API 模块 `src/api/earn/earn.task.api.ts|earn.task.types.ts|earn.wallet.api.ts`。
- 侧边栏入口参照截图（赚钱/内容生成/草稿生成/打卡/评论搜索/数据统计/热门内容）。
- 必须改动：`src/store/user/index.ts` 的 `creditsBalance` 系列 stub 换成真实接口（否则「余额不足」无法拦截生成）。
- 组件归属按 web `AGENTS.md` 边界：跨页面复用放 `src/components/earn/`，页面私有放页面目录内。

---

## 7. 计费与配额

### 7.1 两条独立计量线

| 线 | 计量对象 | 结算方式 | 存储 |
| --- | --- | --- | --- |
| 资金线 | 任务佣金（真实货币） | 审核通过计提 → T+N 解冻 → 提现 | `ledgerEntry` |
| 额度线 | AI 生成积分 | 预扣 → 按实际消耗结算 | `creditEntry` |

**禁止互换**：积分不能提现、不能抵扣任务预算；资金不能直接买积分以外的资源（后续可做「充值送积分」，但必须两笔独立分录）。

### 7.2 预扣-结算模型（解决并发超支）

`aitoearn-ai` 在生成入口统一插入 `credit-meter`：

```
reserve(估算上限, requestId) → 生成 → commit(实际消耗, requestId) / release(requestId)
```

- 三个动作都用 `requestId` 作幂等键；`commit` 与 `release` 互斥（先到者生效，后者返回 `EarnIdempotencyConflict` 或幂等成功）。
- 估算上限由模型单价表 × 数量/时长算出，与前端「预计消耗 X 积分」同源，避免前端展示与后端扣费不一致。
- 余额不足在 `reserve` 阶段直接拒绝，前端展示 `insufficientBalance`（文案已存在于 [brandPromotion.json](file:///workspace/AiToEarn-gtdn3p90/project/aitoearn-web/src/app/i18n/locales/zh-CN/brandPromotion.json)）。

### 7.3 配额维度

- 日/月生成次数、并发 Agent 任务数、单次最大素材量、存储容量（复用 `user.storage`）。
- 免费额度用 `quotaPolicy.planCode='FREE'`；套餐/活动发放用 `GRANT` 分录并带 `expiresAt`，到期由日终任务 `EXPIRE`。
- 超额行为：拒绝而非降级（避免静默降质引发纠纷），响应里给出升级提示。

### 7.4 平台抽成与分账口径

`net = gross - platformFee - taxWithhold`：
- `platformFeeBps` 在下单时快照进 `earnTask.policySnapshot`，结算时不再读全局配置（否则历史重算不可复现）。
- 分账比例（如截图「分佣比例 66%」）本质是 `publisherShareBps`，属于**任务定价参数**而非全局费率，放在任务上。
- 多级分销（一级/二级）MVP 不做：需要单独的 `commissionRelation` 与合规审查（传销红线）。

---

## 8. 资金流与合规边界

### 8.1 资金流（MVP：完全外部化）

```
商家对公转账 ──> 平台商户账户（持牌机构备付金/存管户）
                        │  后台确认到账 → TASK_PREPAY 分录
                        ▼
                 任务预算冻结（账本内）
                        │  审核通过 → COMMISSION_ACCRUAL
                        ▼
              创作者待结算（pending）──T+7──> 可用（available）
                        │  提现申请
                        ▼
            持牌代付/分账产品 ──> 创作者支付宝/银行卡
```

- 平台账户**不得**作为自由资金池：收款用支付机构备付金账户或银行存管专户，平台只持记账权。
- 不做余额计息、不做余额互转、不做站内代币兑换现金。

### 8.2 二清与分账

- 自建「收钱再分发」= 二次清算，属违规。可选合规路径：
  1. **持牌机构分账产品**（支付宝分账、微信服务商分账、连连/汇付等）：平台作为商户收款，按指令分账给个人；
  2. **委托代征/灵活用工平台**：由对方完成个税代扣与发放，平台只传结算指令；
  3. **商家直付**：CPS 类由商家直接结算给创作者，平台只做归因与对账（抽佣另结）。
- 建议：境内 MVP 走路径 1 + 2 组合（分账负责分发，代征负责个税），国际版走 Stripe Connect（平台不接触资金，KYC 由 Stripe 托管）。

### 8.3 税务与发票

- 商家侧：充值需开票（增值税普票/专票），`invoiceRequest` 承接；MVP 可人工开具 + 后台回填 `externalInvoiceId`。
- 创作者侧：个人劳务报酬需代扣代缴个税（20%~40% 累进）或走委托代征（综合税率）；企业/个体户凭发票结算。
- 合规结论：**没有代扣代缴或代征通道，就不能给个人创作者打款**。这是上线阻塞项，必须在 M4 之前落定合作方。

### 8.4 平台开放接口依赖与 ToS 风险

| 依赖 | 现状 | 风险 |
| --- | --- | --- |
| 发布到平台（抖音/小红书/视频号等） | 仓库已支持 14+ 平台发布（部分需自备 clientId/secret，见 `config.yaml`） | 无授权则无法自动发布，只能插件发布 |
| 作品数据（播放/互动） | `analytics` provider 已有部分平台实现 | 部分平台不开放他人作品数据；缺失则 CPM 不可结算 |
| 点赞/评论/收藏/关注 | 平台 API 仅限**自有内容**（`EngagementService` 已体现） | 互动任务只能插件模拟，违反平台自动化条款的风险由产品承担 |
| 广告/推广资质 | 无 | 「点赞评论任务」在监管口径可能被认定为流量造假，需法务前置评估 |

### 8.5 数据合规

- 收款四要素、身份证号属敏感个人信息：KMS 加密、脱敏展示、访问审计、留存期限（建议结算完成后 5 年，按财务档案要求）。
- 插件采集的截图可能含第三方个人信息：只存必要区域、设过期删除（复用 `assets` 的 `expiresAt` TTL 索引）。
- 反洗钱/反薅：单日提现上限、同设备多账号、同 IP 批量领取、短时间高频提交 → `riskProfile` 打分，命中即冻结提现转人工。

### 8.6 反作弊（结算可信度的命门）

1. 账号唯一绑定 + 设备指纹 + 实名一致；
2. 互动回执必须带服务端租约（一次性、TTL），插件无法伪造；
3. `dedupeHash` 唯一索引 + 时间分布检测（同一秒批量回执直接拒）；
4. 作品归属强校验（§6.1），同一 `uniqueId` 全平台只结算一次；
5. 审核抽样：`reviewPolicy=SAMPLING` 按比例人工复核，抽检不通过则该用户历史批量回溯；
6. 提现前置抽检 + 冷静期（T+7），给争议留出回滚窗口。

---

## 9. MVP 与后续扩展的分界

### 9.1 MVP 必须做（否则不成立）

- 任务：创建草稿 → 提交审核 → 充值确认 → 上线 → 领取（限额/超时）→ 提交 → 人工审核 → 计提。
- 奖励模型：`PER_WORK`（按篇固定价）+ `PER_ACTION`（按次固定价）。
- 互动任务：单平台（抖音优先）点赞/评论，租约 + 回执 + 去重 + 抽检。
- 账务：复式账本、余额三态、T+7 解冻、人工提现打款（后台标记）、日终对账。
- 计费：AI 积分预扣-结算、日限额、余额展示接到前端。
- 数据：作品快照周期采集（为 CPM 铺路）+ 发布记录核验。
- 合规：KYC 状态机、任务内容审核、提现风控名单、ToS 与隐私政策更新（插件自动化条款）。

### 9.2 明确不做（进后续版本）

| 项 | 为何后置 |
| --- | --- |
| CPM/CPE 自动结算 | 依赖稳定高频采集 + 反作弊成熟，MVP 数据不足以取信 |
| CPS（按成交） | 需要电商订单归因（联盟 API/短链转化），链路长 |
| 多级分销/达人等级 | 合规红线（传销认定）+ 分账规则复杂 |
| 自动打款对接 | 需先完成代付/代征合作与回调对账，人工打款可支撑早期量级 |
| 自动开票 | 量与频次低，人工 + 回填足够 |
| 多币种/跨境 | 汇率、税务、资金出境三重复杂度 |
| 代理商/机构账户 | 引入二级账户体系，模型需重做 |
| 争议仲裁/信用分 | 需要历史数据沉淀 |

### 9.3 预留扩展位（现在就要留，避免返工）

- `earnTask.rewardModel` 枚举先留 `CPM/CPE/CPS`，但接口拒绝创建（`EarnRewardModelNotSupported`），前端只展示「即将支持」。
- `ledgerEntry.bizType` 用字符串枚举而非数字，新增类型不改表。
- `policySnapshot` 存整份费率快照（含未来字段），不用拆列。
- `earnSubmission.metricsSnapshot` 现在就存，后续 CPM 直接用历史数据回算。
- 结算批次表现在就建（MVP 只是人工确认），避免 1.1 改结构。

---

## 10. 里程碑与工作量

估算基准：1 名熟手后端 + 1 名前端 + 0.5 名设计/测试；单位为人日，含自测与评审，不含外部合作方洽谈时间。

| 里程碑 | 交付物 | 人日 | 关键前置 |
| --- | --- | --- | --- |
| M0 设计定稿 | 本文档评审通过、集合与接口冻结、ADR 记录 | 3 | — |
| M1 账务内核 | `libs/ledger`：账户/分录/事务/幂等/对账脚本 + 单测（借贷配平、并发、重放） | 10 | M0 |
| M2 任务骨架 | `libs/earn-db` + 任务 CRUD + 状态机 + 领取并发控制 + 预算冻结事务 | 12 | M1 |
| M3 提交与审核 | 归属核验、`publishRecord` 关联、审核台（后端 + 极简前端）、审核流水 | 10 | M2 |
| M4 互动任务 | 互动任务模型、租约签发、插件回执链路、去重与抽检、设备指纹 | 12 | M2 |
| M5 结算与提现 | 结算批次、T+N 解冻、提现单、人工打款标记、对账单 | 9 | M1,M3 |
| M6 计费与配额 | 积分账户、预扣/结算拦截（`aitoearn-ai` 改造）、日限额、前端余额替换 | 8 | M1 |
| M7 赚钱频道前端 | 广场/详情/我的任务/钱包/发布任务/互动任务弹窗 + i18n | 14 | M2,M5 |
| M8 上线准备 | KYC 流程、风控名单、ToS/隐私政策、压测（领单与结算）、监控告警、灰度 | 8 | 全部 |
| 合计 | | **86 人日** | |

关键路径：M1 → M2 → M3 → M5 → M8。M4 与 M6 可并行；M7 在前端可先按 mock 接口开工，但必须在 M5 完成前完成联调。

可压缩项（若需提前上线）：M4 互动任务砍到单平台单动作（-5）、M5 提现全部人工线下（-3）、M7 先只做广场 + 我的任务（-5）。压缩后约 73 人日，但会牺牲「互动任务」卖点完整性。

排期提示：若按 2 后端并行，M1/M2 无法并行（同一账本内核），M3/M4/M6 可三线并行，实际墙钟时间取决于并行度而非人日总和。

---

## 11. 必须依赖外部的环节

| 环节 | 是否可自建 | 建议方案 | 备选 | 阻塞级别 |
| --- | --- | --- | --- | --- |
| 商家充值收款 | 否（需支付牌照） | 对公转账 + 后台确认（MVP）；1.1 接支付宝/微信商户 | 银联商务、连连 | MVP 可绕过 |
| 创作者提现代付 | 否 | 支付宝分账/微信服务商分账/银行代付 | 汇付、连连、PingPong（跨境） | **上线阻塞** |
| 分账与合规 | 否 | 持牌机构分账产品（平台不碰资金） | 商家直付 + 平台抽佣后结 | **上线阻塞** |
| 个税代扣/代征 | 否 | 委托代征（灵活用工平台） | 平台代扣代缴（需税务登记与申报能力） | **上线阻塞**（给个人打款前） |
| 发票开具 | 部分可自建 | 第三方开票（诺诺/百望）+ 后台回填 | 自建税控盘（成本高） | MVP 可人工 |
| 实名/KYC | 否 | 阿里云/腾讯云实名认证（二/三/四要素） | 人工审核 | 提现前必须 |
| 平台发布与数据接口 | 否 | 复用仓库已有 14+ 平台 provider，自备 clientId/secret | 插件代为发布（无数据回传） | 部分平台阻塞 CPM |
| 对象存储 | 是 | 复用 RustFS/S3（`assets`） | — | 无 |
| 消息/通知 | 否（短信） | 阿里云短信/邮件 | 站内信 | 可延后 |

外部洽谈建议顺序：代征/分账（决定能否上线）→ KYC（决定能否提现）→ 支付收款（决定规模化）→ 发票（决定商家体验）。

---

## 12. 关键决策记录（ADR 摘要）

| # | 决策 | 放弃的方案 | 代价 |
| --- | --- | --- | --- |
| D1 | 自建复式账本（只追加分录） | 直接在 `user` 上加 `balance` 字段 | 开发量 +10 人日，换来可审计、可重放、可对账 |
| D2 | 金额一律整数分 + 单币种 | 浮点 + 多币种 | 国际版需二次改造 |
| D3 | 事件驱动结算（`COMMISSION_ACCRUAL` → 日终 `SETTLE`） | 审核通过同步加余额 | 余额有延迟（秒级），换一致性 |
| D4 | MVP 同进程多库 | 直接拆 `aitoearn-payment` 独立服务 | 后续拆分需一次迁移（已用 lib 边界兜底） |
| D5 | 复用 `publishRecord` 作作品事实源 | 新建 `earnWork` 表 | 受既有字段语义约束（`taskId` 冲突），需新增 `earnTaskId` |
| D6 | 互动任务只走插件 | 服务端批量点赞/评论 | 受平台权限与 ToS 限制，产能受插件在线率影响 |
| D7 | 积分与资金彻底分账 | 统一钱包（1 积分 = 1 分） | 前端需展示两套余额（截图里已有「资产库」位置可承载） |
| D8 | 商家预付才能上线 | 平台垫资、后付费月结 | 商家体验略差（需先转账），但规避坏账与资金池 |
| D9 | CPM 只展示不结算 | MVP 即做 CPM | 少一个卖点，换结算可信度 |

---

## 13. 风险与待确认

**高风险**

1. **代征/分账未落定则无法给个人创作者打款**，整个变现闭环不成立 —— 需在 M4 前锁定合作方并完成沙箱联调。
2. 互动任务在平台规则上属灰色（自动化互动），存在封号与监管认定风险，需要法务出具意见并落到 ToS。
3. 无用户注册/实名能力，KYC 阻塞提现；该能力不在仓库，需与用户体系任务合并排期。
4. `UserType` 双定义（`libs/mongodb` vs `libs/common`）若误用会导致角色判定错乱，需在 M2 前统一或在变现域显式隔离。

**中风险**

5. 无周期数据采集 → CPM 上线首月无历史基线，必须 MVP 就开始埋采集。
6. 插件回执可被逆向（若租约校验弱），需安全评审；建议租约 HMAC + 一次性 + 端侧时间单调校验。
7. `publishRecord.taskId` 语义冲突，若前端或 MCP 工具误传会造成任务与发布记录错绑。
8. 审核人力成本随任务量线性增长，需尽早定义自动核验的通过边界（链接可达 + 归属正确即自动通过，抽样兜底）。

**待确认（需产品/法务拍板）**

- 平台抽成比例与创作者侧税负承担方式（税前/税后报价）。
- 是否允许「同一用户既是商家又是创作者」在其自己任务上领单（建议禁止，防自刷）。
- 提现最低额、单笔上限、T+N 天数。
- 中国版与国际版是否共用一套账本（建议按环境独立部署、独立账本，与既有 `aitoearn.cn` / `aitoearn.ai` 双环境规则一致）。
