# `@moving-hawk/dsh-ai-usage` 架构设计文档

## 1. 目标与范围

本插件为 DeepSeek Harness (DSH) 提供跨会话的 AI 模型 Token 消耗与 API 费用统计能力：
- 从 `https://models.dev/api.json` 获取模型与定价信息，并做本地裁剪缓存。
- 通过 4 级字典/归一化/关键字匹配引擎，将 DSH 实际使用的 `(provider, model)` 映射到 `models.dev` 定价条目。
- 基于 DSH 内置的 `TokenUsage` 事件流实时累加计量，**独立持久化账本，不受 Session 文件删除影响**；同 step 替换槽位按 `token-meter` v3 口径校正。
- 提供符合 DSH 官方 UI 规范的独立页面（`sidebar.panellist` + `main`），支持按小时/按天、自定义时间区间、Provider 与 Model 筛选，展示趋势柱状图与总计明细。

---

## 2. 核心数据模型

### 2.1 小时聚合桶（`HourBucket`）
持久化于 `ctx.storageDomain` 的 `buckets` 表，主键为 `${hourEpochMs}|${provider}|${model}`（`hourEpochMs` 为 UTC 整点毫秒时间戳，`Math.floor(time / 3_600_000) * 3_600_000`）：

```ts
export interface TokenCounts {
  inputTokens: number;       // 未命中缓存的输入
  outputTokens: number;      // 输出（含 reasoningTokens）
  cacheReadTokens: number;   // 缓存读取
  cacheWriteTokens: number;  // 缓存写入
  reasoningTokens: number;   // 推理 token（outputTokens 子集）
  requests: number;          // 计费请求/尝试次数
}

export interface HourBucket extends TokenCounts {
  hourEpochMs: number;
  provider: string;
  model: string;
  updatedAt: number;
}
```

### 2.2 会话游标（`SessionCursor`）
持久化于 `ctx.storageDomain` 的 `cursors` 表，主键为 `sessionId`，用于幂等去重与断点续扫：

```ts
export interface SessionCursor {
  sessionId: string;
  lastSeq: number;           // 已入账的最大 SessionEvent.seq
  lastProvider?: string;     // 最近一次观测到的 provider（用于补齐 assistant/attempt）
  lastModel?: string;        // 最近一次观测到的 model
  replacement?: ReplacementSlot; // 同 (turn, step) 仍可被替换的最后一次结算样本
  replacementTracked?: boolean;  // 游标已按替换槽位语义追踪到 lastSeq
  scannedEventCount?: number; // 最近一次完整扫描时的持久化事件数（如 SQLite eventCount）
  scannedSizeBytes?: number;  // 最近一次完整扫描时的持久化字节数（如 JSONL sizeBytes）
  seedFingerprint?: string;   // seq=0 事件的稳定短指纹，用于识别同一 fork 树
  accountedEventFingerprints?: string[]; // 本会话已入账的 usage 事件身份指纹集合
  inheritedChecked?: boolean; // 首次扫描已检查过继承前缀（含 lastSeq 以下的缺失事件）
  isSeeded?: boolean;         // 会话头部的 isSeeded 标记，限定去重只发生在真实 fork 树内
  updatedAt: number;
}
```

`ReplacementSlot` 保存该槽位样本的 `(turn, step)`、Token 贡献，以及样本写入的桶标识（`hourEpochMs` / `provider` / `model` / `workdir`），用于把后续替换精确落到原桶。它随游标持久化，断点续扫或重启后仍能按替换语义累计。旧游标推演出的槽位带 `inferred` 标记：扣减前会校验目标桶能完整容纳该贡献（单请求桶必须计数完全相等），且同小时/路由跨 workdir 只有唯一候选桶，否则保守不扣减。

> **不删除策略**：当某 Session 文件被用户删除时，`buckets` 中的历史计数**永不扣减**；`cursors` 仅作为已处理游标留存，不影响账本。槽位替换只会校正同一请求槽位先前记录的样本。

