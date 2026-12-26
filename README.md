# dsh-ai-usage

[中文](./README.zh-CN.md)

Token usage and estimated API cost dashboard plugin for [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness).

![Usage Dashboard](docs/screenshot.jpg)

## Features

- **Stacked Trends**: Hourly / daily Token and USD cost charts grouped by provider, model, or detail rows, with Top-4 color anchoring and legend hover highlighting.
- **Multi-Dimensional Filtering**: Filter by time range (`24h` / `7d` / `30d` / `All` / segmented `YYYY-MM-DD HH:00` custom range), granularity, provider, model, and workspace directory (automatically folding Git worktrees into the main repo).
- **Per-Model Breakdown**: Requests, input/output/cache-read tokens, cache hit rate, and per-item cost with grouping (`Details` / `By model` / `By provider`), clickable column sorting, and keyword search.
- **Built-in Pricing Catalog**: Local searchable `models.dev` standard API pricing (`$/M`) with sortable rate columns, defaulting to models you have used.
- **Local & Private**: Append-only local ledger persisted independently of session logs; only fetches public pricing from `models.dev`.

## Interactions

- **Brush & Fine-Tune**: Drag horizontally across the chart to select a local time window (summary pills and breakdown table sync automatically); drag the left/right blue edge handles to resize; click outside the selection or click `×` in the range capsule to clear.
- **Double-Click Zoom & Drill-Down**: Double-click inside a brushed selection to zoom it full-width; double-click a day bar to drill into its 24-hour view; in a temporary zoomed view, double-click blank chart space (or click `×`) to return to the previous range.
- **Legend & Table Controls**: Hover a legend item to preview its total and highlight matching bar segments; click dashed table headers to cycle sort order; switch `Token ⇄ Cost` in the top bar to flip both chart and table focus.

## Install

Requires DeepSeek Harness `^0.3.0-rc.4 || ^0.4.0-alpha.1 || ^0.4.0-rc.1` (compatibility target: `0.3.0-rc.4` and `0.4.0-rc.1`).

### Option 1: CLI

```bash
dsh plugin install @moving-hawk/dsh-ai-usage
```

### Option 2: Web UI

Open the **Plugins** page in the DSH Web GUI, click install, and enter `@moving-hawk/dsh-ai-usage`.

## Development

```bash
npm run typecheck
npm test
npm run build
```

## License

[MIT](./LICENSE)
