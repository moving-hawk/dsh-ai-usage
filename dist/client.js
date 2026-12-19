window.__ModuleLoader__.load({ id: "@moving-hawk/dsh-ai-usage", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
let react_jsx_runtime = require("react/jsx-runtime");
let react = require("react");

// src/client/components/SidebarIcon.tsx
/**
* Render the usage trend icon at the requested size.
* @param props - sidebar icon share.
* @returns a single SVG element.
*/
function SidebarIcon({ size, active }) {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
		width: size,
		height: size,
		viewBox: "0 0 24 24",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: active ? 2 : 1.75,
		strokeLinecap: "round",
		strokeLinejoin: "round",
		"aria-hidden": "true",
		focusable: "false",
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M3 4v16h18" }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M6.5 15.5 10 11l3.2 2.8L19 7.5" }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M15.5 7.5H19V11" })
		]
	});
}

// src/client/format.ts
/**
* Pure display formatters shared by the AI usage dashboard. Kept free of React
* and DOM APIs so they can be unit tested directly.
*/
function trimZeroFraction(value) {
	return value.includes(".") ? value.replace(/\.?0+$/, "") : value;
}
/**
* Format a token count for compact display: comma-grouped below 10,000 and
* abbreviated with K/M/B suffixes above.
* @param n - non-negative count (fractions are rounded).
* @returns formatted token string.
*/
function formatTokens(n) {
	if (!Number.isFinite(n)) return "0";
	const abs = Math.abs(n);
	const sign = n < 0 ? "-" : "";
	if (abs < 1e4) return `${sign}${Math.round(abs).toLocaleString("en-US")}`;
	if (abs < 1e6) {
		const kilo = Number((abs / 1e3).toFixed(1));
		if (kilo < 1e3) return `${sign}${trimZeroFraction(kilo.toFixed(1))}K`;
	}
	if (abs < 1e9) {
		const mega = Number((abs / 1e6).toFixed(2));
		if (mega < 1e3) return `${sign}${trimZeroFraction(mega.toFixed(2))}M`;
	}
	return `${sign}${trimZeroFraction((abs / 1e9).toFixed(2))}B`;
}
/**
* Format an exact integer count such as requests with grouping separators.
* @param n - count to format.
* @returns comma-grouped integer string.
*/
function formatInteger(n) {
	if (!Number.isFinite(n)) return "0";
	return Math.round(n).toLocaleString("en-US");
}
/**
* Format a USD estimate, retaining extra precision for sub-cent amounts while
* avoiding a misleading `$0.00` for non-zero costs.
* @param n - amount in USD.
* @returns formatted USD string.
*/
function formatUsd(n) {
	if (!Number.isFinite(n) || n === 0) return "$0.00";
	const abs = Math.abs(n);
	const sign = n < 0 ? "-" : "";
	if (abs >= .01) return `${sign}$${abs.toFixed(2)}`;
	if (abs >= 1e-4) return `${sign}$${abs.toFixed(4)}`;
	return `${sign}<$0.0001`;
}
/**
* Format a 0..1 ratio as a percentage with one decimal place.
* @param rate - ratio such as 0.642.
* @returns formatted percentage.
*/
function formatPercent(rate) {
	if (!Number.isFinite(rate)) return "0.0%";
	return `${(rate * 100).toFixed(1)}%`;
}
function pad2$2(value) {
	return String(value).padStart(2, "0");
}
/**
* Format an epoch millisecond value in the browser's local timezone as
* `YYYY-MM-DD HH:mm`.
* @param ms - epoch milliseconds.
* @returns local date-time label.
*/
function formatDateTimeLocal(ms) {
	if (!Number.isFinite(ms)) return "—";
	const date = new Date(ms);
	if (Number.isNaN(date.getTime())) return "—";
	return `${date.getFullYear()}-${pad2$2(date.getMonth() + 1)}-${pad2$2(date.getDate())} ${pad2$2(date.getHours())}:${pad2$2(date.getMinutes())}`;
}

// src/client/cost-coverage.ts
/**
* Whether a pricing status represents an unknown price.
* @param status - row pricing status from the Host.
* @returns true for `unmatched` and `no-price`.
*/
function isUnknownPricingStatus(status) {
	return status === "unmatched" || status === "no-price";
}
/**
* Compute cost-quote coverage from breakdown rows. Rows with no requests or
* tokens are ignored; a free row counts as a known quote.
* @param rows - breakdown rows for the visible query.
* @returns `empty` (no usage), `none` (all unknown), `partial` (mixed), or `full` (all known).
*/
function computeCostCoverage(rows) {
	let hasKnown = false;
	let hasUnknown = false;
	for (const row of rows) {
		if (row.requests <= 0 && row.totalTokens <= 0) continue;
		if (isUnknownPricingStatus(row.pricingStatus)) hasUnknown = true;
		else hasKnown = true;
	}
	if (!hasKnown && !hasUnknown) return "empty";
	if (hasKnown && hasUnknown) return "partial";
	return hasUnknown ? "none" : "full";
}
/**
* Format a cost total for a coverage state. Fully unknown ranges show a dash
* rather than a misleading `$0.00`; known and free quotes keep USD formatting.
* @param costUsd - Host-estimated cost.
* @param coverage - coverage state of the visible breakdown.
* @returns display string.
*/
function formatCoverageCost(costUsd, coverage) {
	return coverage === "none" ? "—" : formatUsd(costUsd);
}
/**
* Format one breakdown row's cost. Unknown quotes show a dash; free rows show
* `$0.00`.
* @param row - row cost and pricing status.
* @returns display string.
*/
function formatBreakdownCost(row) {
	return isUnknownPricingStatus(row.pricingStatus) ? "—" : formatUsd(row.costUsd);
}

// src/shared/types.ts
/** Authenticated Host RPC channel shared by the Host and Client halves. */
const RPC_CHANNEL = "/ai-usage";
/** Host RPC endpoints exposed to the Client (channel-relative method names). */
const RPC_METHODS = {
	usageQuery: "usage.query",
	pricingRefresh: "pricing.refresh",
	indexerStatus: "indexer.status"
};

// src/client/rpc.ts
/**
* Typed wrappers around the Host `/ai-usage` RPC channel.
*
* The Host registers the channel through `ctx.connection.rpc.handle`; the
* browser calls it through `ctx.connection.rpc.call`. Transport calls return a
* result envelope instead of rejecting on business failures, so each wrapper
* converts `{ ok: false }` into a typed error for the UI.
*/
var UsageRpcError = class extends Error {
	code;
	constructor(code, message) {
		super(message);
		this.name = "UsageRpcError";
		this.code = code;
	}
};
async function invoke(ctx, method, payload, signal) {
	const result = await ctx.connection.rpc.call(RPC_CHANNEL, method, payload, signal);
	if (!result.ok) throw new UsageRpcError(result.error.code, result.error.message);
	return result.value;
}
/**
* Query aggregated usage, series, breakdown, filters, and pricing metadata.
* @param ctx - client context carrying its connection service.
* @param params - range, granularity, timezone offset, and filters.
* @param signal - optional cancellation for superseded UI requests.
* @returns the Host query result.
*/
function queryUsage(ctx, params, signal) {
	return invoke(ctx, RPC_METHODS.usageQuery, params, signal);
}
/**
* Refresh the models.dev pricing catalog.
* @param ctx - client context carrying its connection service.
* @param force - bypass freshness checks and force a network revalidation.
* @returns the refresh outcome and catalog metadata.
*/
function refreshPricing(ctx, force = false, signal) {
	return invoke(ctx, RPC_METHODS.pricingRefresh, { force }, signal);
}

