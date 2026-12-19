# dsh-ai-usage

[English](./README.md)

面向 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) 的 AI 用量与标准 API 预估费用统计插件。

![用量仪表盘](docs/screenshot.jpg)

## 特性

- **来源堆叠趋势图**：按小时 / 按天统计各 Provider 与模型的 Token 消耗及预估金额。
- **模型明细表**：按模型展示请求数、输入 / 输出 / 缓存读的 Token 与对应金额，支持关键字过滤。
- **内置价格目录**：基于 `models.dev` 展示标准 API 单价（`$/M`），默认显示本地用过的模型，支持搜索近一年目录。
- **本地离线存储**：独立累加账本，删除会话不影响历史统计；仅拉取公开价格表，不上传任何会话数据。

## 安装

需要 DeepSeek Harness `^0.3.0-rc.4`。

```bash
dsh plugin install https://github.com/moving-hawk/dsh-ai-usage
```

## 开发

```bash
npm run typecheck
npm test
npm run build
```

## 协议

[MIT](./LICENSE)