> **Session fork 事件级去重与缺失父会话补计**：去重不以标量前缀长度为准，而是按 `(seedFingerprint, eventFp)` 精确识别事件。`seedFingerprint` 是 `seq=0` 事件（timestamp + type + 规范化内容）的 SHA-256 前 16 位；`eventFp` 由每条 usage 事件的 `seq`、`time`、`type`、显式 route（`provider` / `model`，来自 `assistant/message` 的 source）、`turn`、`step`、五类 Token 计数及 `finish` 标志计算（`usageEventFingerprint`，SHA-256 前 16 位）。`SessionCursor.accountedEventFingerprints` 持久化本会话实际入账的事件指纹；当任何会话准备入账一条 usage 事件时，若同一 fork 树（`seedFingerprint` 相同，且至少一方 `isSeeded` 为真，避免两个无关根会话因 `seq=0` 恰好相同而互相影响）的其他会话已记录相同 `eventFp`，则只推进本会话 `lastSeq` 与 route 上下文，**不写桶、不进入本会话替换槽位**；否则正常入账并把 `eventFp` 追加到本会话游标。该规则双向、与扫描顺序无关：`A→B→C` 任意顺序、乱序 `C.parentSession=B`、以及分支续写（同 `seq` 不同内容）都只让每个事件在树内计一次；同毫秒同 Token 但显式 route 不同的兄弟自有事件因 `eventFp` 包含 route 而不会互相去重。冷扫默认先非 seeded 再 seeded 作为良好顺序，但正确性不依赖它。会话 header 的 `inheritedEventCount > 0` 且游标 `inheritedChecked !== true` 时，即使实时事件已把 `lastSeq` 推进到继承前缀之后，冷扫仍会检查 `seq < inheritedEventCount` 的事件：未入账的补计一次，已由同树入账的跳过；扫描成功后记录 `inheritedChecked = true`、`seedFingerprint`、`isSeeded`。低序号前缀回放使用临时隔离的 route 与替换槽位：前缀内事件按自身显式 route 建立上下文，按 `(turn, step)` 只在临时槽位内替换，`llm/retry-started` 也只关闭该临时槽位；它们只增加对应桶，不覆盖较新的实时 `lastProvider` / `lastModel`，也不参与较新实时替换槽位的替换或扣减，临时状态在扫描结束后丢弃，从而保留更晚的实时上下文。实时路径收到 `seq=0` 即计算并记录 `seedFingerprint`，入账 usage 事件时同步记录 `eventFp`；若实时只见到 `seq>0`，则由冷扫补齐 `seedFingerprint`。父会话被删除后其游标和已入账指纹仍在账本中，后续 fork 仍可去重；若父会话从未入账（例如先删父会话再安装插件），继承前缀由首个扫描到的 fork 子会话补计一次。缺少 `accountedEventFingerprints` 的旧游标在列表中出现 seeded 会话时重扫一次，先把 `lastSeq` 以内历史 usage 事件指纹写回游标再回放日志，避免把已入账的继承事件重计；`workdir` 回填期间，若显式 `parentSession` 指向的旧父游标不参与本次重建且缺少逐事件指纹，可用 `lastSeq + 1` 兜底覆盖继承前缀。旧游标重建替换槽位（`deriveLegacyReplacementSlot`）对被同树覆盖的继承事件只更新 route 上下文、不更新槽位。`workdir` 回填时 staging 去重额外纳入不在本次重建列表中的已删除旧会话游标；在场待重建会话不盲用旧水位，被同树其他会话取代的旧重复记录会从基线扣除，其余未重录历史仍按原残差机制保留为未分类。

### 2.3 裁剪后的定价缓存（`PricingCatalogCache`）
`https://models.dev/api.json` 原始体积约 6.8 MB。Host 拉取后立即裁剪，只保留计费与匹配所需字段。价格缓存使用独立 `ai_usage_pricing` 域，避免每笔计量重写整份价格表。升级时先保存新缓存，成功后再移除 `ai_usage` 的旧价格字段，不移除桶和游标。历史回放按键合并待写桶与游标。每批先持久化桶与游标的绝对值快照，再写桶及游标，成功后清除批次日志。重启先恢复未完成批次，再读取账本和回放事件，防止重复累加。关闭时停止接收刷新、等待在途请求并排空写队列，最后关闭存储域。

```ts
export interface ModelCost {
  input: number;             // USD per 1M tokens
  output: number;            // USD per 1M tokens
  cacheRead?: number;
  cacheWrite?: number;
  reasoning?: number;
}

export interface PricingModelEntry {
  providerId: string;
  providerName: string;
  modelId: string;
  name: string;
  family?: string;
  releaseDate?: string;     // 模型发布日期，旧缓存可缺省
  lastUpdated?: string;     // 模型最后更新日期，旧缓存可缺省
  canonicalModelId?: string; // 如 "deepseek/deepseek-v4-pro-0813"
  cost?: ModelCost;          // undefined 表示未知价格；输入零价不代表输出免费
}

export interface PricingCatalogCache {
  etag?: string;
  fetchedAt: number;
  models: PricingModelEntry[];
}
```