// src/client/range.ts
function pad2$1(value) {
	return String(value).padStart(2, "0");
}
/**
* Format a local date as the `YYYY-MM-DD` value consumed by `<input type="date">`.
* @param date - local date.
* @returns date input value.
*/
function formatDateInput(date) {
	return `${date.getFullYear()}-${pad2$1(date.getMonth() + 1)}-${pad2$1(date.getDate())}`;
}
/**
* Default date inputs for the custom range (the last seven days, inclusive).
* @param now - reference instant.
* @returns start and end `YYYY-MM-DD` strings.
*/
function initialRangeDates(now = /* @__PURE__ */ new Date()) {
	const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	return {
		startDate: formatDateInput(new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6)),
		endDate: formatDateInput(end)
	};
}
/**
* Default granularity for a quick range: hourly for the last day, daily otherwise.
* @param range - selected quick range.
* @returns granularity to apply when the range is selected.
*/
function defaultGranularity(range) {
	return range === "24h" ? "hour" : "day";
}
/**
* Parse a `YYYY-MM-DD` local date into an epoch millisecond boundary.
* @param value - date input string.
* @param endOfDay - pick the last millisecond of the day instead of its start.
* @returns epoch milliseconds, or `undefined` for a malformed date.
*/
function parseLocalDate(value, endOfDay) {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (match === null) return void 0;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const date = endOfDay ? new Date(year, month - 1, day, 23, 59, 59, 999) : new Date(year, month - 1, day, 0, 0, 0, 0);
	if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return;
	return date.getTime();
}
/**
* Validate the custom range inputs. Missing or reversed dates must not issue
* a query: the controls would otherwise disagree with the displayed data.
* @param input - selected range and custom date strings.
* @returns the problem to show, or `null` when the range is usable.
*/
function customRangeProblem(input) {
	if (input.range !== "custom") return null;
	const startDate = input.startDate.trim();
	const endDate = input.endDate.trim();
	if (startDate === "" || endDate === "") return "missing";
	const startMs = parseLocalDate(startDate, false);
	const endMs = parseLocalDate(endDate, true);
	if (startMs === void 0 || endMs === void 0) return "invalid";
	return startMs > endMs ? "order" : null;
}
/**
* Resolve the active filter into an inclusive query range. Quick ranges end at
* `now` and cover whole local periods so the series has 24 hourly points or
* 7/30 daily points. The 24h start is the current UTC hour boundary minus
* exactly 23 absolute hours: the Host also floors the range to UTC hours before
* grouping by the client's UTC offset, so this yields 24 hourly buckets even
* for fractional-hour offsets (Asia/Kolkata) and DST transitions
* (America/New_York). Custom dates cover their local days and are rejected when
* missing, malformed, or reversed.
* @param input - selected range and custom date inputs.
* @param now - reference instant in epoch milliseconds.
* @returns inclusive bounds, or the validation problem that blocks the query.
*/
function resolveQueryRange(input, now = Date.now()) {
	if (input.range === "custom") {
		const problem = customRangeProblem(input);
		if (problem !== null) return {
			ok: false,
			problem
		};
		return {
			ok: true,
			startMs: parseLocalDate(input.startDate.trim(), false),
			endMs: parseLocalDate(input.endDate.trim(), true)
		};
	}
	if (input.range === "24h") {
		const hourMs = 36e5;
		return {
			ok: true,
			startMs: Math.floor(now / hourMs) * hourMs - 23 * hourMs,
			endMs: now
		};
	}
	const days = input.range === "7d" ? 7 : 30;
	const start = new Date(now);
	start.setHours(0, 0, 0, 0);
	start.setDate(start.getDate() - (days - 1));
	return {
		ok: true,
		startMs: start.getTime(),
		endMs: now
	};
}

// src/client/usage-state.ts
/**
* Serialize the query-defining filter fields plus the timezone offset. Quick
* ranges deliberately omit the date inputs, which only apply to `custom`.
* @param filter - current filter state.
* @param tzOffsetMinutes - client timezone offset east of UTC in minutes.
* @returns stable request key for snapshot binding.
*/
function usageQueryKey(filter, tzOffsetMinutes) {
	return JSON.stringify({
		range: filter.range,
		granularity: filter.granularity,
		...filter.range === "custom" ? {
			startDate: filter.startDate,
			endDate: filter.endDate
		} : {},
		provider: filter.provider,
		model: filter.model,
		tzOffsetMinutes
	});
}
/**
* Build the Host RPC parameters for a filter at a point in time.
* @param filter - current filter state.
* @param now - reference epoch milliseconds for quick ranges.
* @param tzOffsetMinutes - client timezone offset east of UTC in minutes.
* @returns `usage.query` params, or `null` when custom dates are invalid and no request may be sent.
*/
function buildUsageQueryParams(filter, now, tzOffsetMinutes) {
	const range = resolveQueryRange(filter, now);
	if (!range.ok) return null;
	return {
		startMs: range.startMs,
		endMs: range.endMs,
		granularity: filter.granularity,
		tzOffsetMinutes,
		...filter.provider === "" ? {} : { provider: filter.provider },
		...filter.model === "" ? {} : { model: filter.model }
	};
}
/** Empty filter options shown before the first successful query. */
const EMPTY_USAGE_FILTERS = {
	providers: [],
	models: [],
	modelsByProvider: {}
};
/**
* Create the initial query state before any request has been issued.
* @returns fresh state with an empty snapshot and pending status key.
*/
function createUsageQueryState() {
	return {
		snapshot: null,
		status: {
			key: "",
			phase: "loading",
			message: ""
		},
		latestSeq: 0,
		refreshingPricing: false,
		pricingError: null,
		pricingMeta: {
			fetchedAt: null,
			modelCount: 0
		},
		pricingEpoch: 0,
		queryPricingEpoch: 0
	};
}
function newerPricingMeta(current, incoming) {
	if (incoming.fetchedAt === null) return current;
	if (current.fetchedAt === null) return incoming;
	return incoming.fetchedAt > current.fetchedAt ? incoming : current;
}
/**
* Apply one lifecycle action. Late responses from superseded requests are
* ignored so they can never overwrite a newer snapshot or status.
* @param state - current state.
* @param action - lifecycle action.
* @returns next state (or the same object when an action is ignored).
*/
function usageQueryReducer(state, action) {
	switch (action.type) {
		case "query/start":
			if (action.seq <= state.latestSeq) return state;
			return {
				...state,
				latestSeq: action.seq,
				queryPricingEpoch: state.pricingEpoch,
				status: {
					key: action.key,
					phase: "loading",
					message: ""
				}
			};
		case "query/success": {
			if (action.seq !== state.latestSeq || action.key !== state.status.key) return state;
			const incomingMeta = action.result.pricingMeta;
			const pricingMeta = state.queryPricingEpoch === state.pricingEpoch ? newerPricingMeta(state.pricingMeta, incomingMeta) : state.pricingMeta;
			const result = pricingMeta.fetchedAt === incomingMeta.fetchedAt && pricingMeta.modelCount === incomingMeta.modelCount ? action.result : {
				...action.result,
				pricingMeta
			};
			return {
				...state,
				snapshot: {
					key: action.key,
					params: action.params,
					result
				},
				pricingMeta,
				status: {
					key: action.key,
					phase: "ready",
					message: ""
				}
			};
		}
		case "query/failure":
			if (action.seq !== state.latestSeq || action.key !== state.status.key) return state;
			return {
				...state,
				status: {
					key: action.key,
					phase: "error",
					message: action.message
				}
			};
		case "pricing/start": return {
			...state,
			refreshingPricing: true,
			pricingError: null
		};
		case "pricing/success": {
			const snapshot = state.snapshot === null ? null : {
				...state.snapshot,
				result: {
					...state.snapshot.result,
					pricingMeta: action.meta
				}
			};
			return {
				...state,
				refreshingPricing: false,
				pricingError: null,
				pricingMeta: action.meta,
				pricingEpoch: state.pricingEpoch + 1,
				snapshot
			};
		}
		case "pricing/failure": return {
			...state,
			refreshingPricing: false,
			pricingError: action.message
		};
		default: return state;
	}
}
/**
* Filter options for the dropdowns. Kept from the latest successful snapshot
* even while a new query key is loading or has failed.
* @param state - current state.
* @returns available provider/model filters.
*/
function selectFilterOptions(state) {
	return state.snapshot?.result.filters ?? EMPTY_USAGE_FILTERS;
}
/**
* The successful snapshot visible for a query key. Results from a different
* key are withheld so stale data never renders beside new filters/granularity.
* @param state - current state.
* @param key - currently requested query key.
* @returns matching snapshot, or `null`.
*/
function selectVisibleSnapshot(state, key) {
	return state.snapshot !== null && state.snapshot.key === key ? state.snapshot : null;
}
/**
* Load error message for the current key, if the latest attempt failed.
* @param state - current state.
* @param key - currently requested query key.
* @returns error message, or `null`.
*/
function selectLoadError(state, key) {
	return state.status.key === key && state.status.phase === "error" ? state.status.message : null;
}
/**
* Pricing catalog metadata for the header details. This is independent of the
* current query snapshot, so a successful refresh remains visible even without
* a re-query (invalid custom dates) or when the re-query fails.
* @param state - current state.
* @returns latest known pricing metadata.
*/
function selectPricingMeta(state) {
	return state.pricingMeta;
}
/**
* Whether the current key is waiting on a query. A status for another key is
* treated as pending until the effect starts the new request.
* @param state - current state.
* @param key - currently requested query key.
* @returns true while loading or awaiting the new request.
*/
function selectPending(state, key) {
	return state.status.key !== key || state.status.phase === "loading";
}
/**
* The Host wraps a failed catalog refresh in an RPC success envelope with an
* inner `ok: false`; only a truthy inner `ok` means the catalog refreshed.
* @param result - payload of `pricing.refresh`.
* @returns whether the refresh succeeded.
*/
function pricingRefreshSucceeded(result) {
	return result.ok === true;
}

