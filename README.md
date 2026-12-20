# dsh-ai-usage

[中文](./README.zh-CN.md)

Token usage and estimated API cost dashboard plugin for [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness).

![Usage Dashboard](docs/screenshot.jpg)

## Features

- **Stacked Trends**: Hourly / daily Token and USD cost charts grouped by provider and model.
- **Per-Model Breakdown**: Requests, input/output/cache-read tokens with per-item cost, and keyword filtering.
- **Built-in Pricing Catalog**: Local searchable `models.dev` standard API pricing (`$/M`), defaulting to models you have used.
- **Local & Private**: Append-only local ledger persisted independently of session logs; only fetches public pricing from `models.dev`.

## Install

Requires DeepSeek Harness `^0.3.0-rc.4`.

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