---

## 3. 数据采集与实时累加机制（`UsageIndexer`）

### 3.1 事件口径
与 `@deepseek-ai/dsh-token-meter`（含 `0.4.0-alpha.1` 的 v3 投影）保持一致，处理三类事件：
1. **`assistant/message`**：
   - `usage`：优先取 `event.data.usage`，缺失时取 `event.data.stream` 中最后一个 `chunk.type === 'usage'` 的 `chunk.usage`。
   - `provider / model`：取 `event.data.message.source` 中的 `{ provider, model }`，同时更新该 `sessionId` 游标的 `lastProvider / lastModel`。
2. **`assistant/attempt`**（重试/中断的计费尝试）：
   - `usage`：取 `event.data.stream` 中最后一个 `chunk.type === 'usage'` 的 `chunk.usage`。
   - `provider / model`：优先沿用同 Session 最近的 `lastProvider / lastModel`；若仍未知则记为 `unknown`。
   - 若流中出现 `chunk.type === 'finish'`，视为到达 `finish` 分片，结算后关闭替换槽位。
3. **`llm/retry-started`**：
   - 取 `data.turn` / `data.step`；与当前替换槽位同 step 时关闭槽位，已计入的样本保留，之后的 attempt/message 单独累加。该事件不推进游标的 `lastSeq`。

#### 3.1.1 替换槽位（`token-meter` v3 语义）
- 账本按 `(turn, step)` 维护“最后一次结算样本”槽位。同一 step 的新样本到达时，先扣除槽位中前一贡献再计入新样本（`requests` 同样替换），因此同一次请求中未 `finish` 的 `assistant/attempt` 不会与后续 `assistant/message` 重复计入；不同 step 正常累加。
- `assistant/attempt` 的流到达 `finish` 分片，或同 step 出现 `llm/retry-started` 时槽位被清空，因此这两类场景下前后两个样本都会累加。
- `0.3.0-rc.4` 旧日志的 `assistant/attempt` 没有 `finish` 分片（但已会写入 `llm/retry-started`）：未 `finish` 的同 step 样本仍按替换槽位只保留最后一份；独立中断且没有后续同 step 样本的 `assistant/attempt` 正常计入。
- 没有合法 `turn`/`step` 的历史或合成事件不参与替换，保持原有逐事件累加行为。

### 3.2 幂等与增量流程
- **冷启动增量回溯**：插件启动后异步执行一次 `ctx.sessionQuery.listSessions()`，并在可选服务 `ctx.sessionPersistence` 可用时批量获取持久化元数据（`eventCount` / `sizeBytes`）。
  - 对于非 live 的持久化会话，若已有 `SessionCursor` 且持久化元数据与上次完整扫描记录一致（优先比对 `eventCount`，缺失时比对 `sizeBytes`），则直接跳过 `readSession(id)`，避免每次启动全量读盘。
  - 对于新增、live、元数据有变化或缺少元数据/游标的会话，才调用 `readSession(id)`，跳过 `event.seq <= cursor.lastSeq` 的事件，将新事件累加进 `HourBucket`，并在该会话完整扫描成功后持久化最新的 `scannedEventCount` / `scannedSizeBytes`（即使该会话无新增 usage 也会记录扫描水位，供下次启动跳过）；读取失败时不更新扫描水位以便下次重试。
  - 若历史会话已被删除，不会出现在 `listSessions()` 中，已入账的 `HourBucket` 永不扣减。
  - 旧版 `SessionCursor` 若缺少 `replacementTracked` 标记，即使持久化水位未变也会补读一次该会话事件，仅从 `seq <= lastSeq` 的历史事件只读推演重建活跃替换槽位（不重复累加已入账样本），后续 `seq > lastSeq` 的同 step 样本即可正确替换旧贡献；推演槽位带 `inferred` 标记，扣减前需通过目标桶容纳性与跨 workdir 唯一候选校验，避免 workdir 解析变化后误扣其他会话或已删会话的桶；已删除会话不会被读取，其历史桶永不扣减。
  - 冷启动扫描未完成（`listSessions()` 失败或某些会话读取失败）时，Indexer 保持 `ready = false` 并保留实时事件缓冲；Host 以指数退避（默认 2s 起、上限 60s）自动重试，插件销毁时取消待执行定时器并中止扫描。缓冲有上限（默认 10,000 条，超限丢弃最旧），依赖重试成功后重读会话日志补齐。