// src/client/table-order.ts
/**
* Return a new array sorted by provider and then model in ascending order.
* @param rows - Host breakdown rows (never mutated).
* @returns sorted copy.
*/
function sortBreakdownRows(rows) {
	return [...rows].sort((left, right) => {
		if (left.provider !== right.provider) return left.provider < right.provider ? -1 : 1;
		if (left.model !== right.model) return left.model < right.model ? -1 : 1;
		return 0;
	});
}

// src/client/components/BreakdownTable.tsx
const STATUS_KEYS = {
	matched: "table.statusValue.matched",
	reference: "table.statusValue.reference",
	free: "table.statusValue.free",
	"no-price": "table.statusValue.noPrice",
	unmatched: "table.statusValue.unmatched"
};
const STATUS_TONES = {
	matched: "success",
	reference: "warn",
	free: "business",
	"no-price": "neutral",
	unmatched: "error"
};
/**
* Render the provider/model breakdown panel.
* @param props - aggregated rows and translator.
* @returns breakdown panel element.
*/
function BreakdownTable({ rows, t }) {
	const orderedRows = sortBreakdownRows(rows);
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		className: "dsh-ai-usage-panel dsh-ai-usage-tablePanel",
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			className: "dsh-ai-usage-panelHead",
			children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
				className: "dsh-ai-usage-panelTitle",
				children: t("table.title")
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "dsh-ai-usage-panelMeta",
				children: t("table.rowCount", { count: orderedRows.length })
			})]
		}), orderedRows.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			className: "dsh-ai-usage-empty",
			children: t("table.empty")
		}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			className: "dsh-ai-usage-tableWrap",
			children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
				className: "dsh-ai-usage-table",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
						scope: "col",
						children: t("table.provider")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
						scope: "col",
						children: t("table.model")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
						scope: "col",
						className: "dsh-ai-usage-num",
						children: t("table.requests")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
						scope: "col",
						className: "dsh-ai-usage-num",
						children: t("table.inputTokens")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
						scope: "col",
						className: "dsh-ai-usage-num",
						children: t("table.outputTokens")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
						scope: "col",
						className: "dsh-ai-usage-num",
						children: t("table.cacheTokens")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
						scope: "col",
						className: "dsh-ai-usage-num",
						children: t("table.cost")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
						scope: "col",
						children: t("table.status")
					})
				] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tbody", { children: orderedRows.map((row) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
						className: "dsh-ai-usage-tdName",
						children: row.provider
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
						className: "dsh-ai-usage-tdModel",
						children: row.model
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
						className: "dsh-ai-usage-num",
						children: formatInteger(row.requests)
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
						className: "dsh-ai-usage-num",
						children: formatTokens(row.inputTokens)
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
						className: "dsh-ai-usage-num",
						children: formatTokens(row.outputTokens)
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("td", {
						className: "dsh-ai-usage-num",
						children: [
							formatTokens(row.cacheReadTokens),
							" / ",
							formatTokens(row.cacheWriteTokens)
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
						className: "dsh-ai-usage-num",
						children: formatBreakdownCost(row)
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "dsh-ai-usage-badge",
						"data-tone": STATUS_TONES[row.pricingStatus],
						title: row.matchedProviderId !== void 0 && row.matchedModelId !== void 0 ? `${row.matchedProviderId} / ${row.matchedModelId}` : void 0,
						children: t(STATUS_KEYS[row.pricingStatus])
					}) })
				] }, `${row.provider}\u0000${row.model}`)) })]
			})
		})]
	});
}

// src/client/components/FilterBar.tsx
const RANGES = [
	"24h",
	"7d",
	"30d",
	"custom"
];
const GRANULARITIES = ["hour", "day"];
/**
* Render the filter controls for the usage query.
* @param props - current value, available options, change callback, translator.
* @returns filter bar element.
*/
function FilterBar({ value, filters, onChange, t }) {
	const rangeProblem = customRangeProblem(value);
	const rangeProblemKey = rangeProblem === "missing" ? "filter.customRangeMissing" : rangeProblem === "order" ? "filter.customRangeOrder" : "filter.customRangeInvalid";
	const modelOptions = value.provider !== "" ? filters.modelsByProvider[value.provider] ?? [] : filters.models;
	const providerChoices = value.provider !== "" && !filters.providers.includes(value.provider) ? [value.provider, ...filters.providers] : filters.providers;
	const modelChoices = value.model !== "" && !modelOptions.includes(value.model) ? [value.model, ...modelOptions] : modelOptions;
	const selectRange = (range) => {
		onChange({
			...value,
			range,
			granularity: defaultGranularity(range)
		});
	};
	const selectProvider = (provider) => {
		const providerModels = provider !== "" ? filters.modelsByProvider[provider] ?? [] : filters.models;
		const model = value.model !== "" && !providerModels.includes(value.model) ? "" : value.model;
		onChange({
			...value,
			provider,
			model
		});
	};
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		className: "dsh-ai-usage-filters",
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "dsh-ai-usage-filterGroup",
				role: "group",
				"aria-label": t("filter.rangeLabel"),
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "dsh-ai-usage-filterTabs",
					children: RANGES.map((range) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: `dsh-ai-usage-chip${value.range === range ? " dsh-ai-usage-chipActive" : ""}`,
						"aria-pressed": value.range === range,
						onClick: () => {
							selectRange(range);
						},
						children: t(`filter.range.${range}`)
					}, range))
				}), value.range === "custom" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "dsh-ai-usage-customRange",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							className: "dsh-ai-usage-input",
							type: "date",
							"aria-label": t("filter.startDate"),
							value: value.startDate,
							"aria-invalid": rangeProblem !== null,
							onChange: (event) => {
								onChange({
									...value,
									startDate: event.target.value
								});
							}
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "dsh-ai-usage-rangeDash",
							"aria-hidden": "true",
							children: "–"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							className: "dsh-ai-usage-input",
							type: "date",
							"aria-label": t("filter.endDate"),
							value: value.endDate,
							"aria-invalid": rangeProblem !== null,
							onChange: (event) => {
								onChange({
									...value,
									endDate: event.target.value
								});
							}
						})
					]
				}) : null]
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "dsh-ai-usage-filterDivider",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "dsh-ai-usage-filterGroup",
				role: "group",
				"aria-label": t("filter.granularityLabel"),
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "dsh-ai-usage-filterTabs",
					children: GRANULARITIES.map((granularity) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: `dsh-ai-usage-chip${value.granularity === granularity ? " dsh-ai-usage-chipActive" : ""}`,
						"aria-pressed": value.granularity === granularity,
						onClick: () => {
							onChange({
								...value,
								granularity
							});
						},
						children: t(`filter.granularity.${granularity}`)
					}, granularity))
				})
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "dsh-ai-usage-filterDivider",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "dsh-ai-usage-filterGroup",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
					className: "dsh-ai-usage-select",
					"aria-label": t("filter.providerLabel"),
					value: value.provider,
					onChange: (event) => {
						selectProvider(event.target.value);
					},
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
						value: "",
						children: t("filter.providerAll")
					}), providerChoices.map((provider) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
						value: provider,
						children: provider
					}, provider))]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
					className: "dsh-ai-usage-select",
					"aria-label": t("filter.modelLabel"),
					value: value.model,
					onChange: (event) => {
						onChange({
							...value,
							model: event.target.value
						});
					},
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
						value: "",
						children: t("filter.modelAll")
					}), modelChoices.map((model) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
						value: model,
						children: model
					}, model))]
				})]
			}),
			rangeProblem === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: "dsh-ai-usage-filterHint",
				role: "alert",
				children: t(rangeProblemKey)
			})
		]
	});
}

