# `@moving-hawk/dsh-ai-usage` MVP 实施计划

## Phase 0：顶层文档（已完成）
- [x] `AGENTS.md`：项目规范、目录边界、业务不变量与 DSH 红线
- [x] `docs/DESIGN.md`：数据模型、累加账本、4 级匹配引擎、计费公式与 RPC/UI 设计
- [x] `docs/PLAN.md`：分阶段实施与验收清单

---

## Phase 1：工程骨架与 Host 核心引擎
**委派角色**：`执行`

### 任务清单
1. **工程与 Bundle 清单**：
   - 初始化 `package.json`（`@moving-hawk/dsh-ai-usage`、`engines.dsh: "^0.3.0-rc.4"`、`dsh.bundle`、`dsh.client`、构建与测试脚本）、`tsconfig.json`、`cordis.patch.yml`、`locale/{en,zh}.json`、`icon.svg`、`docs/DETAIL.md`。
2. **共享类型（`src/shared/types.ts`）**：
   - 定义 `TokenCounts`、`HourBucket`、`SessionCursor`、`PricingModelEntry`、`MatchResult`、`UsageQueryParams`、`UsageQueryResult` 等。
3. **定价缓存与匹配引擎（`src/host/pricing.ts`、`src/host/matcher.ts`、`src/host/calculator.ts`）**：
   - 实现 `models.dev/api.json` 拉取、裁剪瘦身、`ETag` 条件刷新与失败降级（离线/超时保留旧缓存）。
   - 实现 4 级模型匹配引擎（L1 精确 / L2 别名与归一化 / L3 canonical 与关键字打分 / L4 未匹配）。
   - 实现费用计算纯函数（区分 `cost === undefined` 与 `cost.input === 0`，正确处理 `cacheRead` / `cacheWrite` / `reasoning`）。
4. **独立累加账本与索引器（`src/host/ledger.ts`、`src/host/indexer.ts`、`src/host/query.ts`）**：
   - 基于 `ctx.storageDomain` 实现 `HourBucket` 与 `SessionCursor` 持久化。
   - 实现冷启动历史回溯（`ctx.sessionQuery`）与 `ctx.on('session/event', ...)` 实时增量累加，保证 Session 删除不影响已入账统计。
   - 实现按小时/按天（按客户端时区偏移归并）、时间区间、Provider/Model 筛选的聚合查询与 RPC 注册。
5. **单元测试（`tests/`）**：
   - 覆盖 `matcher`（OpenRouter/Vertex/Bedrock/日期后缀/大小写/自定义网关）、`calculator`（含免费、未知价格、cache、reasoning）、`ledger`（幂等去重、跨小时累加、Session 删除不影响）、`query`（按小时/按天聚合与补零）。

### Phase 1 验收标准
- `pnpm test` 全部通过，`pnpm build` 生成合法的 Host 产物。

---

## Phase 2：Client Web UI 仪表盘
**委派角色**：`执行`

### 任务清单
1. **Client 入口与样式（`src/client/index.ts`、`src/client/styles.ts`）**：
   - 按 DSH `window.__ModuleLoader__` 规范注册 `sidebar.panellist`（`id: 'ai-usage', order: 20`）与 `main`（`key: 'ai-usage'`）。
   - 注入 `.dsh-ai-usage-*` 样式，复用 `--dsw-*` 主题变量，卸载时自动清理。
2. **核心组件（`src/client/components/`）**：
   - `FilterBar`：快捷区间（24h / 7d / 30d / 自定义）+ 粒度（小时 / 天）+ Provider / Model 筛选 + 手动刷新价格表。
   - `SummaryCards`：总 Token、输入/输出/缓存拆分、总预估费用（USD）、请求次数。
   - `UsageBarChart`：原生 React + SVG 柱状图（Token / 费用切换、自适应宽度、悬停 Tooltip、空态处理）。
   - `BreakdownTable`：按 Provider / Model 排序展示明细与匹配状态徽标。
3. **多语言**：补全 `locale/en.json` 与 `locale/zh.json` 全部 UI 文案。

### Phase 2 验收标准
- `pnpm build` 生成合法的 `client.js`，不打包 React、不引用禁止的内部 UI 包。

---

## 已验收版本

- Phase 1 `c72a2c7`：Host 与独立账本，56 项测试通过。
- Phase 2 `38311db`：用量仪表盘，三个时区分别通过 83 项测试。

## Phase 3：安装联调与独立验收

2026-12-19 验收记录：类型检查、双端构建、128 项测试通过。已独立复验批次恢复、关闭期间取消刷新、柱状图与精简布局。重装后 Host 与两处 Client 插槽已注册，七项安装资源与构建目录一致。旧账本累计 34,767 次，迁移后首次采样 35,418 次（含历史回补），10,304 条价格记录已转入独立域。未在真实浏览器中操作新版筛选、检查控制台或对照明暗主题；未做再次重启验证。
**委派角色**：`验收`（如有问题交 `debug`）

### 任务清单
1. 通过 `plugin_manager` 将 `@moving-hawk/dsh-ai-usage` 安装到当前 DSH profile 并启用。
2. 验证历史回溯、实时对话增量计数、按小时/按天切换、时间区间筛选、明暗主题切换与未匹配模型展示。
3. 独立审查代码规范、边界清理（`ctx.effect`）与测试覆盖，输出验收报告。

### 联调判据
- 在现有 Web 实例刷新后，从侧栏进入 AI 用量；与官方任务管理页对照标题、留白、筛选与主题。检查窄屏、图表悬停、费用切换和价格刷新失败提示，测试后恢复界面设置。
- 固定筛选范围，核对总计、各柱之和与分组之和；观察新轮次结束后刷新数据的增量。重载后检查历史没有重复入账。删除场景只用隔离测试数据，不动用户会话。
- 分开记录实机观察、自动化覆盖及无法验证项。每阶段通过独立验收后单独提交，提交说明限一至两句。
