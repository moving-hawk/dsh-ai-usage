# AGENTS.md — `@moving-hawk/dsh-ai-usage`

本仓库是 DeepSeek Harness (DSH) 的独立插件 Bundle，用于统计不同 Provider 与模型的 Token 消耗量及 API 预估费用，并提供按小时/按天筛选与趋势可视化的 Web UI 面板。

## 1. 项目标识与运行目标

- **包名**：`@moving-hawk/dsh-ai-usage`
- **仓库**：`https://github.com/moving-hawk/dsh-ai-usage`
- **作者**：`moving-hawk` (`https://github.com/moving-hawk`)
- **插件 ID / Slot Key**：`ai-usage`
- **目标 DSH 版本**：`engines.dsh: "^0.3.0-rc.4 || ^0.4.0-alpha.1 || ^0.4.0-rc.1"`（目标兼容 `0.3.0-rc.4` 与 `0.4.0-rc.1`；范围同时覆盖 `0.4.0` 的 alpha 版本）

## 2. 目录结构与模块边界

```text
.
├── AGENTS.md                 # 顶层开发规范与红线（本文件）
├── docs/
│   ├── DESIGN.md             # 核心架构、数据模型、匹配引擎与 RPC 契约
│   ├── PLAN.md               # MVP 分阶段实施计划与验收清单
│   ├── detail.en.md          # DSH 插件英文详情页文档（无原始 HTML，≤ 1 MiB）
│   ├── detail.zh.md          # DSH 插件中文详情页文档
│   └── screenshot.jpg        # 实机仪表盘截图（README 与详情页图片）
├── locale/
│   ├── en.json               # 英文文案（含 meta.title / meta.description / meta.detail）
│   └── zh.json               # 中文文案
├── icon.svg                  # 插件图标（≤ 256 KiB）
├── cordis.patch.yml          # DSH Bundle Loader Patch
├── package.json              # Bundle 清单与构建脚本
├── src/
│   ├── shared/               # Host 与 Client 共享的纯类型与常量（无运行时副作用）
│   ├── host/                 # Host 插件（Cordis Service / 持久化 / 匹配 / 计费 / RPC）
│   │   ├── index.ts          # Host 入口（export apply / inject / Config）
│   │   ├── ledger.ts         # 独立累加账本（HourBucket + SessionCursor）
│   │   ├── indexer.ts        # 历史冷启动回溯 + session/event 实时增量
│   │   ├── pricing.ts        # models.dev 拉取、裁剪瘦身与 ETag 缓存
│   │   ├── matcher.ts        # 4 级模型字典/关键字匹配引擎
│   │   ├── calculator.ts     # Token 费用计算纯函数
│   │   └── query.ts          # 按时间区间/粒度/筛选聚合查询
│   └── client/               # Web Client UI 插件（React 19 + 原生 SVG）
│       ├── index.ts          # Client 入口（注册 sidebar.panellist 与 main）
│       ├── styles.ts         # 插件专属前缀 CSS（基于 --dsw-* 主题变量）
│       └── components/       # 筛选栏、总计卡片、SVG 柱状图、明细表
└── tests/                    # 单元测试（matcher / calculator / ledger / query）
```

### 模块边界原则
- **`src/shared/`**：只放 TypeScript 类型与纯常量，禁止引入 Node API、Cordis 或 React。
- **`src/host/`**：负责所有数据采集、持久化、外部网络请求（`models.dev`）、模型匹配与费用计算；不直接接触 DOM。
- **`src/client/`**：通过 `ctx.connection.rpc.call('/ai-usage', method, args, signal)` 请求聚合结果与渲染 UI；禁止在 Client 侧遍历 Session 日志或直接请求外部价格源。

## 3. 核心业务不变量

1. **独立累加账本，不受 Session 删除影响**：
   - Token 统计写入 `ctx.storageDomain` 维护的独立小时桶账本；删除 Session 永不扣减或回滚历史桶。
   - 每个 `assistant/message` 与 `assistant/attempt` 事件落盘后实时增量累加，以 `(sessionId, seq)` 做幂等去重。
   - 计费口径对齐 `token-meter` v3 的替换槽位：同一 `(turn, step)` 内未到达 `finish` 的 `assistant/attempt` 会被后续同 step 的 `assistant/message`/`assistant/attempt` 替换，只保留最后样本；`assistant/attempt` 的流到达 `finish` 分片，或同 step 出现 `llm/retry-started` 时关闭槽位，之后的样本单独累加。`0.3.0-rc.4` 旧日志的 `assistant/attempt` 没有 `finish` 分片（但已有 `llm/retry-started`）：未 `finish` 的同 step 样本仍按替换槽位只保留最后一份，独立中断的 `assistant/attempt` 仍计入。
   - 槽位替换只校正该槽位先前写入的样本，不影响其他 Session 或小时桶。
2. **TokenUsage 语义严格对齐 `@deepseek-ai/dsh-llm`**：
   - `inputTokens`（未命中缓存的输入）、`cacheReadTokens`、`cacheWriteTokens` 三者互不重叠，总 prompt = 三者之和。
   - `outputTokens` 包含 `reasoningTokens`（即 `reasoningTokens` 是 `outputTokens` 的子集）。
3. **计费与价格语义**：
   - 账本只存原始 Token 计数，费用在查询期结合 `PricingCatalog` 与 `ModelMatcher` 实时计算。
   - 区分未匹配、已匹配但无报价与零价。输入单价为零不代表输出免费；金额是当前目录价估算，不是实际账单。

## 4. DSH 插件开发红线

- **版本声明**：`package.json` 必须声明 `"engines": { "dsh": "^0.3.0-rc.4 || ^0.4.0-alpha.1 || ^0.4.0-rc.1" }`，并保持对 `0.3.0-rc.4` 与 `0.4.0-rc.1` 的兼容目标。
- **生命周期清理**：Host 侧所有事件监听、定时器和 `storageDomain` 句柄必须通过 `ctx.effect` / `ctx.on` 注册并正确释放。
- **持久化规范**：业务数据使用 `ctx.storageDomain`；插件配置使用 `Config` + `ctx.configEditor`；**严禁**向 Session log 写入自定义 `type` 事件，**严禁**手动读写 `cordis.patch.yml`。
- **Client UI 红线**：
  - **严禁** `require('@deepseek-ai/dsh-client-ui-primitives')` 或其他 Harness Client 内部包。
  - **严禁**使用 `iframe` 嵌入页面。
  - React 由宿主模块表提供（`require('react')`），构建产物不得重复打包 React。
  - 样式必须加插件专属前缀（`.dsh-ai-usage-*`），颜色与间距优先复用宿主 `--dsw-*` CSS 变量以原生支持明暗主题。
  - 图表使用原生 **React + SVG** 实现，不引入重型第三方图表库。

## 5. 文档与变更纪律

- 顶层设计变更先更新 `docs/DESIGN.md`，再改代码。
- 每个阶段完成后运行单元测试与构建检查，确保类型检查、单测与 Bundle 清单完整通过。