// src/client/components/SummaryCards.tsx
/**
* Render the compact usage summary strip.
* @param props - query summary, cost coverage, translator.
* @returns summary strip element.
*/
function SummaryCards({ summary, costCoverage, t }) {
	const promptTokens = summary.inputTokens + summary.cacheReadTokens + summary.cacheWriteTokens;
	const costNote = costCoverage === "partial" ? t("summary.knownOnly") : costCoverage === "none" ? t("summary.costUnknown") : null;
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		className: "dsh-ai-usage-summary",
		"aria-label": t("summary.aria"),
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "dsh-ai-usage-stat",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "dsh-ai-usage-statLabel",
						children: t("summary.totalTokens")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "dsh-ai-usage-statValue",
						children: formatTokens(summary.totalTokens)
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
						className: "dsh-ai-usage-statDetails",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", {
								className: "dsh-ai-usage-detailsSummary",
								children: t("summary.details")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
								className: "dsh-ai-usage-split",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "dsh-ai-usage-splitItem",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("summary.input") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: formatTokens(summary.inputTokens) })]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "dsh-ai-usage-splitItem",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("summary.output") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: formatTokens(summary.outputTokens) })]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "dsh-ai-usage-splitItem",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("summary.cacheRead") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: formatTokens(summary.cacheReadTokens) })]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "dsh-ai-usage-splitItem",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("summary.cacheWrite") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: formatTokens(summary.cacheWriteTokens) })]
									})
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "dsh-ai-usage-statMeta",
								children: t("summary.cacheDetail", {
									read: formatTokens(summary.cacheReadTokens),
									prompt: formatTokens(promptTokens)
								})
							})
						]
					})
				]
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "dsh-ai-usage-stat",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "dsh-ai-usage-statLabel",
					children: t("summary.cost")
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
					className: "dsh-ai-usage-statValueRow",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "dsh-ai-usage-statValue",
						children: formatCoverageCost(summary.costUsd, costCoverage)
					}), costNote === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "dsh-ai-usage-statNote",
						children: costNote
					})]
				})]
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "dsh-ai-usage-stat",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "dsh-ai-usage-statLabel",
					children: t("summary.requests")
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "dsh-ai-usage-statValue",
					children: formatInteger(summary.requests)
				})]
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "dsh-ai-usage-stat",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "dsh-ai-usage-statLabel",
					children: t("summary.cacheHitRate")
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "dsh-ai-usage-statValue",
					children: formatPercent(summary.cacheHitRate)
				})]
			})
		]
	});
}

// src/client/chart-scale.ts
function niceStep(span) {
	if (!Number.isFinite(span) || span <= 0) return 1;
	const raw = span / 4;
	const power = 10 ** Math.floor(Math.log10(raw));
	const fraction = raw / power;
	return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10) * power;
}
/**
* Build evenly spaced axis ticks and the rounded axis maximum.
* @param maxValue - largest plotted value.
* @param metric - token counts or USD cost.
* @returns axis maximum, tick step, and ascending tick values.
*/
function buildChartTicks(maxValue, metric) {
	if (!Number.isFinite(maxValue) || maxValue <= 0) return metric === "tokens" ? {
		max: 1,
		step: 1,
		ticks: [0, 1]
	} : {
		max: 1,
		step: .5,
		ticks: [
			0,
			.5,
			1
		]
	};
	let step = niceStep(maxValue);
	if (metric === "tokens") step = Math.max(1, Math.ceil(step));
	const count = Math.max(1, Math.ceil(maxValue / step));
	return {
		max: count * step,
		step,
		ticks: Array.from({ length: count + 1 }, (_, index) => Number((index * step).toPrecision(12)))
	};
}
/**
* Format one y-axis label, choosing enough USD decimals for the tick step to
* keep every label distinct (e.g. `$0.002` rather than repeated `<$0.0001`).
* @param value - tick value.
* @param metric - token counts or USD cost.
* @param step - spacing between adjacent ticks.
* @returns axis label.
*/
function formatChartAxisValue(value, metric, step) {
	if (metric === "tokens") return formatTokens(value);
	if (!Number.isFinite(value)) return "$0";
	const decimals = Math.min(12, Math.max(2, Math.ceil(-Math.log10(Number.isFinite(step) && step > 0 ? step : 1)) + 1));
	const raw = value.toFixed(decimals);
	return `$${raw.includes(".") ? raw.replace(/0+$/, "").replace(/\.$/, "") : raw}`;
}
/**
* Whether the chart should plot a line rather than its empty state. Free rows
* are known quotes, so an all-zero cost with usage still plots a zero line;
* fully unknown cost ranges show the no-pricing state instead; no requests
* keep the empty state.
* @param metric - active chart perspective.
* @param seriesLength - number of series points in the range.
* @param coverage - cost-quote coverage of the breakdown.
* @returns true when the SVG chart should render.
*/
function chartHasData(metric, seriesLength, coverage) {
	if (seriesLength === 0 || coverage === "empty") return false;
	if (metric === "tokens") return true;
	return coverage === "full" || coverage === "partial";
}