- **实时增量**：监听 `ctx.on('session/event', (session, event) => ...)`，当收到 `assistant/message`、`assistant/attempt` 或 `llm/retry-started` 时，检查 `event.seq > cursor.lastSeq`，立即按替换槽位规则累加/校正对应 `HourBucket` 并持久化。对于已就绪且未处于失败隔离状态的会话，收到任意实时事件（含 `session/end-seed`、`model/selection` 等非 usage 事件）后，通过防抖调用 `sessionPersistence.stat(id)` 轻量刷新该会话的 `scannedEventCount` / `scannedSizeBytes` 水位，避免下次重启因非 usage 事件导致大日志整文件重读。
- **`sessionPersistence` 响应式绑定**：保持 `sessionPersistence` 为可选依赖，通过 `ctx.inject(['sessionPersistence'], ...)` 响应式追踪服务就绪与替换；若 `sessionPersistence` 晚于首次扫描才就绪，自动排队触发一次串行补扫，避免静默退化为全量扫描或漏扫持久化历史。

---

## 4. 模型匹配引擎（`ModelMatcher`）与计费公式

### 4.1 4 级匹配策略
输入 `(provider, model)`，输出 `MatchResult`（含 `matchType`: `'exact' | 'normalized' | 'canonical' | 'keyword' | 'unmatched'`、命中的 `PricingModelEntry` 及是否“参考官方价”）：

1. **L1 精确匹配**：`(provider, model)` 忽略大小写精确命中 `PricingModelEntry`。
2. **L2 别名与归一化匹配**：
   - Provider 别名映射：`gemini -> google`、`bedrock -> amazon-bedrock`、`vertex -> google-vertex`、`zhipu -> zhipuai`、`moonshot -> moonshotai`、`qwen/dashscope -> alibaba` 等。
   - Model 名归一化：转小写、剥离 `<vendor>/` 前缀（OpenRouter）、剥离区域前缀（`us.`/`eu.`/`global.`）、剥离尾缀（`@default`、`@YYYYMMDD`、`:0`、`-YYYY-MM-DD`、`-YYYYMMDD`、`-latest`）。
3. **L3 跨 Provider Canonical / 关键字打分匹配**：
   - 当 Provider 为自定义中转（如 `openai-compatible`、自建网关）或 L1/L2 未命中时，按归一化后的 `canonicalModelId` 或关键字/版本号 token（如 `claude`, `sonnet`, `4`, `6` / `deepseek`, `v4`, `pro` / `gpt`, `4o`, `mini`）跨 Provider 匹配第一方官方条目，标记 `isReferencePrice: true`。
4. **L4 未命中降级**：
   - 返回 `matchType: 'unmatched'`。未匹配与无报价在内部聚合时贡献 0，但界面金额显示「—」。全无报价时金额图提示无报价；部分覆盖时只累加已知金额，具体匹配状态在来源明细中查看。有报价、有请求且费用为零时显示零元和基线，不据此推断模型免费。切换筛选条件应保留用户选择的图表指标。

### 4.2 费用计算公式（`calculator.ts`）
所有 `cost` 单位为 **USD / 1M tokens**：
- 若 `entry?.cost === undefined`：返回 `costUsd: 0, pricingStatus: 'unmatched' | 'no-price'`。
- 若 `entry.cost` 存在：
  - `inputCost = (inputTokens * cost.input) / 1e6`
  - `cacheReadCost = (cacheReadTokens * (cost.cacheRead ?? cost.input)) / 1e6`
  - `cacheWriteCost = (cacheWriteTokens * (cost.cacheWrite ?? cost.input)) / 1e6`
  - `outputCost`：
    - 若 `cost.reasoning !== undefined && reasoningTokens > 0`：
      `normalOut = Math.max(0, outputTokens - reasoningTokens)`
      `outputCost = (normalOut * cost.output + reasoningTokens * cost.reasoning) / 1e6`
    - 否则：`outputCost = (outputTokens * cost.output) / 1e6`
  - `totalCostUsd = inputCost + cacheReadCost + cacheWriteCost + outputCost`

---

## 5. Host ↔ Client RPC 契约

