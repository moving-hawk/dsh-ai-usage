# dsh-ai-usage

[English](./README.md)

面向 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) 的 AI 用量与标准 API 预估费用统计插件。

![用量仪表盘](docs/screenshot.jpg)

## 特性

- **来源堆叠趋势图**：按小时 / 按天统计各 Provider 与模型的 Token 消耗及预估金额，支持前四名颜色锚定与图例悬停联动高亮。
- **多维筛选**：支持时间范围（`24h` / `7d` / `30d` / `全部` / 分段数字输入自定义日期与小时）、粒度、Provider、模型与工作目录筛选（自动将 Git worktree 归并至主仓库）。
- **模型明细表**：展示请求数、输入 / 输出 / 缓存读 Token、缓存率与对应金额，支持不合并 / 按模型 / 按 Provider 分组、表头点击排序与关键字搜索。
- **内置价格目录**：基于 `models.dev` 展示标准 API 单价（`$/M`），支持按单价列排序，默认显示本地用过的模型并可搜索全量目录。
- **本地离线存储**：独立累加账本，删除会话不影响历史统计；仅拉取公开价格表，不上传任何会话数据。

## 交互说明

- **局部区间刷选与微调**：在柱状图上按住水平拖拽选中局部时段（顶部摘要与明细表自动同步为该区间统计）；拖动左右两条蓝线可微调边界；单击选区外或点顶部胶囊 `×` 清除选区。
- **双击放大与下钻**：双击选区内部可将区间铺满坐标轴；按天视图双击某天柱子直接下钻当天 24 小时；在「临时区间」内双击图表空白处（或点顶部 `×`）一键返回上一次视图。
- **图例与表格联动**：悬停图例查看汇总并高亮对应柱段；点击带虚线下划线的表头切换排序；点击顶栏 `Token ⇄ 金额` 同步切换柱状图与明细表主次视角。

## 安装

需要 DeepSeek Harness `^0.3.0-rc.4 || ^0.4.0-alpha.1`。

### 方式一：CLI 安装

```bash
dsh plugin install @moving-hawk/dsh-ai-usage
```

### 方式二：Web 插件页安装

在 DSH Web 界面的侧栏打开「插件」页面，点击安装并输入 `@moving-hawk/dsh-ai-usage` 即可。

## 开发

```bash
npm run typecheck
npm test
npm run build
```

## 协议

[MIT](./LICENSE)