// src/client/components/UsageBarChart.tsx
/**
* Native React + SVG bar chart. Each time bucket is one equal-width slot with
* a single bar growing upward from the zero baseline. The whole slot is a
* pointer/touch target and a keyboard-focusable element that shows the detail
* tooltip. The page owns the metric perspective so it survives remounts.
*/
const METRICS = ["tokens", "cost"];
const CHART_HEIGHT = 260;
const DEFAULT_CHART_WIDTH = 720;
const MIN_CHART_WIDTH = 280;
const PADDING = {
	top: 16,
	right: 16,
	bottom: 28,
	left: 64
};
const BAR_WIDTH_RATIO = .72;
const BAR_MAX_WIDTH = 36;
const BAR_MIN_HEIGHT = 1;
const TOOLTIP_ID = "dsh-ai-usage-bar-tooltip";
function pad2(value) {
	return String(value).padStart(2, "0");
}
function formatAxisTime(ms, granularity, spanMs) {
	const date = new Date(ms);
	if (granularity === "day") return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
	const time = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
	return spanMs > 864e5 ? `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${time}` : time;
}
function formatPointLabel(ms, granularity) {
	return granularity === "day" ? formatDateTimeLocal(ms).slice(0, 10) : formatDateTimeLocal(ms);
}
function buildXTicks(count, plotWidth) {
	if (count <= 0) return [];
	const maxLabels = Math.max(2, Math.floor(plotWidth / 90));
	if (count <= maxLabels) return Array.from({ length: count }, (_, index) => index);
	const indexes = /* @__PURE__ */ new Set();
	for (let step = 0; step < maxLabels; step += 1) indexes.add(Math.round(step / (maxLabels - 1) * (count - 1)));
	return [...indexes].sort((left, right) => left - right);
}
/**
* Render the trend panel for the active query.
* @param props - series points, granularity, controlled metric, change callback, coverage, translator.
* @returns chart panel element.
*/
function UsageBarChart({ series, granularity, metric, onMetricChange, costCoverage, t }) {
	const [width, setWidth] = (0, react.useState)(DEFAULT_CHART_WIDTH);
	const [hoverIndex, setHoverIndex] = (0, react.useState)(null);
	const [focusIndex, setFocusIndex] = (0, react.useState)(null);
	const [rovingIndex, setRovingIndex] = (0, react.useState)(0);
	const frameRef = (0, react.useRef)(null);
	const slotRefs = (0, react.useRef)([]);
	(0, react.useEffect)(() => {
		const node = frameRef.current;
		if (node === null) return;
		const update = () => {
			const measured = Math.round(node.clientWidth);
			const next = Math.max(MIN_CHART_WIDTH, measured > 0 ? measured : DEFAULT_CHART_WIDTH);
			setWidth((previous) => previous === next ? previous : next);
		};
		update();
		if (typeof ResizeObserver === "undefined") {
			window.addEventListener("resize", update);
			return () => {
				window.removeEventListener("resize", update);
			};
		}
		const observer = new ResizeObserver(update);
		observer.observe(node);
		return () => {
			observer.disconnect();
		};
	}, []);
	(0, react.useEffect)(() => {
		setHoverIndex(null);
		setFocusIndex(null);
		setRovingIndex(0);
	}, [series, metric]);
	const values = series.map((point) => metric === "tokens" ? point.totalTokens : point.costUsd);
	const hasData = chartHasData(metric, series.length, costCoverage);
	const plotWidth = Math.max(1, width - PADDING.left - PADDING.right);
	const plotHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom;
	const baseY = PADDING.top + plotHeight;
	const maxValue = values.reduce((max, value) => Math.max(max, value), 0);
	const { max: yMax, step: yStep, ticks } = buildChartTicks(maxValue, metric);
	const slotWidth = series.length > 0 ? plotWidth / series.length : plotWidth;
	const barWidth = Math.min(BAR_MAX_WIDTH, slotWidth * BAR_WIDTH_RATIO);
	const slotX = (index) => PADDING.left + index * slotWidth;
	const barX = (index) => slotX(index) + (slotWidth - barWidth) / 2;
	const barHeight = (value) => {
		if (!(value > 0)) return 0;
		return Math.max(BAR_MIN_HEIGHT, value / yMax * plotHeight);
	};
	const firstPoint = series[0];
	const lastPoint = series[series.length - 1];
	const spanMs = series.length > 1 && firstPoint !== void 0 && lastPoint !== void 0 ? lastPoint.bucketMs - firstPoint.bucketMs : 0;
	const xTicks = buildXTicks(series.length, plotWidth);
	const activeIndex = hoverIndex ?? focusIndex;
	const activePoint = activeIndex !== null ? series[activeIndex] : void 0;
	const activeSlotCenter = activeIndex !== null ? PADDING.left + (activeIndex + .5) * slotWidth : 0;
	const tooltipX = Math.min(Math.max(activeSlotCenter, 100), Math.max(100, width - 100));
	const zeroCost = metric === "cost" && costCoverage === "full" && hasData && values.every((value) => value <= 0);
	const lastIndex = Math.max(0, series.length - 1);
	const effectiveRovingIndex = Math.min(rovingIndex, lastIndex);
	const emptyMessage = metric === "tokens" ? t("chart.empty") : costCoverage === "none" ? t("chart.noPricing") : costCoverage === "empty" ? t("chart.empty") : t("chart.emptyCost");
	const activate = (index) => {
		setHoverIndex((previous) => previous === index ? previous : index);
	};
	const focusSlot = (index) => {
		setHoverIndex(null);
		setRovingIndex(index);
		setFocusIndex(index);
		const node = slotRefs.current[index];
		if (node !== null && node !== void 0) node.focus();
	};
	const handleSlotKeyDown = (event, index) => {
		let next;
		switch (event.key) {
			case "ArrowRight":
			case "ArrowDown":
				next = Math.min(lastIndex, index + 1);
				break;
			case "ArrowLeft":
			case "ArrowUp":
				next = Math.max(0, index - 1);
				break;
			case "Home":
				next = 0;
				break;
			case "End":
				next = lastIndex;
				break;
			default: return;
		}
		event.preventDefault();
		focusSlot(next);
	};
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		className: "dsh-ai-usage-panel dsh-ai-usage-barChartPanel",
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			className: "dsh-ai-usage-panelHead dsh-ai-usage-barChartHead",
			children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "dsh-ai-usage-filterTabs",
				role: "group",
				"aria-label": t("chart.ariaLabel"),
				children: METRICS.map((candidate) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: `dsh-ai-usage-chip${metric === candidate ? " dsh-ai-usage-chipActive" : ""}`,
					"aria-pressed": metric === candidate,
					onClick: () => {
						onMetricChange(candidate);
					},
					children: t(candidate === "tokens" ? "chart.tokens" : "chart.cost")
				}, candidate))
			})
		}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			className: "dsh-ai-usage-barChartContainer",
			children: [
				metric === "cost" && costCoverage === "partial" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: "dsh-ai-usage-barChartNote",
					children: t("summary.knownOnly")
				}) : null,
				zeroCost ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: "dsh-ai-usage-barChartNote",
					children: t("chart.allFree")
				}) : null,
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					ref: frameRef,
					className: "dsh-ai-usage-barChartFrame",
					children: !hasData ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "dsh-ai-usage-barChartEmpty",
						children: emptyMessage
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
						className: "dsh-ai-usage-barChartSvg",
						role: "group",
						"aria-label": t("chart.ariaLabel"),
						width,
						height: CHART_HEIGHT,
						viewBox: `0 0 ${width} ${CHART_HEIGHT}`,
						onPointerLeave: () => {
							setHoverIndex(null);
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", {
							"aria-hidden": "true",
							children: [
								ticks.map((tick) => {
									const y = PADDING.top + (1 - (yMax > 0 ? tick / yMax : 0)) * plotHeight;
									return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
										className: "dsh-ai-usage-gridLine",
										x1: PADDING.left,
										x2: PADDING.left + plotWidth,
										y1: y,
										y2: y
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
										className: "dsh-ai-usage-axisText",
										x: PADDING.left - 8,
										y,
										textAnchor: "end",
										dominantBaseline: "middle",
										children: formatChartAxisValue(tick, metric, yStep)
									})] }, tick);
								}),
								xTicks.map((index) => {
									const point = series[index];
									if (point === void 0) return null;
									const x = PADDING.left + (index + .5) * slotWidth;
									const anchor = index === 0 ? "start" : index === series.length - 1 ? "end" : "middle";
									return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
										className: "dsh-ai-usage-axisText",
										x,
										y: 252,
										textAnchor: anchor,
										children: formatAxisTime(point.bucketMs, granularity, spanMs)
									}, point.bucketMs);
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
									className: "dsh-ai-usage-barBaseline",
									x1: PADDING.left,
									x2: PADDING.left + plotWidth,
									y1: baseY,
									y2: baseY
								}),
								series.map((point, index) => {
									const height = barHeight(values[index] ?? 0);
									if (height <= 0) return null;
									return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
										className: `dsh-ai-usage-bar${activeIndex === index ? " dsh-ai-usage-barActive" : ""}`,
										x: barX(index),
										y: baseY - height,
										width: barWidth,
										height
									}, point.bucketMs);
								})
							]
						}), series.map((point, index) => {
							const active = activeIndex === index;
							return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
								ref: (node) => {
									slotRefs.current[index] = node;
								},
								className: "dsh-ai-usage-barSlot",
								x: slotX(index),
								y: PADDING.top,
								width: slotWidth,
								height: plotHeight,
								fill: "transparent",
								tabIndex: index === effectiveRovingIndex ? 0 : -1,
								role: "img",
								"aria-label": t("chart.slotAria", { time: formatPointLabel(point.bucketMs, granularity) }),
								"aria-describedby": active ? TOOLTIP_ID : void 0,
								onKeyDown: (event) => {
									handleSlotKeyDown(event, index);
								},
								onPointerEnter: () => {
									activate(index);
								},
								onPointerMove: () => {
									activate(index);
								},
								onPointerDown: () => {
									activate(index);
								},
								onPointerLeave: () => {
									setHoverIndex((previous) => previous === index ? null : previous);
								},
								onPointerCancel: () => {
									setHoverIndex((previous) => previous === index ? null : previous);
								},
								onFocus: () => {
									setHoverIndex(null);
									setFocusIndex((previous) => previous === index ? previous : index);
									setRovingIndex(index);
								},
								onBlur: () => {
									setFocusIndex((previous) => previous === index ? null : previous);
								}
							}, `slot-${point.bucketMs}`);
						})]
					}), activePoint !== void 0 && activeIndex !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						id: TOOLTIP_ID,
						className: "dsh-ai-usage-tooltip",
						style: { left: `${tooltipX}px` },
						role: "tooltip",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "dsh-ai-usage-tooltipTitle",
								children: formatPointLabel(activePoint.bucketMs, granularity)
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsh-ai-usage-tooltipRow",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("chart.totalTokens") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsh-ai-usage-tooltipValue",
									children: formatTokens(activePoint.totalTokens)
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsh-ai-usage-tooltipRow",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("summary.input") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsh-ai-usage-tooltipValue",
									children: formatTokens(activePoint.inputTokens)
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsh-ai-usage-tooltipRow",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("summary.output") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsh-ai-usage-tooltipValue",
									children: formatTokens(activePoint.outputTokens)
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsh-ai-usage-tooltipRow",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("summary.cacheRead") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsh-ai-usage-tooltipValue",
									children: formatTokens(activePoint.cacheReadTokens)
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsh-ai-usage-tooltipRow",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("summary.cacheWrite") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsh-ai-usage-tooltipValue",
									children: formatTokens(activePoint.cacheWriteTokens)
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsh-ai-usage-tooltipRow",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("chart.tooltipCost") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsh-ai-usage-tooltipValue",
									children: formatCoverageCost(activePoint.costUsd, costCoverage)
								})]
							}),
							costCoverage === "partial" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "dsh-ai-usage-tooltipNote",
								children: t("summary.knownOnly")
							}) : null
						]
					}) : null] })
				})
			]
		})]
	});
}