Client 通过 `ctx.connection.rpc.call('/ai-usage', method, args, signal)` 调用 Host，仅允许 owner。传输成功不等于价格刷新成功；返回值 `ok: false` 时保留缓存并提示重试。

查询先按 UTC 小时桶过滤，首尾所在小时均包含，再按客户端偏移归并。「近 24 小时」指当前 UTC 小时桶及之前 23 个桶（当前桶尚未结束），不使用本地时间取整。粒度只改变柱状图分组，不改变总计和明细。非整小时时区无法拆分跨本地日界的 UTC 小时桶，以桶起点归日。页面仅展示与当前查询参数一致的结果，明细按 Provider、Model 依次升序排列。

| Method | 入参 | 返回值 | 说明 |
| :--- | :--- | :--- | :--- |
| `usage.query` | `{ startMs, endMs, granularity: 'hour' \| 'day', tzOffsetMinutes, provider?, model?, workdir? }` | `{ summary, series, breakdown, filters, pricingMeta }` | 核心查询接口：返回区间总计、时间序列点、按 Provider/Model 分组明细、可用筛选项（含 `workdirs`）及价格表刷新时间 |
| `pricing.refresh` | `{ force?: boolean }` | `{ ok, modelCount, fetchedAt, fromCache }` | 手动触发刷新 `models.dev/api.json`（带 `If-None-Match`） |
| `indexer.status` | `{}` | `{ ready, scannedSessions, bucketCount, lastEventAt }` | 获取账本索引状态 |

`series[].sources` 仅返回该时段实际出现的 Provider 与模型组合，包含计数、总 Token、金额和报价状态，不返回会话标识。每柱来源之和须与时段总计一致。`summary.costParts` 按 input、output、cacheRead、cacheWrite 分拆已知金额，推理费用归入输出。旧版无字段时仅显示能从现有数据核实的内容。

---

## 6. Client UI 设计

- **入口注册**：
  - `sidebar.panellist`：`{ id: 'ai-usage', order: 20, label: () => t('nav.title') }`
  - `main`：`{ key: 'ai-usage' }`
