![AI usage dashboard illustration](preview.svg)

# AI usage

AI usage records the token consumption and estimated API cost of every model
call made through DeepSeek Harness, grouped by provider and model.

- **Independent ledger.** Each `assistant/message` and `assistant/attempt` event
  is accumulated once into hourly buckets stored separately from session logs.
  Deleting a session never removes its historical usage.
- **Pricing.** The Host trims the `https://models.dev/api.json` catalog to the
  fields it needs, caches it with ETag revalidation, and matches each
  `(provider, model)` pair through exact, normalized, and cross-provider
  reference-price matching. Unknown prices are reported separately from
  explicitly free models.
- **Dashboard.** The Web panel shows total tokens, estimated cost, request
  count, and cache-hit rate, with hourly or daily trends, custom ranges, and
  provider/model filters.

Usage statistics are estimates based on public list prices and do not replace
your provider's billing statement. Prices that cannot be matched are shown with
an unmatched or reference badge instead of a guessed amount.