// src/client/components/UsagePage.tsx
/**
* The AI usage dashboard page: headings and refresh actions, filter bar,
* summary cards, trend chart, and provider/model breakdown table.
*/
function createInitialFilterValue() {
	const dates = initialRangeDates();
	return {
		range: "24h",
		granularity: "hour",
		startDate: dates.startDate,
		endDate: dates.endDate,
		provider: "",
		model: ""
	};
}
function messageOf(cause) {
	if (cause instanceof Error) return cause.message;
	return typeof cause === "string" ? cause : "";
}
/**
* Render the AI usage dashboard.
* @param props - injected translator and Host connection.
* @returns page element.
*/
function UsagePage({ t, connection }) {
	const [filter, setFilter] = (0, react.useState)(createInitialFilterValue);
	const [metric, setMetric] = (0, react.useState)("tokens");
	const [pricingOpen, setPricingOpen] = (0, react.useState)(false);
	const [state, dispatch] = (0, react.useReducer)(usageQueryReducer, void 0, createUsageQueryState);
	const [reloadTick, setReloadTick] = (0, react.useState)(0);
	const requestSeq = (0, react.useRef)(0);
	const pricingInFlight = (0, react.useRef)(false);
	const tzOffsetMinutes = -(/* @__PURE__ */ new Date()).getTimezoneOffset();
	(0, react.useEffect)(() => {
		if (customRangeProblem(filter) !== null) return;
		const params = buildUsageQueryParams(filter, Date.now(), tzOffsetMinutes);
		if (params === null) return;
		const seq = requestSeq.current + 1;
		requestSeq.current = seq;
		const key = usageQueryKey(filter, tzOffsetMinutes);
		const controller = new AbortController();
		dispatch({
			type: "query/start",
			key,
			seq
		});
		queryUsage({ connection }, params, controller.signal).then((result) => {
			if (controller.signal.aborted) return;
			dispatch({
				type: "query/success",
				key,
				seq,
				params,
				result
			});
		}).catch((cause) => {
			if (controller.signal.aborted) return;
			setPricingOpen(false);
			dispatch({
				type: "query/failure",
				key,
				seq,
				message: messageOf(cause)
			});
		});
		return () => {
			controller.abort();
		};
	}, [
		connection,
		filter,
		reloadTick,
		tzOffsetMinutes
	]);
	const handleRefreshPricing = async () => {
		if (pricingInFlight.current) return;
		pricingInFlight.current = true;
		dispatch({ type: "pricing/start" });
		try {
			const refreshed = await refreshPricing({ connection }, true);
			if (!pricingRefreshSucceeded(refreshed)) {
				setPricingOpen(false);
				dispatch({
					type: "pricing/failure",
					message: ""
				});
				return;
			}
			dispatch({
				type: "pricing/success",
				meta: {
					fetchedAt: refreshed.fetchedAt,
					modelCount: refreshed.modelCount
				}
			});
			setReloadTick((tick) => tick + 1);
		} catch (cause) {
			setPricingOpen(false);
			dispatch({
				type: "pricing/failure",
				message: messageOf(cause)
			});
		} finally {
			pricingInFlight.current = false;
		}
	};
	const rangeProblem = customRangeProblem(filter);
	const currentKey = usageQueryKey(filter, tzOffsetMinutes);
	const visible = rangeProblem === null ? selectVisibleSnapshot(state, currentKey) : null;
	const costCoverage = computeCostCoverage(visible === null ? [] : visible.result.breakdown);
	const filterOptions = selectFilterOptions(state);
	const pending = rangeProblem === null && selectPending(state, currentKey);
	const loadError = rangeProblem === null ? selectLoadError(state, currentKey) : null;
	const pricingMeta = selectPricingMeta(state);
	const pricingText = pricingMeta.fetchedAt === null ? t("summary.pricingNotFetched") : t("summary.pricingUpdated", { time: formatDateTimeLocal(pricingMeta.fetchedAt) });
	const pricingDetail = pricingMeta.modelCount > 0 ? t("summary.pricingModels", { count: pricingMeta.modelCount }) : null;
	const pricingError = state.pricingError;
	const errorKind = loadError !== null ? "load" : pricingError !== null ? "pricing" : null;
	const errorMessage = loadError !== null ? loadError : pricingError ?? "";
	const handleRetry = () => {
		if (loadError === null && pricingError !== null) {
			handleRefreshPricing();
			return;
		}
		setReloadTick((tick) => tick + 1);
	};
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
		className: "dsh-ai-usage-page",
		children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			className: "dsh-ai-usage-scroll",
			children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "dsh-ai-usage-content",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
						className: "dsh-ai-usage-heading",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h1", { children: t("page.title") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "dsh-ai-usage-actions",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
								className: "dsh-ai-usage-pricingDetails",
								open: pricingOpen,
								onToggle: (event) => {
									setPricingOpen(event.currentTarget.open);
								},
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", {
									className: "dsh-ai-usage-pricingSummary",
									children: t("action.updatePricing")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "dsh-ai-usage-pricingPanel",
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: pricingText }),
										pricingDetail === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "dsh-ai-usage-pricingMeta",
											children: pricingDetail
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: "dsh-ai-usage-button",
											onClick: () => {
												handleRefreshPricing();
											},
											disabled: state.refreshingPricing,
											children: state.refreshingPricing ? t("action.refreshingPricing") : t("action.refreshPricing")
										})
									]
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "dsh-ai-usage-button dsh-ai-usage-buttonPrimary",
								onClick: () => {
									setReloadTick((tick) => tick + 1);
								},
								disabled: pending || rangeProblem !== null,
								children: pending ? t("action.refreshingData") : t("action.refreshData")
							})]
						})]
					}),
					errorKind === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "dsh-ai-usage-error",
						role: "alert",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: "dsh-ai-usage-errorText",
							children: [errorKind === "pricing" ? t("page.pricingError") : t("page.loadError"), errorMessage === "" ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsh-ai-usage-errorDetail",
								children: ` ${errorMessage}`
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: "dsh-ai-usage-button",
							onClick: handleRetry,
							children: t("action.retry")
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FilterBar, {
						value: filter,
						filters: filterOptions,
						onChange: setFilter,
						t
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "dsh-ai-usage-body",
						"aria-busy": pending,
						children: visible === null ? pending ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "dsh-ai-usage-loading",
							role: "status",
							children: t("page.loading")
						}) : null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SummaryCards, {
								summary: visible.result.summary,
								costCoverage,
								t
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(UsageBarChart, {
								series: visible.result.series,
								granularity: visible.params.granularity,
								metric,
								onMetricChange: setMetric,
								costCoverage,
								t
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(BreakdownTable, {
								rows: visible.result.breakdown,
								t
							})
						] })
					})
				]
			})
		})
	});
}

// locale/en.json
var en_default = {
	meta: {
		"title": "AI Usage",
		"description": "Tracks token consumption and estimated API cost across providers and models, with hourly and daily trend charts and filters.",
		"detail": "docs/DETAIL.md"
	},
	nav: { "title": "AI Usage" },
	page: {
		"title": "AI Usage",
		"loading": "Loading usage data…",
		"loadError": "Could not load usage data.",
		"pricingError": "Could not refresh the pricing catalog."
	},
	action: {
		"updatePricing": "Update pricing",
		"refreshPricing": "Refresh pricing",
		"refreshingPricing": "Refreshing pricing…",
		"refreshData": "Refresh data",
		"refreshingData": "Refreshing…",
		"retry": "Retry"
	},
	filter: {
		"rangeLabel": "Time range",
		"range": {
			"24h": "24h",
			"7d": "7d",
			"30d": "30d",
			"custom": "Custom"
		},
		"granularityLabel": "Granularity",
		"granularity": {
			"hour": "Hourly",
			"day": "Daily"
		},
		"providerLabel": "Provider",
		"providerAll": "All providers",
		"modelLabel": "Model",
		"modelAll": "All models",
		"startDate": "Start date",
		"endDate": "End date",
		"customRangeMissing": "Select both a start date and an end date.",
		"customRangeInvalid": "Select valid start and end dates.",
		"customRangeOrder": "The start date must not be after the end date."
	},
	summary: {
		"aria": "Usage summary",
		"totalTokens": "Total tokens",
		"cost": "Estimated cost (USD)",
		"requests": "Requests",
		"cacheHitRate": "Cache hit rate",
		"details": "Details",
		"input": "Input",
		"output": "Output",
		"cacheRead": "Cache read",
		"cacheWrite": "Cache write",
		"pricingUpdated": "Pricing updated {time}",
		"pricingNotFetched": "Pricing catalog not loaded",
		"pricingModels": "Models: {count}",
		"cacheDetail": "{read} read / {prompt} prompt",
		"knownOnly": "Known prices only",
		"costUnknown": "No pricing available"
	},
	chart: {
		"ariaLabel": "Usage bar chart",
		"slotAria": "Usage at {time}",
		"tokens": "Token usage",
		"cost": "Estimated cost (USD)",
		"empty": "No usage in this range.",
		"emptyCost": "No estimated cost in this range.",
		"totalTokens": "Total tokens",
		"tooltipCost": "Estimated cost",
		"noPricing": "No pricing available",
		"allFree": "Estimated cost for this period: $0.00"
	},
	table: {
		"title": "Breakdown",
		"rowCount": "Rows: {count}",
		"provider": "Provider",
		"model": "Model",
		"requests": "Requests",
		"inputTokens": "Input tokens",
		"outputTokens": "Output tokens",
		"cacheTokens": "Cache tokens (read / write)",
		"cost": "Estimated cost (USD)",
		"status": "Pricing status",
		"empty": "No usage matches the current filters.",
		"statusValue": {
			"matched": "Matched",
			"reference": "Reference price",
			"free": "Free",
			"noPrice": "No price",
			"unmatched": "Unmatched"
		}
	}
};