- **页面结构**（参考 `@deepseek-ai/dsh-client-ui-schedule` 与 `@deepseek-ai/dsh-client-ui-plugin-manager` 的留白、标题栏与卡片层级）：
  1. **标题行**（`.dsh-ai-usage-header`）：左侧为 `AI 用量` 标题，右侧 `.dsh-ai-usage-headerRight` 动作区按序容纳摘要胶囊与「刷新」按钮；宽屏下左右两端单行对齐，窄屏下整个动作区及内部胶囊自然折行，摘要胶囊始终保持在刷新按钮左侧（不使用 `order` 调换）。刷新按钮单击直接更新价格并重新查询数据，不弹面板；更新中禁止重复触发，成功短暂显示「已更新」，失败可重试。价格同步时间与模型数仅作辅助提示。
  2. **筛选栏**（`.dsh-ai-usage-filters`）：独占标题行下方整行，全部控件处于同一条 `flex-wrap: wrap` 行内：时间范围（近 24 小时 / 近 7 天 / 近 30 天 / 全部 / 自定义）、粒度切换（按小时 / 按天）、Provider 下拉、Model 下拉、工作目录（`workdir`）下拉、`Token ⇄` 金额/指标切换胶囊（单按钮点击切换，同时驱动柱状图与明细表），以及自定义起止日期输入框（仅在 `range === 'custom'` 或临时下钻/刷选态显示）。宽屏下日期输入直接接在 `Token ⇄` 右侧同行排布，窄屏空间不足时整组日期输入自然折到下一行，不与摘要胶囊或筛选胶囊交错。`workdir` 在账本分桶时自动将 worktree 路径（如 `*/.agents/worktrees/*` 等）归并至主仓库目录；旧版未记录 `workdir` 的账本在本地 Session 文件仍存在时自动回溯重建补齐，缺失来源的历史桶归入「未分类」。下拉菜单默认显示末级目录名，同名冲突时附带父级路径区分。
  3. **摘要胶囊**：位于标题行右侧动作区，Token 胶囊显示总 Token 与缓存命中率，金额胶囊显示预估金额与请求数。点击各自展开锚定气泡，二者互斥（再次点击、外部点击或 Escape 关闭）；不占独立摘要条，也不会飘在筛选行与日期行之间。
  4. **柱状图**：按筛选栏选定的指标展示。按时段堆叠来源，并与明细表的分组模式（不合并 / 按模型合并 / 按 Provider 合并）同步聚合（按模型合并时复用与明细表一致的 `canonicalModel` / 归一化对齐规则）；按当前指标全区间前四名独立着色、其余合并为「其他」，颜色槽位以全区间 Token 前四名为锚点，切换 Token / 金额时共有模型保持原色不变，仅将腾出槽位分给新进入前四名的模型；图例与明细色块使用微倒角小方块以区分明细表的状态圆点。图例独占卡片顶部整行；图例区与绘图区顶线之间保留安全间距，避免悬在蓝线顶线上方的边界日期标签与折行图例重叠。图例项支持悬停轻量气泡（单行水平展示 `Token · 金额 · 缓存率`，当前主指标略提亮，「其他」附注项数）并联动高亮柱状图中对应的色块、压暗其余分段；当存在已匹配的蓝线局部选区时，气泡数值改按选区内的局部明细聚合（与顶部摘要胶囊、右侧明细表一致），图例顺序与颜色仍锚定外层全区间，清除选区后恢复全区间统计；图例气泡空间不足时在每个指标段内部保持不折行、仅在 `·` 分隔点处折成两行，最右侧图例项的气泡右对齐并向左展开以避免被卡片边界裁切。悬停柱子气泡采用紧凑排版：表头 2 行左右对称（左：时间 / 总计，右：主指标 / 次指标），来源行左侧展示来源名与副标题、右侧上下双行展示主指标（上行更亮、字号略大）与次指标（下行较暗、字号略小），随 Token / 金额切换自动翻转；空间不足时减少展示条数。支持**双击按天柱子下钻当天 24 小时**（按小时粒度）；下钻态下**双击柱状图绘图区返回上一次视图**（若下钻态内存在局部刷选，一次双击只先清除刷选，再次双击才返回）；以及**双竖线局部区间刷选**（按住水平拖拽选中连续时段，选区内高亮、选区外轻度压暗；顶部摘要与明细表同步联动为该局部区间的精确统计；顶部时间范围胶囊收口显示 `<24h ×` / `<7d ×` / `<30d ×` / `<自定义 ×` 或下钻日期 `YYYY-MM-DD ×`，点击胶囊 `×` 清除刷选 / 返回上一次视图；不注册全局 `Esc` / `Backspace` 快捷键，也不在图表内漂浮额外胶囊）。零值不虚增，未知金额不当成免费。支持触摸和键盘操作。
  5. **Provider / Model 明细表**：展示每个 `(provider, model)` 的请求数、输入/输出/缓存 Token、缓存命中率（纯单行百分比，分母为 `inputTokens + cacheReadTokens + cacheWriteTokens`，分母为 0 时显示 `—`）、预估费用、以及匹配状态点与悬浮提示（已匹配 / 参考官方价 / 免费 / 无价格 / 未匹配）。
     - **主次联动与表头排序**：双值列（输入 / 输出 / 缓存读 / 总计）的主行与次行随柱状图指标联动——柱状图看 Token 时 Token 在上更亮、金额在下较暗；切到金额时金额在上更亮、Token 在下较暗。默认按最近使用时间（`lastUsedAt`）降序（缺失或相同时回退总费用/总 Token 降序）；点击数值列表头按「默认 → 降序 → 升序 → 默认」三态循环，双值列按当前柱状图指标（Token 或金额）排序，未知报价始终沉底。
     - **分组与跨 Provider 模型名对齐**：底部栏为左侧搜索框与右侧向上展开的分组菜单，默认不合并（明细视图），支持切换为「按模型合并」或「按 Provider 合并」。按模型合并时优先按 Host 透出的 `canonicalModel`（剥离 provider 前缀后的规范模型名）对齐，未匹配时按路径末段小写去后缀归一化对齐；主行显示规范名，悬浮提示保留各 Provider 原始模型名。合并后按总 Token 重算缓存命中率，搜索同时匹配组内模型与 Provider。
  6. **状态持久化**：通过 `localStorage` 记住时间范围预设、粒度、柱状图指标、明细表合并模式与表头排序状态；不持久化临时搜索关键词。
- **主题与多语言**：
  - 全部样式加 `.dsh-ai-usage-*` 前缀，使用 `--dsw-*` CSS 变量适配浅色/深色主题。
  - 通过 `ctx.locale.register` / `ctx.locale.bind` 支持 `en` 与 `zh`。