// locale/zh.json
var zh_default = {
	meta: {
		"title": "AI 用量",
		"description": "统计不同 Provider 与模型的 Token 消耗量及 API 预估费用，提供按小时/按天筛选与趋势图表。",
		"detail": "docs/DETAIL.md"
	},
	nav: { "title": "AI 用量" },
	page: {
		"title": "AI 用量",
		"loading": "正在加载用量数据…",
		"loadError": "无法加载用量数据。",
		"pricingError": "无法刷新价格表。"
	},
	action: {
		"updatePricing": "更新价格",
		"refreshPricing": "刷新价格表",
		"refreshingPricing": "正在刷新价格表…",
		"refreshData": "刷新数据",
		"refreshingData": "正在刷新…",
		"retry": "重试"
	},
	filter: {
		"rangeLabel": "时间范围",
		"range": {
			"24h": "24h",
			"7d": "7d",
			"30d": "30d",
			"custom": "自定义"
		},
		"granularityLabel": "粒度",
		"granularity": {
			"hour": "按小时",
			"day": "按天"
		},
		"providerLabel": "Provider",
		"providerAll": "全部 Provider",
		"modelLabel": "模型",
		"modelAll": "全部模型",
		"startDate": "开始日期",
		"endDate": "结束日期",
		"customRangeMissing": "请选择开始日期和结束日期。",
		"customRangeInvalid": "请选择有效的开始日期和结束日期。",
		"customRangeOrder": "开始日期不能晚于结束日期。"
	},
	summary: {
		"aria": "用量概览",
		"totalTokens": "总 Token",
		"cost": "预估费用 (USD)",
		"requests": "请求次数",
		"cacheHitRate": "缓存命中率",
		"details": "明细",
		"input": "输入",
		"output": "输出",
		"cacheRead": "缓存读",
		"cacheWrite": "缓存写",
		"pricingUpdated": "价格表更新于 {time}",
		"pricingNotFetched": "价格表尚未加载",
		"pricingModels": "模型数：{count}",
		"cacheDetail": "缓存读 {read} / 输入总量 {prompt}",
		"knownOnly": "仅含已知报价",
		"costUnknown": "无报价"
	},
	chart: {
		"ariaLabel": "用量柱状图",
		"slotAria": "{time} 用量",
		"tokens": "Token 消耗",
		"cost": "预估费用 (USD)",
		"empty": "该时间范围内暂无用量。",
		"emptyCost": "该时间范围内暂无预估费用。",
		"totalTokens": "总 Token",
		"tooltipCost": "预估费用",
		"noPricing": "无报价",
		"allFree": "该区间预估费用为 $0.00"
	},
	table: {
		"title": "明细",
		"rowCount": "共 {count} 行",
		"provider": "Provider",
		"model": "模型",
		"requests": "请求数",
		"inputTokens": "输入 Token",
		"outputTokens": "输出 Token",
		"cacheTokens": "缓存 Token（读 / 写）",
		"cost": "预估费用 (USD)",
		"status": "定价状态",
		"empty": "当前筛选条件下暂无用量数据。",
		"statusValue": {
			"matched": "已匹配",
			"reference": "参考官方价",
			"free": "免费",
			"noPrice": "无价格",
			"unmatched": "未匹配"
		}
	}
};

// src/client/locales.ts
/**
* Locale dictionaries for the AI usage dashboard.
*
* The `locale/en.json` and `locale/zh.json` files are the single source of
* truth: nested objects are flattened to dot-separated keys (`page.title`,
* `filter.range.24h`, ...) so the same files also serve the package metadata.
*/
/** Locale namespace owned by this plugin. */
const NS = "aiUsage";
function flatten(value, prefix, out) {
	if (typeof value === "string") {
		if (prefix !== "") out[prefix] = value;
		return out;
	}
	if (typeof value === "object" && value !== null && !Array.isArray(value)) for (const [key, child] of Object.entries(value)) flatten(child, prefix === "" ? key : `${prefix}.${key}`, out);
	return out;
}
/** Flat dictionaries keyed by built-in locale id. */
const dictionaries = {
	en: flatten(en_default, "", {}),
	zh: flatten(zh_default, "", {})
};

// src/client/styles.ts
/**
* Scoped stylesheet for the AI usage dashboard.
*
* Every selector is prefixed with `.dsh-ai-usage-` and every color, radius,
* and font uses the host's `--dsw-*` / `--ds-*` theme variables so light and
* dark themes work without plugin-specific overrides. The sheet is injected by
* `installStyles()` and removed by the disposer when the plugin unloads.
*/
const MONO_FONT = "var(--dsw-font-mono, var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace))";
const USAGE_PAGE_CSS = `
.dsh-ai-usage-page {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 1.6;
}

.dsh-ai-usage-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  scrollbar-gutter: stable;
}

.dsh-ai-usage-content {
  box-sizing: border-box;
  width: 100%;
  max-width: calc(960px + 2 * clamp(24px, 4vw, 48px));
  min-height: 100%;
  margin: 0 auto;
  padding: 0 clamp(24px, 4vw, 48px) 32px;
}

.dsh-ai-usage-heading {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 20px;
  margin-bottom: 16px;
  container-type: inline-size;
}

.dsh-ai-usage-heading h1 {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 20px;
  font-weight: 500;
  line-height: 28px;
}

.dsh-ai-usage-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.dsh-ai-usage-pricingDetails {
  position: relative;
  flex: none;
}

.dsh-ai-usage-pricingSummary {
  box-sizing: border-box;
  height: 32px;
  padding: 0 8px 0 4px;
  border-radius: var(--dsw-radius-md);
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 32px;
  white-space: nowrap;
  list-style-position: inside;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-pricingSummary:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-pricingDetails[open] .dsh-ai-usage-pricingSummary {
  color: var(--dsw-alias-label-primary);
}

.dsh-ai-usage-pricingPanel {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 3;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  box-sizing: border-box;
  min-width: 210px;
  max-width: min(260px, calc(100vw - 40px));
  padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}

.dsh-ai-usage-pricingPanel p {
  margin: 0;
}

.dsh-ai-usage-pricingMeta {
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-pricingPanel .dsh-ai-usage-button {
  height: 28px;
  padding: 0 10px;
  font-size: 12px;
}

.dsh-ai-usage-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  height: 32px;
  padding: 0 12px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-button:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-button:active:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-active);
}

.dsh-ai-usage-button:disabled {
  opacity: 0.55;
  cursor: default;
}

.dsh-ai-usage-button:focus-visible,
.dsh-ai-usage-chip:focus-visible,
.dsh-ai-usage-input:focus-visible,
.dsh-ai-usage-select:focus-visible,
.dsh-ai-usage-pricingSummary:focus-visible,
.dsh-ai-usage-detailsSummary:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.dsh-ai-usage-buttonPrimary {
  border-color: transparent;
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
}

@media (hover: hover) {
  .dsh-ai-usage-buttonPrimary:hover:not(:disabled) {
    background: var(--dsw-alias-button-primary-hover);
    color: var(--dsw-alias-label-primary-foreground);
  }
}

.dsh-ai-usage-error {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  box-sizing: border-box;
  margin-bottom: 12px;
  padding: 10px 12px;
  border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 30%, transparent);
  border-radius: var(--dsw-radius-md);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
}

.dsh-ai-usage-errorText {
  min-width: 0;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-errorDetail {
  color: var(--dsw-alias-label-secondary);
}

.dsh-ai-usage-error .dsh-ai-usage-button {
  flex: none;
  height: 28px;
  padding: 0 10px;
  font-size: 12px;
}

.dsh-ai-usage-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  margin-bottom: 12px;
}

.dsh-ai-usage-filterGroup {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.dsh-ai-usage-filterTabs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.dsh-ai-usage-filterDivider {
  width: 0.5px;
  height: 18px;
  background: var(--dsw-alias-border-l3);
}

.dsh-ai-usage-chip {
  display: inline-flex;
  flex: none;
  align-items: center;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-chip:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-secondary);
  }
}

.dsh-ai-usage-chip.dsh-ai-usage-chipActive {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}

.dsh-ai-usage-customRange {
  display: flex;
  align-items: center;
  gap: 6px;
}

.dsh-ai-usage-rangeDash {
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-input,
.dsh-ai-usage-select {
  box-sizing: border-box;
  height: 30px;
  padding: 0 8px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  accent-color: var(--dsw-alias-state-business-primary);
}

@media (hover: hover) {
  .dsh-ai-usage-input:hover,
  .dsh-ai-usage-select:hover {
    border-color: var(--dsw-alias-border-l2);
  }
}

.dsh-ai-usage-input:focus,
.dsh-ai-usage-select:focus {
  border-color: var(--dsw-alias-state-business-primary);
  outline: none;
}

.dsh-ai-usage-input[aria-invalid='true'] {
  border-color: var(--dsw-alias-state-error-primary);
}

.dsh-ai-usage-filterHint {
  flex-basis: 100%;
  margin: 0;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 18px;
}

.dsh-ai-usage-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.dsh-ai-usage-loading {
  padding: 36px 20px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 14px;
  text-align: center;
}

.dsh-ai-usage-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  box-sizing: border-box;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-settings-card-fill);
}

.dsh-ai-usage-stat {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  min-width: 0;
  padding: 10px 14px;
}

.dsh-ai-usage-stat + .dsh-ai-usage-stat {
  border-left: 0.5px solid var(--dsw-alias-border-l4);
}

.dsh-ai-usage-statLabel {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}

.dsh-ai-usage-statValueRow {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  min-width: 0;
  margin-top: 2px;
}

.dsh-ai-usage-statValue {
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-size: 18px;
  font-weight: 500;
  line-height: 24px;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-statNote {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
}

.dsh-ai-usage-statDetails {
  margin-top: 2px;
}

.dsh-ai-usage-detailsSummary {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11.5px;
  line-height: 18px;
  list-style-position: inside;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-detailsSummary:hover {
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-statDetails[open] .dsh-ai-usage-detailsSummary {
  color: var(--dsw-alias-label-primary);
}

.dsh-ai-usage-split {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px 8px;
  margin: 6px 0 0;
}

.dsh-ai-usage-splitItem {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
  font-size: 11px;
  line-height: 16px;
}

.dsh-ai-usage-splitItem dt {
  color: var(--dsw-alias-label-tertiary);
  white-space: nowrap;
}

.dsh-ai-usage-splitItem dd {
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-family: ${MONO_FONT};
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.dsh-ai-usage-statMeta {
  margin: 4px 0 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
}

.dsh-ai-usage-panel {
  min-width: 0;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-settings-card-fill);
}

.dsh-ai-usage-panelHead {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  box-sizing: border-box;
  min-height: 36px;
  padding: 8px 12px;
}

.dsh-ai-usage-barChartHead {
  justify-content: flex-start;
  min-height: 34px;
  padding: 8px 12px 4px;
}

.dsh-ai-usage-panelTitle {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  font-weight: 500;
  line-height: 20px;
}

.dsh-ai-usage-panelMeta {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
}

.dsh-ai-usage-barChartContainer {
  padding: 0 10px 10px;
}

.dsh-ai-usage-barChartNote {
  margin: 0 0 6px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
}

.dsh-ai-usage-barChartFrame {
  position: relative;
  min-width: 0;
}

.dsh-ai-usage-barChartSvg {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
  touch-action: pan-y;
}

.dsh-ai-usage-barChartEmpty {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 220px;
  padding: 24px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 13px;
  text-align: center;
}

.dsh-ai-usage-axisText {
  fill: var(--dsw-alias-label-tertiary);
  font-family: inherit;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.dsh-ai-usage-gridLine {
  stroke: var(--dsw-alias-border-l4);
  stroke-width: 1;
}

.dsh-ai-usage-barBaseline {
  stroke: var(--dsw-alias-border-l3);
  stroke-width: 1;
}

.dsh-ai-usage-bar {
  fill: color-mix(in srgb, var(--dsw-alias-state-business-primary) 72%, transparent);
}

.dsh-ai-usage-bar.dsh-ai-usage-barActive {
  fill: var(--dsw-alias-state-business-primary);
}

.dsh-ai-usage-barSlot {
  fill: transparent;
  pointer-events: all;
  cursor: default;
  outline: none;
}

.dsh-ai-usage-barSlot:focus-visible {
  stroke: var(--dsw-alias-state-business-primary);
  stroke-width: 1;
}

.dsh-ai-usage-tooltip {
  position: absolute;
  top: 8px;
  z-index: 2;
  box-sizing: border-box;
  min-width: 170px;
  max-width: calc(100% - 16px);
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
  pointer-events: none;
  transform: translateX(-50%);
}

.dsh-ai-usage-tooltipTitle {
  margin-bottom: 4px;
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
  white-space: nowrap;
}

.dsh-ai-usage-tooltipRow {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}

.dsh-ai-usage-tooltipValue {
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-variant-numeric: tabular-nums;
}

.dsh-ai-usage-tooltipNote {
  margin-top: 4px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
}

.dsh-ai-usage-tableWrap {
  overflow-x: auto;
  border-top: 0.5px solid var(--dsw-alias-border-l4);
}

.dsh-ai-usage-table {
  width: 100%;
  min-width: 860px;
  border-collapse: collapse;
  font-size: 13px;
  line-height: 20px;
}

.dsh-ai-usage-table th {
  padding: 8px 12px;
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-weight: 500;
  text-align: left;
  white-space: nowrap;
}

.dsh-ai-usage-table th.dsh-ai-usage-num {
  text-align: right;
}

.dsh-ai-usage-table td {
  padding: 10px 12px;
  border-top: 0.5px solid var(--dsw-alias-border-l4);
  color: var(--dsw-alias-label-primary);
  vertical-align: middle;
}

@media (hover: hover) {
  .dsh-ai-usage-table tbody tr:hover td {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsh-ai-usage-num {
  text-align: right;
  font-family: ${MONO_FONT};
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.dsh-ai-usage-tdName {
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}

.dsh-ai-usage-tdModel {
  min-width: 160px;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-badge {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 6px;
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 18px;
  white-space: nowrap;
}

.dsh-ai-usage-badge[data-tone='success'] {
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent);
  color: var(--dsw-alias-state-success-primary);
}

.dsh-ai-usage-badge[data-tone='warn'] {
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent);
  color: var(--dsw-alias-state-warn-primary);
}

.dsh-ai-usage-badge[data-tone='business'] {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, transparent);
  color: var(--dsw-alias-state-business-primary);
}

.dsh-ai-usage-badge[data-tone='error'] {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
  color: var(--dsw-alias-state-error-primary);
}

.dsh-ai-usage-empty {
  padding: 40px 20px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 13px;
  text-align: center;
}

@media (max-width: 767px) {
  .dsh-ai-usage-content {
    padding-inline: 20px;
  }

  .dsh-ai-usage-filterDivider {
    display: none;
  }

  .dsh-ai-usage-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .dsh-ai-usage-stat + .dsh-ai-usage-stat {
    border-left: 0;
  }

  .dsh-ai-usage-stat:nth-child(even) {
    border-left: 0.5px solid var(--dsw-alias-border-l4);
  }

  .dsh-ai-usage-stat:nth-child(n + 3) {
    border-top: 0.5px solid var(--dsw-alias-border-l4);
  }

  .dsh-ai-usage-actions {
    width: 100%;
    justify-content: space-between;
  }

  .dsh-ai-usage-pricingDetails {
    position: static;
  }

  .dsh-ai-usage-pricingPanel {
    top: calc(100% + 6px);
    left: 0;
    right: 0;
    width: auto;
    min-width: 0;
    max-width: none;
  }
}

@container (max-width: 480px) {
  .dsh-ai-usage-actions {
    width: 100%;
    justify-content: space-between;
  }

  .dsh-ai-usage-pricingDetails {
    position: static;
  }

  .dsh-ai-usage-pricingPanel {
    top: calc(100% + 6px);
    left: 0;
    right: 0;
    width: auto;
    min-width: 0;
    max-width: none;
  }
}
`;
const STYLE_ATTR = "data-dsh-ai-usage";
/**
* Inject the dashboard stylesheet into the document head.
* @returns a disposer removing the injected `<style>` element.
*/
function installStyles() {
	if (typeof document === "undefined" || document.head === null) return () => {};
	const style = document.createElement("style");
	style.setAttribute(STYLE_ATTR, "");
	style.textContent = USAGE_PAGE_CSS;
	document.head.appendChild(style);
	return () => {
		style.remove();
	};
}

// src/client/index.ts
/** Plugin identity used in diagnostics. */
const name = "ai-usage-client";
/** Required Client services: slot registry, locale registry, and Host RPC connection. */
const inject = [
	"slots",
	"locale",
	"connection"
];
const PANEL_ID = "ai-usage";
/**
* Mount the sidebar entry and the AI usage dashboard page.
* @param ctx - browser plugin context.
*/
function apply(ctx) {
	ctx.effect(() => ctx.locale.register(NS, dictionaries), "ai-usage: dictionaries");
	ctx.effect(() => installStyles(), "ai-usage: styles");
	const t = ctx.locale.bind(NS);
	ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
		name: "sidebar.panellist",
		id: PANEL_ID,
		order: 20,
		locale: NS,
		label: () => t("nav.title")
	}, SidebarIcon));
	ctx.slots.inject("main", () => ctx.slots.register({
		name: "main",
		key: PANEL_ID,
		locale: NS,
		inject: () => ({ connection: ctx.connection })
	}, UsagePage));
}

exports.apply = apply;
exports.inject = inject;
exports.name = name;
return module.exports; } });