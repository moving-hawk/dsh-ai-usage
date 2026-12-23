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

// src/client/range.ts
function pad2$4(value) {
	return String(value).padStart(2, "0");
}
/**
* Format a local date as the `YYYY-MM-DD` value consumed by the date picker.
* @param date - local date.
* @returns date picker value.
*/
function formatDateInput(date) {
	return `${date.getFullYear()}-${pad2$4(date.getMonth() + 1)}-${pad2$4(date.getDate())}`;
}
/**
* Format a local instant as the `YYYY-MM-DD HH:00` value consumed by hourly inputs.
* @param date - local date/time.
* @returns normalized date-hour string.
*/
function formatDateTimeHourInput(date) {
	return `${formatDateInput(date)} ${pad2$4(date.getHours())}:00`;
}
/**
* Split a stored `YYYY-MM-DD` or `YYYY-MM-DD HH:00` value into editable date
* and two-digit hour segments.
* @param value - current committed filter value.
* @param defaultHour - fallback hour (`0` for start, `23` for end).
* @returns date string and zero-padded hour string.
*/
function splitDateTimeInput(value, defaultHour) {
	const fallbackHour = pad2$4(Math.min(23, Math.max(0, Math.trunc(defaultHour))));
	const text = value.trim();
	const match = /^(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2})(?::\d{2})?)?$/.exec(text);
	if (match === null) return {
		date: "",
		hour: fallbackHour
	};
	const hour = match[2] === void 0 ? fallbackHour : pad2$4(Math.min(23, Math.max(0, Number(match[2]))));
	return {
		date: match[1],
		hour
	};
}
/**
* Convert a custom range value when switching between daily and hourly granularity.
* @param value - current `startDate` or `endDate` string.
* @param granularity - target granularity.
* @param defaultHour - hour to append when switching to hourly (`0` or `23`).
* @returns converted string, preserving empty or unparseable values as-is.
*/
function normalizeDateInputForGranularity(value, granularity, defaultHour) {
	const text = value.trim();
	if (text === "") return "";
	const match = /^(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2})(?::\d{2})?)?$/.exec(text);
	if (match === null) return value;
	const date = match[1];
	if (granularity === "day") return date;
	return `${date} ${match[2] === void 0 ? pad2$4(Math.min(23, Math.max(0, Math.trunc(defaultHour)))) : pad2$4(Math.min(23, Math.max(0, Number(match[2]))))}:00`;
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
* Parse a `YYYY-MM-DD` or `YYYY-MM-DD HH:00` local boundary into epoch milliseconds.
* For `YYYY-MM-DD`, start is `00:00:00.000` and end is `23:59:59.999`.
* For `YYYY-MM-DD HH:00`, start is `HH:00:00.000` and end is `HH:59:59.999`.
* @param value - date or date-hour input string.
* @param endOfPeriod - pick the last millisecond of the day/hour instead of its start.
* @returns epoch milliseconds, or `undefined` for a malformed value.
*/
function parseLocalDate(value, endOfPeriod) {
	const match = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):00)?$/.exec(value);
	if (match === null) return void 0;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const hourText = match[4];
	let hour;
	if (hourText !== void 0) {
		hour = Number(hourText);
		if (hour < 0 || hour > 23) return void 0;
	} else hour = endOfPeriod ? 23 : 0;
	const date = endOfPeriod ? new Date(year, month - 1, day, hour, 59, 59, 999) : new Date(year, month - 1, day, hour, 0, 0, 0);
	if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day || date.getHours() !== hour) return;
	return date.getTime();
}
/**
* Parse a two-digit (or shorter) hour entry, clamping values above `23` to `'23'`.
* Non-numeric or empty strings return `null`.
* @param raw - user-entered hour text.
* @returns zero-padded `'00'..'23'`, or `null` when invalid.
*/
function parseFlexibleHourInput(raw) {
	const text = raw.trim();
	if (!/^\d+$/.test(text)) return null;
	const hour = Number(text);
	if (!Number.isInteger(hour) || hour < 0) return null;
	return pad2$4(Math.min(hour, 23));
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
	if (input.range === "all") return {
		ok: true,
		startMs: 0,
		endMs: now
	};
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

// src/client/chart-brush.ts
const HOUR_MS$1 = 36e5;
const DAY_MS = 24 * HOUR_MS$1;
/**
* Inclusive end of one chart bucket. Hourly buckets last exactly one hour;
* daily buckets end at the last millisecond of the local calendar day so DST
* transitions and half-hour offsets resolve through the same local-date math
* as the custom range picker.
* @param bucketMs - start of the bucket in epoch milliseconds.
* @param granularity - chart bucket granularity.
* @returns inclusive end timestamp in epoch milliseconds.
*/
function brushBucketEndMs(bucketMs, granularity) {
	if (granularity === "hour") return bucketMs + HOUR_MS$1 - 1;
	return parseLocalDate(formatDateInput(new Date(bucketMs)), true) ?? bucketMs + DAY_MS - 1;
}
/**
* Map a plot x coordinate (in SVG viewBox units) to the bucket slot under it,
* clamped to the first/last slot when the pointer leaves the plot.
* @param x - pointer x in viewBox units.
* @param plotLeft - left edge of the first slot.
* @param slotWidth - width of one bucket slot.
* @param count - number of buckets.
* @returns bucket index in `[0, count - 1]`.
*/
function brushSlotIndexAt(x, plotLeft, slotWidth, count) {
	if (count <= 0) return 0;
	if (!(slotWidth > 0)) return 0;
	const index = Math.floor((x - plotLeft) / slotWidth);
	return Math.max(0, Math.min(count - 1, index));
}
/**
* Build an ordered selection between the pressed and current bucket indexes.
* @param series - chart series providing each bucket's start timestamp.
* @param anchorIndex - bucket where the drag started.
* @param targetIndex - bucket currently under the pointer.
* @param granularity - chart bucket granularity.
* @returns normalized selection, or `null` for an empty series.
*/
function buildBrushSelection(series, anchorIndex, targetIndex, granularity) {
	if (series.length === 0) return null;
	const lastIndex = series.length - 1;
	const clamp = (index) => Math.max(0, Math.min(lastIndex, index));
	const startIndex = clamp(Math.min(anchorIndex, targetIndex));
	const endIndex = clamp(Math.max(anchorIndex, targetIndex));
	const startPoint = series[startIndex];
	const endPoint = series[endIndex];
	if (startPoint === void 0 || endPoint === void 0) return null;
	return {
		startIndex,
		endIndex,
		startMs: startPoint.bucketMs,
		endMs: brushBucketEndMs(endPoint.bucketMs, granularity)
	};
}
/**
* Re-anchor a locked selection after the outer series changes (notably the
* `all` preset, whose bucket range can shrink after a provider/model/workdir
* filter). The selection keeps its original timestamps and merely refreshes
* its bucket indexes; when the start bucket no longer exists, the selection
* can no longer be represented and is cleared safely.
* @param series - new outer series.
* @param selection - previously locked selection.
* @param granularity - chart bucket granularity.
* @returns the realigned selection (possibly with a clamped end bucket), or `null` when the start bucket is gone.
*/
function realignBrushSelection(series, selection, granularity) {
	if (series.length === 0) return null;
	const startIndex = series.findIndex((point) => point.bucketMs === selection.startMs);
	if (startIndex < 0) return null;
	const exactEndIndex = series.findIndex((point) => brushBucketEndMs(point.bucketMs, granularity) === selection.endMs);
	if (exactEndIndex >= startIndex) return {
		startIndex,
		endIndex: exactEndIndex,
		startMs: selection.startMs,
		endMs: selection.endMs
	};
	let lastInside = -1;
	for (let index = startIndex; index < series.length; index += 1) {
		const point = series[index];
		if (point === void 0) break;
		if (brushBucketEndMs(point.bucketMs, granularity) <= selection.endMs) lastInside = index;
		else break;
	}
	if (lastInside < startIndex) return null;
	const endPoint = series[lastInside];
	if (endPoint === void 0) return null;
	return {
		startIndex,
		endIndex: lastInside,
		startMs: selection.startMs,
		endMs: brushBucketEndMs(endPoint.bucketMs, granularity)
	};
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
* Format a count for compact display: below 1000 as a plain integer, and from
* 1000 upward with K/M/B suffixes (for example `28,884` -> `28.9K`,
* `1,660` -> `1.66K`). Used for request counts in pills, popovers, and rows.
* @param n - non-negative count (fractions are rounded).
* @returns compact count string.
*/
function formatCompactCount(n) {
	if (!Number.isFinite(n)) return "0";
	const abs = Math.abs(n);
	const sign = n < 0 ? "-" : "";
	if (abs < 1e3) return `${sign}${Math.round(abs)}`;
	const kilo = abs / 1e3;
	if (abs < 1e6 && kilo < 1e3) {
		const decimals = kilo < 10 ? 2 : 1;
		const rounded = Number(kilo.toFixed(decimals));
		if (rounded < 1e3) return `${sign}${trimZeroFraction(rounded.toFixed(decimals))}K`;
	}
	const mega = Number((abs / 1e6).toFixed(2));
	if (abs < 1e9 && mega < 1e3) return `${sign}${trimZeroFraction(mega.toFixed(2))}M`;
	return `${sign}${trimZeroFraction((abs / 1e9).toFixed(2))}B`;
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
/**
* Format one standard API unit price (USD per 1M tokens) with a leading `$`
* and without trailing zeros, e.g. `$2.5`, `$10`, `$0.25`.
* @param rate - USD per 1M tokens.
* @returns compact unit-price string.
*/
function formatUnitPrice(rate) {
	if (!Number.isFinite(rate) || rate <= 0) return "$0";
	const rounded = Number(rate.toFixed(6));
	return `$${String(rounded)}`;
}
/**
* Format standard API unit prices as `input / output / cacheRead`, appending
* an independent `cacheWrite` price only when it differs from the input price.
* A missing cache-read quote falls back to the input price, matching billing.
* @param pricing - catalog unit prices from a breakdown row.
* @returns compact `$a / $b / $c` string.
*/
function formatUnitPricing(pricing) {
	const parts = [
		formatUnitPrice(pricing.input),
		formatUnitPrice(pricing.output),
		formatUnitPrice(pricing.cacheRead ?? pricing.input)
	];
	if (pricing.cacheWrite !== void 0 && pricing.cacheWrite !== pricing.input) parts.push(formatUnitPrice(pricing.cacheWrite));
	return parts.join(" / ");
}
function pad2$3(value) {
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
	return `${date.getFullYear()}-${pad2$3(date.getMonth() + 1)}-${pad2$3(date.getDate())} ${pad2$3(date.getHours())}:${pad2$3(date.getMinutes())}`;
}
/**
* Format an epoch millisecond value in the browser's local timezone as
* `MM-DD HH:mm`, for compact pricing-update hints.
* @param ms - epoch milliseconds.
* @returns local month-day and time label.
*/
function formatShortDateTimeLocal(ms) {
	if (!Number.isFinite(ms)) return "—";
	const date = new Date(ms);
	if (Number.isNaN(date.getTime())) return "—";
	return `${pad2$3(date.getMonth() + 1)}-${pad2$3(date.getDate())} ${pad2$3(date.getHours())}:${pad2$3(date.getMinutes())}`;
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

// src/shared/types.ts
/** Authenticated Host RPC channel shared by the Host and Client halves. */
const RPC_CHANNEL = "/ai-usage";
/** Host RPC endpoints exposed to the Client (channel-relative method names). */
const RPC_METHODS = {
	usageQuery: "usage.query",
	pricingRefresh: "pricing.refresh",
	pricingList: "pricing.list",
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
/** Empty catalog result used when the Host does not expose `pricing.list`. */
function emptyPricingListResult() {
	return {
		updatedAt: null,
		total: 0,
		matched: 0,
		items: []
	};
}
/**
* List models.dev catalog models and their unit prices.
*
* Older Hosts reject the unknown `pricing.list` method. The pricing card is a
* secondary view, so those failures degrade to an empty catalog instead of
* surfacing an error that would disrupt the usage dashboard.
* @param ctx - client context carrying its connection service.
* @param params - optional keyword and result limit.
* @param signal - optional cancellation for superseded search requests.
* @returns matching catalog items, or an empty result for an unsupported Host.
*/
async function listPricing(ctx, params = {}, signal) {
	try {
		return await invoke(ctx, RPC_METHODS.pricingList, params, signal);
	} catch (cause) {
		if (signal?.aborted) throw cause;
		return emptyPricingListResult();
	}
}

// src/client/table-order.ts
const BREAKDOWN_SORT_COLUMNS = [
	"requests",
	"input",
	"output",
	"cacheRead",
	"cacheHitRate",
	"total"
];
/** Next header sort state for a click: default -> desc -> asc -> default. */
function nextBreakdownSort(current, column) {
	if (current === null || current.column !== column) return {
		column,
		direction: "desc"
	};
	if (current.direction === "desc") return {
		column,
		direction: "asc"
	};
	return null;
}
function finiteTime(value) {
	return typeof value === "number" && Number.isFinite(value) ? value : void 0;
}
/** Previous default order: cost desc, total tokens desc, provider/model asc. */
function compareBaseRows(left, right) {
	if (left.costUsd !== right.costUsd) return right.costUsd - left.costUsd;
	if (left.totalTokens !== right.totalTokens) return right.totalTokens - left.totalTokens;
	if (left.provider !== right.provider) return left.provider < right.provider ? -1 : 1;
	if (left.model !== right.model) return left.model < right.model ? -1 : 1;
	return 0;
}
/**
* Default order: rows with a valid `lastUsedAt` come before rows without one,
* newest first among the dated rows; equal or absent timestamps fall back to
* the base order. Keeping the dated/undated split ahead of the base
* comparison makes this a strict weak order even for mixed legacy/new rows.
*/
function compareDefaultRows(left, right) {
	const leftTime = finiteTime(left.lastUsedAt);
	const rightTime = finiteTime(right.lastUsedAt);
	const leftDated = leftTime !== void 0;
	if (leftDated !== (rightTime !== void 0)) return leftDated ? -1 : 1;
	if (leftTime !== void 0 && rightTime !== void 0 && leftTime !== rightTime) return rightTime - leftTime;
	return compareBaseRows(left, right);
}
function costKnownOf(row) {
	return row.costKnown ?? !isUnknownPricingStatus(row.pricingStatus);
}
function cacheRateOf(row) {
	const denom = row.inputTokens + row.cacheReadTokens + row.cacheWriteTokens;
	if (!Number.isFinite(denom) || denom <= 0) return null;
	return row.cacheReadTokens / denom;
}
function finiteSortValue(value) {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function sortValueOf(row, column, metric) {
	if (column === "requests") return finiteSortValue(row.requests);
	if (column === "cacheHitRate") {
		const rate = cacheRateOf(row);
		return rate === null ? null : finiteSortValue(rate);
	}
	if (metric === "tokens") {
		if (column === "input") return finiteSortValue(row.inputTokens);
		if (column === "output") return finiteSortValue(row.outputTokens);
		if (column === "cacheRead") return finiteSortValue(row.cacheReadTokens);
		return finiteSortValue(row.totalTokens);
	}
	if (!costKnownOf(row)) return null;
	if (column === "total") return finiteSortValue(row.costUsd);
	const parts = row.costParts;
	if (parts === void 0) return null;
	if (column === "input") return finiteSortValue(parts.input);
	if (column === "output") return finiteSortValue(parts.output);
	return finiteSortValue(parts.cacheRead + parts.cacheWrite);
}
function compareBySort(left, right, sort, metric) {
	const leftValue = sortValueOf(left, sort.column, metric);
	const rightValue = sortValueOf(right, sort.column, metric);
	if (leftValue === null && rightValue === null) return compareBaseRows(left, right);
	if (leftValue === null) return 1;
	if (rightValue === null) return -1;
	if (leftValue !== rightValue) return sort.direction === "desc" ? rightValue - leftValue : leftValue - rightValue;
	return compareBaseRows(left, right);
}
/**
* Return a sorted copy of the rows.
* @param rows - breakdown rows (never mutated).
* @param sort - active header sort; `null` uses the default recent-first order.
* @param metric - active chart metric; decides which value the double-value columns sort by.
* @returns sorted copy.
*/
function sortBreakdownRows(rows, sort = null, metric = "tokens") {
	return [...rows].sort((left, right) => sort === null ? compareDefaultRows(left, right) : compareBySort(left, right, sort, metric));
}

// src/client/persisted-state.ts
/** Plugin-scoped preference key, versioned for future schema changes. */
const UI_PREFS_STORAGE_KEY = "dsh-ai-usage:ui-prefs:v1";
const RANGES$1 = [
	"24h",
	"7d",
	"30d",
	"all",
	"custom"
];
const GRANULARITIES$1 = ["hour", "day"];
const METRICS = ["tokens", "cost"];
const GROUP_BY_VALUES$1 = [
	"none",
	"model",
	"provider"
];
const SORT_DIRECTIONS = ["asc", "desc"];
function resolveStorage(store) {
	if (store !== void 0) return store;
	try {
		if (typeof globalThis === "undefined") return null;
		return globalThis.localStorage ?? null;
	} catch {
		return null;
	}
}
function oneOf(value, allowed) {
	return typeof value === "string" && allowed.includes(value);
}
function parseSort(value) {
	if (value === null) return null;
	if (typeof value !== "object" || value === void 0) return void 0;
	const candidate = value;
	if (!oneOf(candidate.column, BREAKDOWN_SORT_COLUMNS) || !oneOf(candidate.direction, SORT_DIRECTIONS)) return;
	return {
		column: candidate.column,
		direction: candidate.direction
	};
}
function sanitize(raw) {
	if (raw === null) return {};
	const prefs = {};
	if (oneOf(raw.preset, RANGES$1)) prefs.preset = raw.preset;
	else if (oneOf(raw.range, RANGES$1)) prefs.preset = raw.range;
	if (oneOf(raw.granularity, GRANULARITIES$1)) prefs.granularity = raw.granularity;
	if (oneOf(raw.metric, METRICS)) prefs.metric = raw.metric;
	if (oneOf(raw.groupBy, GROUP_BY_VALUES$1)) prefs.groupBy = raw.groupBy;
	if ("sort" in raw) {
		const sort = parseSort(raw.sort);
		if (sort !== void 0) prefs.sort = sort;
	}
	return prefs;
}
function rawPrefs(store) {
	if (store === null) return null;
	try {
		const raw = store.getItem(UI_PREFS_STORAGE_KEY);
		if (raw === null || raw.trim() === "") return null;
		const parsed = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
		return parsed;
	} catch {
		return null;
	}
}
/**
* Load and validate persisted UI preferences.
* @param store - optional storage override (defaults to `globalThis.localStorage`).
* @returns validated preferences; missing/corrupt data yields `{}`.
*/
function loadUiPrefs(store = void 0) {
	return sanitize(rawPrefs(resolveStorage(store)));
}
/**
* Merge a preference patch into the stored object. Fields not present in the
* patch are preserved; passing `sort: null` explicitly clears the sort.
* Storage failures are ignored so persistence never breaks the dashboard.
* @param patch - preference fields to remember.
* @param store - optional storage override (defaults to `globalThis.localStorage`).
*/
function saveUiPrefs(patch, store = void 0) {
	const target = resolveStorage(store);
	if (target === null) return;
	const next = {
		...loadUiPrefs(target),
		...sanitize(patch)
	};
	try {
		target.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(next));
	} catch {}
}

// src/shared/workdir.ts
/**
* Pure working-directory normalization shared by the Host and Client halves.
*
* Worktree checkouts (`.agents/worktrees/<name>`, `.worktrees/<name>`,
* `.git/worktrees/<name>`, plus their subpaths) fold into the main repository
* root so usage can be grouped by repository instead of by transient worktree.
* No Node API or filesystem access belongs here; the Host additionally
* resolves `.git` worktree files in `src/host/workdir.ts`.
*/
/** Sentinel accepted by the UI and RPC for the uncategorized bucket (`''`). */
const WORKDIR_FILTER_UNCATEGORIZED = "__uncategorized__";
/** True for a filesystem root (`/`, `C:\`, `C:/`). */
function isRootPath(value) {
	return value === "/" || /^[A-Za-z]:[\\/]$/u.test(value);
}
/** Last path segment of a normalized workdir, or the path itself for roots. */
function workdirBasename(workdir) {
	if (workdir === "") return "";
	if (isRootPath(workdir)) return workdir;
	return workdir.split(/[\\/]+/u).filter((segment) => segment !== "").at(-1) ?? workdir;
}
function splitWorkdirSegments(workdir) {
	const separator = workdir.includes("\\") && !workdir.includes("/") ? "\\" : "/";
	return {
		segments: workdir.split(/[\\/]+/u).filter((segment) => segment !== ""),
		separator
	};
}
/**
* Build unique display labels for a set of normalized workdirs.
*
* Labels default to the last path segment. Paths sharing a basename grow
* progressively longer parent suffixes (e.g. `a/app`, `b/app`) until distinct.
* The uncategorized entry (`''`) and roots use themselves / a caller-provided
* label and never participate in conflict resolution.
* @param workdirs - normalized non-empty workdirs.
* @returns map from workdir to display label.
*/
function buildWorkdirLabels(workdirs) {
	const labels = /* @__PURE__ */ new Map();
	const groups = /* @__PURE__ */ new Map();
	for (const workdir of workdirs) {
		if (workdir === "") continue;
		if (isRootPath(workdir)) {
			labels.set(workdir, workdir);
			continue;
		}
		const base = workdirBasename(workdir);
		const group = groups.get(base);
		if (group === void 0) groups.set(base, [workdir]);
		else group.push(workdir);
	}
	for (const [base, group] of groups) {
		if (group.length === 1) {
			labels.set(group[0], base);
			continue;
		}
		const splits = group.map((workdir) => splitWorkdirSegments(workdir));
		const maxDepth = Math.max(...splits.map((split) => split.segments.length));
		for (const workdir of group) {
			const index = group.indexOf(workdir);
			const split = splits[index];
			let label = workdir;
			for (let depth = 2; depth <= Math.max(2, maxDepth); depth += 1) {
				const candidate = split.segments.slice(-depth).join(split.separator);
				if (!group.some((other, otherIndex) => otherIndex !== index && splits[otherIndex].segments.slice(-depth).join(splits[otherIndex].separator) === candidate)) {
					label = candidate;
					break;
				}
			}
			labels.set(workdir, label);
		}
	}
	return labels;
}

// src/client/usage-state.ts
function activeZoomBounds(filter) {
	const zoom = filter.zoomBounds;
	if (zoom === void 0 || zoom === null) return null;
	if (!Number.isFinite(zoom.startMs) || !Number.isFinite(zoom.endMs)) return null;
	if (zoom.startMs > zoom.endMs) return null;
	return {
		startMs: zoom.startMs,
		endMs: zoom.endMs
	};
}
/**
* Serialize the query-defining filter fields plus the timezone offset. Quick
* ranges deliberately omit the date inputs, which only apply to `custom`.
* @param filter - current filter state.
* @param tzOffsetMinutes - client timezone offset east of UTC in minutes.
* @returns stable request key for snapshot binding.
*/
function usageQueryKey(filter, tzOffsetMinutes) {
	const zoom = activeZoomBounds(filter);
	return JSON.stringify({
		range: filter.range,
		granularity: filter.granularity,
		...filter.range === "custom" ? {
			startDate: filter.startDate,
			endDate: filter.endDate
		} : {},
		...zoom === null ? {} : { zoomBounds: zoom },
		provider: filter.provider,
		model: filter.model,
		workdir: filter.workdir ?? "",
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
	const workdir = workdirParamOf(filter.workdir);
	const zoom = activeZoomBounds(filter);
	const extras = {
		granularity: filter.granularity,
		tzOffsetMinutes,
		...filter.provider === "" ? {} : { provider: filter.provider },
		...filter.model === "" ? {} : { model: filter.model },
		...workdir === void 0 ? {} : { workdir }
	};
	if (filter.range === "all" && zoom === null) return {
		range: "all",
		...extras
	};
	const range = resolveQueryRange(filter, now);
	if (!range.ok) return null;
	let startMs = range.startMs;
	let endMs = range.endMs;
	if (zoom !== null) {
		startMs = Math.max(startMs, zoom.startMs);
		endMs = Math.min(endMs, zoom.endMs);
		if (startMs > endMs) return null;
	}
	return {
		startMs,
		endMs,
		...extras
	};
}
/**
* Build the Host RPC parameters for a chart brush selection. The brush only
* narrows the time bounds; granularity, timezone, and the active provider /
* model / workdir filters stay identical to the outer query.
* @param filter - current filter state providing granularity and filters.
* @param selection - inclusive brush bounds in epoch milliseconds.
* @param tzOffsetMinutes - client timezone offset east of UTC in minutes.
* @returns `usage.query` params for the selected local interval.
*/
function buildBrushQueryParams(filter, selection, tzOffsetMinutes) {
	const workdir = workdirParamOf(filter.workdir);
	return {
		startMs: selection.startMs,
		endMs: selection.endMs,
		granularity: filter.granularity,
		tzOffsetMinutes,
		...filter.provider === "" ? {} : { provider: filter.provider },
		...filter.model === "" ? {} : { model: filter.model },
		...workdir === void 0 ? {} : { workdir }
	};
}
/**
* Convert the UI workdir state to the RPC value: `undefined` (omitted) for
* all workdirs, `''` for uncategorized, or the normalized path itself.
*/
function workdirParamOf(workdir) {
	if (workdir === void 0 || workdir === "") return void 0;
	return workdir === "__uncategorized__" ? "" : workdir;
}
/** Empty filter options shown before the first successful query. */
const EMPTY_USAGE_FILTERS = {
	providers: [],
	models: [],
	modelsByProvider: {},
	workdirs: []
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
* The successful snapshot to render for a query key. The last good result
* stays on screen while a new query key loads so the page does not flash an
* empty layout; `stale` marks a snapshot from a previous key.
* @param state - current state.
* @param key - currently requested query key.
* @returns displayed snapshot with staleness, or `null` before any success.
*/
function selectVisibleSnapshot(state, key) {
	if (state.snapshot === null) return null;
	return {
		snapshot: state.snapshot,
		stale: state.snapshot.key !== key
	};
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

// src/client/breakdown-group.ts
const MATCH_RANK = {
	unmatched: 0,
	keyword: 1,
	canonical: 2,
	normalized: 3,
	exact: 4
};
function countPricing(statuses) {
	const counts = {
		matched: 0,
		reference: 0,
		free: 0,
		"no-price": 0,
		unmatched: 0
	};
	for (const status of statuses) counts[status] += 1;
	return counts;
}
function weakestPricingStatus(counts) {
	if (counts.unmatched > 0) return "unmatched";
	if (counts["no-price"] > 0) return "no-price";
	if (counts.reference > 0) return "reference";
	if (counts.matched > 0) return "matched";
	return "free";
}
function sumCostParts(members) {
	let found = false;
	let input = 0;
	let output = 0;
	let cacheRead = 0;
	let cacheWrite = 0;
	for (const member of members) {
		if (isUnknownPricingStatus(member.pricingStatus) || member.costParts === void 0) continue;
		found = true;
		input += member.costParts.input;
		output += member.costParts.output;
		cacheRead += member.costParts.cacheRead;
		cacheWrite += member.costParts.cacheWrite;
	}
	return found ? {
		input,
		output,
		cacheRead,
		cacheWrite
	} : void 0;
}
function distinctSorted(values) {
	return [...new Set(values)].sort();
}
/** Channel suffixes such as OpenRouter's `:free` are not part of the model name. */
const CHANNEL_SUFFIX = /:(?:free|beta|alpha|extended|nitro|exacto|online|thinking)$/iu;
function stripModelPrefix(value) {
	const trimmed = value.trim();
	const slash = trimmed.lastIndexOf("/");
	return (slash >= 0 ? trimmed.slice(slash + 1) : trimmed).trim();
}
function stripChannelSuffix(value) {
	return value.replace(CHANNEL_SUFFIX, "");
}
/**
* Clean display name of a row's model: the Host-projected canonical model
* name when available, otherwise the raw model id reduced to its last path
* segment and stripped of common channel suffixes. Casing is preserved.
* @param row - breakdown row, raw or grouped.
* @returns clean model name used as the model-group label.
*/
function displayModelName(row) {
	const canonical = typeof row.canonicalModel === "string" ? stripModelPrefix(row.canonicalModel) : "";
	if (canonical !== "") return stripChannelSuffix(canonical);
	return stripChannelSuffix(stripModelPrefix(row.model));
}
/**
* Merge key used when grouping by model: the clean display name lower-cased so
* `deepseek-ai/DeepSeek-V4.1-Flash` and
* `accounts/fireworks/models/deepseek-v4.1-flash` fold into one row.
* @param row - breakdown row, raw or grouped.
* @returns case-insensitive merge key.
*/
function modelMergeKey(row) {
	return displayModelName(row).toLowerCase();
}
function leafGroupRow(row) {
	return {
		...row,
		members: [row],
		providers: [row.provider],
		models: [row.model],
		costKnown: !isUnknownPricingStatus(row.pricingStatus),
		pricingCounts: countPricing([row.pricingStatus])
	};
}
function mergeRows(groupBy, key, members) {
	const pricingCounts = countPricing(members.map((member) => member.pricingStatus));
	const status = weakestPricingStatus(pricingCounts);
	const costKnown = members.some((member) => !isUnknownPricingStatus(member.pricingStatus));
	let inputTokens = 0;
	let outputTokens = 0;
	let cacheReadTokens = 0;
	let cacheWriteTokens = 0;
	let reasoningTokens = 0;
	let requests = 0;
	let totalTokens = 0;
	let costUsd = 0;
	let lastUsedAt;
	let matchType = "exact";
	let isReferencePrice = false;
	for (const member of members) {
		inputTokens += member.inputTokens;
		outputTokens += member.outputTokens;
		cacheReadTokens += member.cacheReadTokens;
		cacheWriteTokens += member.cacheWriteTokens;
		reasoningTokens += member.reasoningTokens;
		requests += member.requests;
		totalTokens += member.totalTokens;
		if (!isUnknownPricingStatus(member.pricingStatus)) costUsd += member.costUsd;
		if (MATCH_RANK[member.matchType] < MATCH_RANK[matchType]) matchType = member.matchType;
		if (member.isReferencePrice) isReferencePrice = true;
		if (typeof member.lastUsedAt === "number" && Number.isFinite(member.lastUsedAt)) lastUsedAt = lastUsedAt === void 0 ? member.lastUsedAt : Math.max(lastUsedAt, member.lastUsedAt);
	}
	const providers = distinctSorted(members.map((member) => member.provider));
	const models = distinctSorted(members.map((member) => member.model));
	const single = members.length === 1 ? members[0] : void 0;
	const canonicalMembers = members.filter((member) => typeof member.canonicalModel === "string" && member.canonicalModel.trim() !== "");
	const modelDisplay = groupBy === "model" ? displayModelName(canonicalMembers[0] ?? members[0]) : void 0;
	return {
		provider: groupBy === "provider" ? key : "",
		model: modelDisplay ?? "",
		inputTokens,
		outputTokens,
		cacheReadTokens,
		cacheWriteTokens,
		reasoningTokens,
		requests,
		totalTokens,
		costUsd,
		...lastUsedAt === void 0 ? {} : { lastUsedAt },
		costParts: sumCostParts(members),
		matchType,
		pricingStatus: status,
		isReferencePrice,
		matchedProviderId: single?.matchedProviderId,
		matchedModelId: single?.matchedModelId,
		unitPricing: single?.unitPricing,
		...modelDisplay === void 0 ? {} : { canonicalModel: modelDisplay },
		members,
		providers,
		models,
		costKnown,
		pricingCounts
	};
}
/**
* Drop only the Host's fully empty `unknown / unknown` placeholder row. Non-zero
* unknown rows still represent real usage and stay visible.
* @param row - breakdown row from the Host.
* @returns true when the row is the empty placeholder.
*/
function isHiddenUnknownRow(row) {
	return row.provider === "unknown" && row.model === "unknown" && row.totalTokens === 0 && row.costUsd === 0;
}
/**
* Filter placeholders, fold rows by the selected dimension, and sort with the
* existing cost/token/provider/model ordering.
* @param rows - Host breakdown rows (never mutated).
* @param groupBy - `none`, `model`, or `provider`.
* @returns sorted display rows.
*/
function buildBreakdownRows(rows, groupBy, sort = null, metric = "tokens") {
	const visible = rows.filter((row) => !isHiddenUnknownRow(row));
	if (groupBy === "none") return sortBreakdownRows(visible.map(leafGroupRow), sort, metric);
	const buckets = /* @__PURE__ */ new Map();
	for (const row of visible) {
		const key = groupBy === "model" ? modelMergeKey(row) : row.provider;
		const bucket = buckets.get(key);
		if (bucket === void 0) buckets.set(key, [row]);
		else bucket.push(row);
	}
	const merged = [...buckets].map(([key, members]) => mergeRows(groupBy, key, members));
	return sortBreakdownRows(merged, sort, metric);
}
/**
* Filter grouped rows by a case-insensitive search over every member model and
* provider, so a model search still finds a provider group that contains it.
* @param rows - grouped display rows in display order.
* @param query - raw search input.
* @returns matching rows in the same order.
*/
function filterBreakdownRows(rows, query) {
	const keyword = query.trim().toLowerCase();
	if (keyword === "") return [...rows];
	return rows.filter((row) => row.model.toLowerCase().includes(keyword) || (row.canonicalModel ?? "").toLowerCase().includes(keyword) || row.members.some((member) => member.model.toLowerCase().includes(keyword) || member.provider.toLowerCase().includes(keyword) || (member.canonicalModel ?? "").toLowerCase().includes(keyword)));
}
/**
* Cache-read share of prompt tokens for one row (before grouping or after).
* @param row - row with token counts.
* @returns ratio in 0..1, or null when the denominator is non-positive.
*/
function cacheHitRateOf(row) {
	const denom = row.inputTokens + row.cacheReadTokens + row.cacheWriteTokens;
	if (!Number.isFinite(denom) || denom <= 0) return null;
	return row.cacheReadTokens / denom;
}
/**
* Format one row's cache-hit rate, showing `—` when it has no prompt tokens.
* @param row - row with token counts.
* @returns one-decimal percentage or `—`.
*/
function formatCacheHitRate(row) {
	const rate = cacheHitRateOf(row);
	return rate === null ? "—" : formatPercent(rate);
}

// src/client/model-display.ts
/**
* Model-name display rule: show only the part after the last `/`, keeping the
* original value when there is no slash or it ends with one. Search and query
* values always keep the full raw model id.
* @param model - raw model id.
* @returns display-friendly short model name.
*/
function modelDisplayName(model) {
	const slash = model.lastIndexOf("/");
	if (slash < 0 || slash === model.length - 1) return model;
	return model.slice(slash + 1);
}

// src/client/components/HintBubble.tsx
/**
* Render a trigger with a tooltip bubble anchored beside it.
* @param props - bubble text, trigger, placement, id, and optional wrapper class.
* @returns inline wrapper element.
*/
function HintBubble({ label, children, placement = "top", id, className, bubbleClassName }) {
	const placementClass = placement === "bottom" ? "dsh-ai-usage-hintBubbleBottom" : "dsh-ai-usage-hintBubbleTop";
	const bubbleClass = bubbleClassName === void 0 ? `dsh-ai-usage-hintBubble ${placementClass}` : `dsh-ai-usage-hintBubble ${placementClass} ${bubbleClassName}`;
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
		className: className === void 0 ? "dsh-ai-usage-hint" : `dsh-ai-usage-hint ${className}`,
		children: [children, /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
			id,
			role: "tooltip",
			className: bubbleClass,
			children: label
		})]
	});
}

// src/client/components/SelectMenu.tsx
/**
* Custom compact dropdown replicating the Host's select menu style.
*
* The trigger is a small bordered button with a down caret; the panel is a
* rounded floating surface with rounded option rows and a check mark on the
* selected row. Open state is controlled by the parent so only one menu in a
* filter bar can be open at a time. Keyboard support covers open/close,
* arrow/home/end navigation, Enter/Space selection, Escape, and Tab close.
*/
/**
* Render one custom select dropdown.
* @param props - id, label, value, options, and controlled open callbacks.
* @returns select menu wrapper element.
*/
function SelectMenu({ id, ariaLabel, value, options, onChange, open, onOpenChange, placement = "down", align = "left", className, displayValue, hideCaret = false }) {
	const selectedIndex = options.findIndex((option) => option.value === value);
	const [activeIndex, setActiveIndex] = (0, react.useState)(() => selectedIndex >= 0 ? selectedIndex : 0);
	const rootRef = (0, react.useRef)(null);
	const triggerRef = (0, react.useRef)(null);
	const optionRefs = (0, react.useRef)([]);
	(0, react.useEffect)(() => {
		if (!open || typeof document === "undefined") return;
		const handlePointerDown = (event) => {
			const root = rootRef.current;
			if (root !== null && root.contains(event.target)) return;
			onOpenChange(false);
		};
		const handleKeyDown = (event) => {
			if (event.key === "Escape") onOpenChange(false);
		};
		document.addEventListener("pointerdown", handlePointerDown);
		document.addEventListener("mousedown", handlePointerDown);
		document.addEventListener("click", handlePointerDown);
		document.addEventListener("keydown", handleKeyDown);
		return () => {
			document.removeEventListener("pointerdown", handlePointerDown);
			document.removeEventListener("mousedown", handlePointerDown);
			document.removeEventListener("click", handlePointerDown);
			document.removeEventListener("keydown", handleKeyDown);
		};
	}, [open, onOpenChange]);
	const active = activeIndex >= 0 && activeIndex < options.length ? activeIndex : selectedIndex >= 0 ? selectedIndex : 0;
	(0, react.useEffect)(() => {
		if (!open) return;
		optionRefs.current.length = options.length;
		optionRefs.current[active]?.scrollIntoView?.({ block: "nearest" });
	}, [
		open,
		active,
		options.length
	]);
	const selected = selectedIndex >= 0 ? options[selectedIndex] : void 0;
	const triggerText = displayValue ?? (selected === void 0 ? value : selected.label);
	const listboxId = `${id}-listbox`;
	const openAt = (index) => {
		setActiveIndex(index);
		onOpenChange(true);
	};
	const choose = (nextValue) => {
		onChange(nextValue);
		onOpenChange(false);
		triggerRef.current?.focus();
	};
	const moveActive = (delta) => {
		if (options.length === 0) return;
		const next = (active + delta + options.length) % options.length;
		setActiveIndex(next);
	};
	const handleTriggerKeyDown = (event) => {
		if (!open) {
			if (event.key === "ArrowDown") {
				event.preventDefault();
				openAt(selectedIndex >= 0 ? selectedIndex : 0);
			} else if (event.key === "ArrowUp") {
				event.preventDefault();
				openAt(options.length > 0 ? options.length - 1 : 0);
			} else if (event.key === "Enter" || event.key === " ") {
				event.preventDefault();
				openAt(selectedIndex >= 0 ? selectedIndex : 0);
			}
			return;
		}
		switch (event.key) {
			case "ArrowDown":
				event.preventDefault();
				moveActive(1);
				break;
			case "ArrowUp":
				event.preventDefault();
				moveActive(-1);
				break;
			case "Home":
				event.preventDefault();
				setActiveIndex(0);
				break;
			case "End":
				event.preventDefault();
				setActiveIndex(options.length > 0 ? options.length - 1 : 0);
				break;
			case "Enter":
			case " ":
				event.preventDefault();
				if (options[active] !== void 0) choose(options[active].value);
				break;
			case "Escape":
				event.preventDefault();
				onOpenChange(false);
				break;
			case "Tab": onOpenChange(false);
		}
	};
	const handleTriggerClick = () => {
		if (open) {
			onOpenChange(false);
			return;
		}
		openAt(selectedIndex >= 0 ? selectedIndex : 0);
	};
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
		ref: rootRef,
		className: className === void 0 ? "dsh-ai-usage-selectWrap" : `dsh-ai-usage-selectWrap ${className}`,
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
			ref: triggerRef,
			type: "button",
			id: `${id}-trigger`,
			className: "dsh-ai-usage-selectTrigger",
			"aria-label": ariaLabel,
			"aria-haspopup": "listbox",
			"aria-expanded": open,
			"aria-controls": listboxId,
			title: selected?.title,
			onClick: handleTriggerClick,
			onKeyDown: handleTriggerKeyDown,
			children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "dsh-ai-usage-selectValue",
				children: triggerText
			}), hideCaret ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				className: "dsh-ai-usage-selectCaret",
				width: "12",
				height: "12",
				viewBox: "1 1 14 14",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1",
				"aria-hidden": "true",
				focusable: "false",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4 6L7.29289 9.29289C7.68342 9.68342 8.31658 9.68342 8.70711 9.29289L12 6" })
			})]
		}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			className: "dsh-ai-usage-selectMenu",
			"data-placement": placement,
			"data-align": align,
			hidden: !open,
			children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				id: listboxId,
				role: "listbox",
				"aria-label": ariaLabel,
				"aria-activedescendant": open && options.length > 0 ? `${id}-option-${active}` : void 0,
				className: "dsh-ai-usage-selectMenuList",
				children: open ? options.map((option, index) => {
					const isActive = index === active;
					const isSelected = option.value === value;
					return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						ref: (node) => {
							optionRefs.current[index] = node;
						},
						type: "button",
						id: `${id}-option-${index}`,
						role: "option",
						"aria-selected": isSelected,
						title: option.title,
						tabIndex: -1,
						className: `dsh-ai-usage-selectOption${isActive ? " dsh-ai-usage-selectOptionActive" : ""}`,
						onClick: () => {
							choose(option.value);
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "dsh-ai-usage-selectOptionLabel",
							children: option.label
						}), isSelected ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "dsh-ai-usage-selectCheck",
							"aria-hidden": "true",
							children: "✓"
						}) : null]
					}, option.value);
				}) : null
			})
		})]
	});
}

// src/client/components/BreakdownTable.tsx
/**
* Compact breakdown table: one merged model column (model and muted provider,
* with a small status dot on the far left), right-aligned tabular numbers where
* every token column stacks its USD cost share underneath, and a final total
* column. The standard API unit price lives in the status dot's hint bubble so
* it stays available without taking table width.
*/
const STATUS_KEYS = {
	matched: "table.statusValue.matched",
	reference: "table.statusValue.reference",
	free: "table.statusValue.free",
	"no-price": "table.statusValue.noPrice",
	unmatched: "table.statusValue.unmatched"
};
/** Dot tones: green (success), yellow (warn), red (error). */
const STATUS_TONES = {
	matched: "success",
	free: "success",
	reference: "warn",
	"no-price": "error",
	unmatched: "error"
};
const GROUP_MENU_ID = "dsh-ai-usage-table-group";
const GROUP_BY_VALUES = [
	"none",
	"model",
	"provider"
];
const PRICING_STATUS_ORDER = [
	"matched",
	"reference",
	"free",
	"no-price",
	"unmatched"
];
function colHeader({ short, full, numeric = false, sort }) {
	if (sort === void 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
		scope: "col",
		className: numeric ? "dsh-ai-usage-num" : void 0,
		"aria-label": full,
		children: short
	});
	const active = sort.state?.column === sort.column ? sort.state : null;
	const ariaSort = active === null ? "none" : active.direction === "asc" ? "ascending" : "descending";
	const indicator = active === null ? null : active.direction === "asc" ? "↑" : "↓";
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
		scope: "col",
		className: numeric ? "dsh-ai-usage-num" : void 0,
		"aria-label": full,
		"aria-sort": ariaSort,
		onClick: () => {
			sort.onToggle();
		},
		children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
			type: "button",
			className: "dsh-ai-usage-sortButton",
			onClick: (event) => {
				event?.stopPropagation?.();
				sort.onToggle();
			},
			children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "dsh-ai-usage-sortLabel",
				children: short
			}), indicator === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "dsh-ai-usage-sortIndicator",
				"aria-hidden": "true",
				children: indicator
			})]
		})
	});
}
function SearchIcon$1() {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
		className: "dsh-ai-usage-tableSearchIcon",
		"aria-hidden": "true",
		children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
			width: "13",
			height: "13",
			viewBox: "0 0 16 16",
			fill: "none",
			stroke: "currentColor",
			strokeWidth: "1.5",
			strokeLinecap: "round",
			"aria-hidden": "true",
			focusable: "false",
			children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
				cx: "7",
				cy: "7",
				r: "4.25"
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M10.25 10.25 13.5 13.5" })]
		})
	});
}
function rowCostPart(row, part) {
	if (row.costParts === void 0 || !row.costKnown) return "—";
	if (part === "cacheRead") return formatUsd(row.costParts.cacheRead + row.costParts.cacheWrite);
	return formatUsd(row.costParts[part]);
}
function metricCell(tokenText, costText, metric) {
	const tokensFirst = metric === "tokens";
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
		className: "dsh-ai-usage-cellMain",
		children: tokensFirst ? tokenText : costText
	}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
		className: "dsh-ai-usage-cellSub",
		children: tokensFirst ? costText : tokenText
	})] });
}
function pricingSummary(row, t) {
	return PRICING_STATUS_ORDER.filter((status) => row.pricingCounts[status] > 0).map((status) => `${t(STATUS_KEYS[status])} ${row.pricingCounts[status]}`).join(" · ");
}
function groupHint(row, groupBy, t) {
	const summary = pricingSummary(row, t);
	if (groupBy === "model" && (row.models.length > 1 || row.members.some((member) => member.model !== row.model))) return `${summary}\n${[...new Set(row.members.map((member) => `${member.provider} / ${member.model}`))].sort().join("\n")}`;
	return `${summary}\n${groupBy === "model" ? t("table.group.providers", { list: row.providers.join(", ") }) : t("table.group.models", { list: row.models.join(", ") })}`;
}
function primaryName(row, groupBy) {
	return groupBy === "provider" ? row.provider : modelDisplayName(row.model);
}
function primaryTitle(row, groupBy) {
	if (groupBy === "provider") return void 0;
	if (groupBy === "model") {
		const raw = [...new Set(row.members.map((member) => member.model))].join(", ");
		return raw !== row.model ? raw : void 0;
	}
	return row.model !== modelDisplayName(row.model) ? row.model : void 0;
}
function secondaryName(row, groupBy, t) {
	if (groupBy === "none") return row.provider;
	if (groupBy === "model") return row.providers.length === 1 ? row.providers[0] : t("table.group.providerCount", { count: row.providers.length });
	return row.models.length === 1 ? modelDisplayName(row.models[0]) : t("table.group.modelCount", { count: row.models.length });
}
function secondaryTitle(row, groupBy) {
	if (groupBy !== "provider" || row.models.length !== 1) return void 0;
	const raw = row.models[0];
	return raw !== modelDisplayName(raw) ? raw : void 0;
}
/**
* Render the provider/model breakdown panel.
* @param props - aggregated rows and translator.
* @returns breakdown panel element.
*/
function BreakdownTable({ rows, t, metric = "tokens", groupBy: controlledGroupBy, onGroupByChange }) {
	const [query, setQuery] = (0, react.useState)("");
	const [localGroupBy, setLocalGroupBy] = (0, react.useState)(() => loadUiPrefs().groupBy ?? "none");
	const groupBy = controlledGroupBy ?? localGroupBy;
	const [sort, setSort] = (0, react.useState)(() => loadUiPrefs().sort ?? null);
	const [groupMenuOpen, setGroupMenuOpen] = (0, react.useState)(false);
	(0, react.useEffect)(() => {
		if (controlledGroupBy === void 0) saveUiPrefs({ groupBy: localGroupBy });
	}, [controlledGroupBy, localGroupBy]);
	(0, react.useEffect)(() => {
		saveUiPrefs({ sort });
	}, [sort]);
	const orderedRows = buildBreakdownRows(rows, groupBy, sort, metric);
	const filteredRows = filterBreakdownRows(orderedRows, query);
	const hasCacheWrite = filteredRows.some((row) => row.cacheWriteTokens > 0);
	const firstColumn = groupBy === "provider" ? t("table.group.providerHeader") : t("table.model");
	const groupChoices = GROUP_BY_VALUES.map((value) => ({
		value,
		label: t(`table.groupBy.${value}`)
	}));
	const changeGroupBy = (next) => {
		if (onGroupByChange !== void 0) onGroupByChange(next);
		else if (controlledGroupBy === void 0) setLocalGroupBy(next);
	};
	const sortableHeader = (column, short, full) => colHeader({
		short,
		full,
		numeric: true,
		sort: {
			column,
			state: sort,
			onToggle: () => {
				setSort((current) => nextBreakdownSort(current, column));
			}
		}
	});
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("section", {
		className: "dsh-ai-usage-panel dsh-ai-usage-tablePanel",
		children: orderedRows.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			className: "dsh-ai-usage-empty",
			children: t("table.empty")
		}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [filteredRows.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			className: "dsh-ai-usage-empty dsh-ai-usage-tableEmpty",
			children: t("table.noMatch")
		}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			className: "dsh-ai-usage-tableWrap",
			children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
				className: "dsh-ai-usage-table",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
					colHeader({
						short: firstColumn,
						full: firstColumn
					}),
					sortableHeader("requests", t("table.short.requests"), t("table.requests")),
					sortableHeader("input", t("table.short.input"), t("table.inputTokens")),
					sortableHeader("output", t("table.short.output"), t("table.outputTokens")),
					hasCacheWrite ? sortableHeader("cacheRead", t("table.short.cache"), t("table.cacheTokens")) : sortableHeader("cacheRead", t("table.short.cacheRead"), t("table.cacheReadTokens")),
					sortableHeader("cacheHitRate", t("table.short.cacheRate"), t("table.cacheHitRate")),
					sortableHeader("total", t("table.short.total"), t("table.total"))
				] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tbody", { children: filteredRows.map((row, index) => {
					const statusText = t(STATUS_KEYS[row.pricingStatus]);
					const hintId = `dsh-ai-usage-status-${index}`;
					const unitPricing = row.unitPricing;
					const statusHint = groupBy === "none" ? unitPricing === void 0 ? statusText : `${statusText}\n${t("table.unitPricingLine", { prices: formatUnitPricing(unitPricing) })}` : groupHint(row, groupBy, t);
					return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
							className: "dsh-ai-usage-tdModel",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: "dsh-ai-usage-modelCell",
								children: [HintBubble({
									label: statusHint,
									id: hintId,
									className: "dsh-ai-usage-statusHint",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "dsh-ai-usage-statusDot",
										"data-tone": STATUS_TONES[row.pricingStatus],
										role: "img",
										tabIndex: 0,
										"aria-label": statusText,
										"aria-describedby": hintId
									})
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: "dsh-ai-usage-modelText",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "dsh-ai-usage-modelName",
										title: primaryTitle(row, groupBy),
										children: primaryName(row, groupBy)
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "dsh-ai-usage-modelProvider",
										title: secondaryTitle(row, groupBy),
										children: secondaryName(row, groupBy, t)
									})]
								})]
							})
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
							className: "dsh-ai-usage-num",
							children: formatCompactCount(row.requests)
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
							className: "dsh-ai-usage-num",
							children: metricCell(formatTokens(row.inputTokens), rowCostPart(row, "input"), metric)
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
							className: "dsh-ai-usage-num",
							children: metricCell(formatTokens(row.outputTokens), rowCostPart(row, "output"), metric)
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
							className: "dsh-ai-usage-num",
							children: metricCell(hasCacheWrite ? `${formatTokens(row.cacheReadTokens)} / ${formatTokens(row.cacheWriteTokens)}` : formatTokens(row.cacheReadTokens), rowCostPart(row, "cacheRead"), metric)
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
							className: "dsh-ai-usage-num",
							children: formatCacheHitRate(row)
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
							className: "dsh-ai-usage-num dsh-ai-usage-tdTotal",
							children: metricCell(formatTokens(row.totalTokens), row.costKnown ? formatUsd(row.costUsd) : "—", metric)
						})
					] }, `${groupBy}:${row.provider}\u0000${row.model}`);
				}) })]
			})
		}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			className: "dsh-ai-usage-tableSearch",
			children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "dsh-ai-usage-tableSearchField",
				children: [
					SearchIcon$1(),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
						type: "text",
						className: "dsh-ai-usage-tableSearchInput",
						value: query,
						placeholder: t("table.filterPlaceholder"),
						"aria-label": t("table.filterPlaceholder"),
						onChange: (event) => {
							setQuery(event.target.value);
						}
					}),
					query === "" ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: "dsh-ai-usage-tableSearchClear",
						"aria-label": t("table.clearFilter"),
						onClick: () => {
							setQuery("");
						},
						children: "×"
					})
				]
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SelectMenu, {
				id: GROUP_MENU_ID,
				ariaLabel: t("table.groupByLabel"),
				value: groupBy,
				options: groupChoices,
				onChange: (next) => {
					changeGroupBy(next);
				},
				open: groupMenuOpen,
				onOpenChange: setGroupMenuOpen,
				placement: "up",
				align: "right",
				className: "dsh-ai-usage-tableGroupMenu"
			})]
		})] })
	});
}

// src/client/components/DateInput.tsx
/**
* Compact segmented numeric date / date-hour input capsule for the custom range row.
*
* - In daily mode, renders `[YYYY]-[MM]-[DD]`.
* - In hourly mode, renders `[YYYY]-[MM]-[DD] [HH]:00` with a muted static `:00` suffix.
*
* Clicking or focusing any segment selects its full text so typing replaces it
* immediately without deleting first. Non-digits are ignored, filling a segment
* auto-advances to the next one, and ArrowUp/ArrowDown nudge and normalize the
* active segment. Leaving the capsule (or pressing Enter) validates and commits;
* Escape reverts to the last committed value and blurs without committing.
*/
const SEGMENT_MAX_LENGTH = {
	year: 4,
	month: 2,
	day: 2,
	hour: 2
};
function pad2$2(value) {
	return String(value).padStart(2, "0");
}
function daysInMonth(year, month) {
	return new Date(Date.UTC(year, month, 0)).getUTCDate();
}
function splitSegments(value, defaultHour) {
	const { date, hour } = splitDateTimeInput(value, defaultHour);
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
	if (match === null) return {
		year: "",
		month: "",
		day: "",
		hour
	};
	return {
		year: match[1],
		month: match[2],
		day: match[3],
		hour
	};
}
function sameSegments(left, right) {
	return left.year === right.year && left.month === right.month && left.day === right.day && left.hour === right.hour;
}
function formatSegments(segments, isHourly) {
	if (segments.year === "" || segments.month === "" || segments.day === "") return "";
	const date = `${segments.year}-${segments.month}-${segments.day}`;
	return isHourly ? `${date} ${segments.hour}:00` : date;
}
function normalizeSegments(draft, committed, isHourly) {
	const rawYear = draft.year.trim();
	const parsedYear = /^\d{4}$/.test(rawYear) ? Number(rawYear) : NaN;
	const yearNum = Number.isInteger(parsedYear) && parsedYear >= 1970 && parsedYear <= 9999 ? parsedYear : committed.year !== "" ? Number(committed.year) : NaN;
	const rawMonth = draft.month.trim();
	const parsedMonth = /^\d{1,2}$/.test(rawMonth) ? Number(rawMonth) : NaN;
	const monthNum = Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12 ? parsedMonth : committed.month !== "" ? Number(committed.month) : NaN;
	const rawDay = draft.day.trim();
	const parsedDay = /^\d{1,2}$/.test(rawDay) ? Number(rawDay) : NaN;
	const validDayBase = Number.isInteger(parsedDay) && parsedDay >= 1 ? parsedDay : committed.day !== "" ? Number(committed.day) : NaN;
	let hour = committed.hour;
	if (isHourly) {
		const parsedHour = parseFlexibleHourInput(draft.hour);
		if (parsedHour !== null) hour = parsedHour;
	}
	if (!Number.isInteger(yearNum) || !Number.isInteger(monthNum) || !Number.isInteger(validDayBase)) return {
		year: committed.year,
		month: committed.month,
		day: committed.day,
		hour
	};
	const finalDay = Math.min(validDayBase, daysInMonth(yearNum, monthNum));
	return {
		year: String(yearNum).padStart(4, "0"),
		month: pad2$2(monthNum),
		day: pad2$2(finalDay),
		hour
	};
}
function stepSegment(draft, committed, key, delta) {
	const now = /* @__PURE__ */ new Date();
	const fallbackYear = /^\d{4}$/.test(committed.year) ? Number(committed.year) : now.getFullYear();
	const yearBase = /^\d{4}$/.test(draft.year) && Number(draft.year) >= 1970 && Number(draft.year) <= 9999 ? Number(draft.year) : fallbackYear;
	const monthBase = /^\d{1,2}$/.test(draft.month) && Number(draft.month) >= 1 && Number(draft.month) <= 12 ? Number(draft.month) : /^\d{2}$/.test(committed.month) ? Number(committed.month) : now.getMonth() + 1;
	const maxDayForCurrent = daysInMonth(yearBase, monthBase);
	const dayBase = /^\d{1,2}$/.test(draft.day) && Number(draft.day) >= 1 ? Math.min(Number(draft.day), maxDayForCurrent) : /^\d{2}$/.test(committed.day) ? Math.min(Number(committed.day), maxDayForCurrent) : now.getDate();
	const hourBase = parseFlexibleHourInput(draft.hour) ?? committed.hour;
	let nextYear = yearBase;
	let nextMonth = monthBase;
	let nextDay = dayBase;
	let nextHour = Number(hourBase);
	if (key === "year") {
		nextYear = Math.min(9999, Math.max(1970, yearBase + delta));
		nextDay = Math.min(dayBase, daysInMonth(nextYear, nextMonth));
	} else if (key === "month") {
		nextMonth = (monthBase - 1 + delta + 12) % 12 + 1;
		nextDay = Math.min(dayBase, daysInMonth(nextYear, nextMonth));
	} else if (key === "day") nextDay = (dayBase - 1 + delta + maxDayForCurrent) % maxDayForCurrent + 1;
	else nextHour = (nextHour + delta + 24) % 24;
	return {
		year: String(nextYear).padStart(4, "0"),
		month: pad2$2(nextMonth),
		day: pad2$2(nextDay),
		hour: pad2$2(nextHour)
	};
}
function blurInput(ref, event) {
	if (ref.current !== null) ref.current.blur();
	else event.currentTarget?.blur?.();
}
/**
* Render one compact segmented numeric date (or date + hour) capsule.
* @param props - id, accessible labels, committed value, granularity, change callback, invalid flag.
* @returns segmented capsule container.
*/
function DateInput({ id, ariaLabel, hourAriaLabel, value, granularity = "day", defaultHour = 0, onChange, invalid = false }) {
	const isHourly = granularity === "hour";
	const committed = splitSegments(value, defaultHour);
	const order = isHourly ? [
		"year",
		"month",
		"day",
		"hour"
	] : [
		"year",
		"month",
		"day"
	];
	const [draft, setDraft] = (0, react.useState)(committed);
	const draftRef = (0, react.useRef)(committed);
	const groupRef = (0, react.useRef)(null);
	const yearRef = (0, react.useRef)(null);
	const monthRef = (0, react.useRef)(null);
	const dayRef = (0, react.useRef)(null);
	const hourRef = (0, react.useRef)(null);
	const skipBlurCommitRef = (0, react.useRef)(false);
	const refFor = (key) => {
		if (key === "year") return yearRef;
		if (key === "month") return monthRef;
		if (key === "day") return dayRef;
		return hourRef;
	};
	const updateDraft = (next) => {
		draftRef.current = next;
		setDraft(next);
	};
	(0, react.useEffect)(() => {
		if (!sameSegments(draftRef.current, committed)) updateDraft(committed);
	}, [
		committed.year,
		committed.month,
		committed.day,
		committed.hour
	]);
	const commit = (current) => {
		const normalized = normalizeSegments(current, committed, isHourly);
		updateDraft(normalized);
		const nextValue = formatSegments(normalized, isHourly);
		if (nextValue === "") return;
		if (nextValue !== value) onChange(nextValue);
	};
	const focusSegment = (key) => {
		const target = refFor(key).current;
		if (target === null) return;
		target.focus();
		target.select?.();
	};
	const handleFocus = (event) => {
		skipBlurCommitRef.current = false;
		event.currentTarget?.select?.();
	};
	const handleMouseUp = (event) => {
		event.preventDefault();
	};
	const handleSegmentChange = (key) => (event) => {
		skipBlurCommitRef.current = false;
		const raw = event.target.value;
		const maxLen = SEGMENT_MAX_LENGTH[key];
		const digits = raw.replace(/\D+/g, "").slice(0, maxLen);
		if (raw !== "" && digits === "") return;
		const prev = draftRef.current[key];
		const next = {
			...draftRef.current,
			[key]: digits
		};
		updateDraft(next);
		if (digits.length === maxLen && digits !== prev) {
			const nextIndex = order.indexOf(key) + 1;
			const nextKey = order[nextIndex];
			if (nextKey !== void 0) focusSegment(nextKey);
		}
	};
	const handleSegmentKeyDown = (key) => (event) => {
		if (event.key === "ArrowUp" || event.key === "ArrowDown") {
			event.preventDefault();
			const delta = event.key === "ArrowUp" ? 1 : -1;
			const next = stepSegment(draftRef.current, committed, key, delta);
			updateDraft(next);
			event.currentTarget?.select?.();
			return;
		}
		if (event.key === "Enter") {
			event.preventDefault();
			commit(draftRef.current);
			return;
		}
		if (event.key === "Escape") {
			event.preventDefault();
			skipBlurCommitRef.current = true;
			updateDraft(committed);
			blurInput(refFor(key), event);
		}
	};
	const handleGroupBlur = (event) => {
		if (skipBlurCommitRef.current) {
			skipBlurCommitRef.current = false;
			return;
		}
		const related = event.relatedTarget;
		if (related !== null && groupRef.current !== null && groupRef.current.contains(related)) return;
		commit(draftRef.current);
	};
	const focusHour = () => {
		focusSegment("hour");
	};
	const handleSuffixMouseDown = (event) => {
		event.preventDefault();
		focusHour();
	};
	const commonProps = {
		type: "text",
		inputMode: "numeric",
		autoComplete: "off",
		spellCheck: false,
		"aria-invalid": invalid,
		onFocus: handleFocus,
		onMouseUp: handleMouseUp
	};
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
		ref: groupRef,
		className: "dsh-ai-usage-dateInputGroup",
		"data-invalid": invalid ? "true" : void 0,
		onBlur: handleGroupBlur,
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
				...commonProps,
				ref: yearRef,
				id,
				className: "dsh-ai-usage-dateSeg dsh-ai-usage-dateSegYear",
				maxLength: 4,
				value: draft.year,
				placeholder: "YYYY",
				"aria-label": ariaLabel,
				onChange: handleSegmentChange("year"),
				onKeyDown: handleSegmentKeyDown("year")
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "dsh-ai-usage-dateSep",
				"aria-hidden": "true",
				children: "-"
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
				...commonProps,
				ref: monthRef,
				id: `${id}-month`,
				className: "dsh-ai-usage-dateSeg dsh-ai-usage-dateSegShort",
				maxLength: 2,
				value: draft.month,
				placeholder: "MM",
				"aria-label": `${ariaLabel} MM`,
				onChange: handleSegmentChange("month"),
				onKeyDown: handleSegmentKeyDown("month")
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "dsh-ai-usage-dateSep",
				"aria-hidden": "true",
				children: "-"
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
				...commonProps,
				ref: dayRef,
				id: `${id}-day`,
				className: "dsh-ai-usage-dateSeg dsh-ai-usage-dateSegShort",
				maxLength: 2,
				value: draft.day,
				placeholder: "DD",
				"aria-label": `${ariaLabel} DD`,
				onChange: handleSegmentChange("day"),
				onKeyDown: handleSegmentKeyDown("day")
			}),
			isHourly ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
				...commonProps,
				ref: hourRef,
				id: `${id}-hour`,
				className: "dsh-ai-usage-dateSeg dsh-ai-usage-dateSegShort dsh-ai-usage-dateSegHour",
				maxLength: 2,
				value: draft.hour,
				placeholder: committed.hour,
				"aria-label": hourAriaLabel ?? `${ariaLabel} HH`,
				onChange: handleSegmentChange("hour"),
				onKeyDown: handleSegmentKeyDown("hour")
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "dsh-ai-usage-dateMinuteSuffix",
				"aria-hidden": "true",
				onMouseDown: handleSuffixMouseDown,
				onClick: focusHour,
				children: ":00"
			})] }) : null
		]
	});
}

// src/client/workdir-options.ts
/**
* Pure helpers that turn `filters.workdirs` into dropdown choices.
*
* The "all" option uses `''`; the uncategorized bucket (`''` from the Host)
* uses {@link WORKDIR_FILTER_UNCATEGORIZED} so it never collides with "all".
* Labels default to the last path segment and grow parent suffixes only when
* basenames collide; the full normalized path rides along as the option title.
*/
/**
* Build the workdir select options.
* @param workdirs - normalized workdirs returned by the Host (`''` = uncategorized).
* @param selected - current UI value (`''` all, sentinel uncategorized, or a path).
* @param labels - localized labels for the all and uncategorized entries.
* @returns ordered options: all, extra/known workdirs, uncategorized last.
*/
function buildWorkdirOptions(workdirs, selected, labels) {
	const available = [...new Set(workdirs)];
	const hasUncategorized = available.includes("");
	const selectedPath = selected !== "" && selected !== "__uncategorized__" && !available.includes(selected) ? selected : void 0;
	const paths = [...selectedPath === void 0 ? [] : [selectedPath], ...available.filter((workdir) => workdir !== "")];
	const displayLabels = buildWorkdirLabels(paths);
	const options = [{
		value: "",
		label: labels.all
	}];
	for (const path of paths) options.push({
		value: path,
		label: displayLabels.get(path) ?? (workdirBasename(path) || path),
		title: path
	});
	if (hasUncategorized || selected === "__uncategorized__") options.push({
		value: WORKDIR_FILTER_UNCATEGORIZED,
		label: labels.uncategorized
	});
	return options;
}

// src/client/components/FilterBar.tsx
/**
* Compact filter controls: time range, granularity, provider, and model are
* all custom compact dropdowns (not native selects), and the custom dates use
* compact numeric input capsules (with a two-digit hour segment and static
* `:00` suffix in hourly mode). All filter capsules and the custom date inputs
* share one wrapping row, so the dates follow the metric toggle on wide
* screens and wrap as a group on narrow ones.
*/
const RANGES = [
	"24h",
	"7d",
	"30d",
	"all",
	"custom"
];
const GRANULARITIES = ["hour", "day"];
const MENU_RANGE = "dsh-ai-usage-filter-range";
const MENU_GRANULARITY = "dsh-ai-usage-filter-granularity";
const MENU_PROVIDER = "dsh-ai-usage-filter-provider";
const MENU_MODEL = "dsh-ai-usage-filter-model";
const MENU_WORKDIR = "dsh-ai-usage-filter-workdir";
const INPUT_START_DATE = "dsh-ai-usage-filter-start-date";
const INPUT_END_DATE = "dsh-ai-usage-filter-end-date";
const CAPSULE_CLEAR_HINT_ID = "dsh-ai-usage-capsule-clear-hint";
function MetricSwitchIcon() {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
		className: "dsh-ai-usage-metricToggleIcon",
		viewBox: "0 0 16 16",
		width: "14",
		height: "14",
		fill: "none",
		"aria-hidden": "true",
		focusable: "false",
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
			d: "M2.5 5.25h10.25M10.5 2.75l2.5 2.5-2.5 2.5",
			stroke: "currentColor",
			strokeWidth: "1.4",
			strokeLinecap: "round",
			strokeLinejoin: "round"
		}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
			d: "M13.5 10.75H3.25M5.5 8.25l-2.5 2.5 2.5 2.5",
			stroke: "currentColor",
			strokeWidth: "1.4",
			strokeLinecap: "round",
			strokeLinejoin: "round"
		})]
	});
}
/**
* Render the filter dropdowns for the usage query.
* @param props - current value, available options, metric toggle, change callback, translator.
* @returns filter controls and, only for the custom range, the date row.
*/
function FilterBar({ value, filters, onChange, metric, onMetricChange, t, drilldownDate, onClearDrilldown, brushActive = false, onClearBrush }) {
	const [openMenu, setOpenMenu] = (0, react.useState)(null);
	const rangeProblem = customRangeProblem(value);
	const rangeProblemKey = rangeProblem === "missing" ? "filter.customRangeMissing" : rangeProblem === "order" ? "filter.customRangeOrder" : "filter.customRangeInvalid";
	const modelOptions = value.provider !== "" ? filters.modelsByProvider[value.provider] ?? [] : filters.models;
	const providerChoices = value.provider !== "" && !filters.providers.includes(value.provider) ? [value.provider, ...filters.providers] : filters.providers;
	const modelChoices = value.model !== "" && !modelOptions.includes(value.model) ? [value.model, ...modelOptions] : modelOptions;
	const rangeChoices = RANGES.map((range) => ({
		value: range,
		label: t(`filter.range.${range}`)
	}));
	const granularityChoices = GRANULARITIES.map((granularity) => ({
		value: granularity,
		label: t(`filter.granularity.${granularity}`)
	}));
	const providerOptions = [{
		value: "",
		label: t("filter.providerAll")
	}, ...providerChoices.map((provider) => ({
		value: provider,
		label: provider
	}))];
	const modelMenuOptions = [{
		value: "",
		label: t("filter.modelAll")
	}, ...modelChoices.map((model) => ({
		value: model,
		label: model
	}))];
	const workdirMenuOptions = buildWorkdirOptions(filters.workdirs ?? [], value.workdir ?? "", {
		all: t("filter.workdirAll"),
		uncategorized: t("filter.workdirUncategorized")
	});
	const selectRange = (range) => {
		const granularity = defaultGranularity(range);
		if (range === "custom") {
			onChange({
				...value,
				range,
				granularity,
				startDate: normalizeDateInputForGranularity(value.startDate, granularity, 0),
				endDate: normalizeDateInputForGranularity(value.endDate, granularity, 23)
			});
			return;
		}
		onChange({
			...value,
			range,
			granularity
		});
	};
	const selectGranularity = (granularity) => {
		if (granularity === value.granularity) return;
		if (value.range === "custom" || drilldownActive) {
			onChange({
				...value,
				granularity,
				startDate: normalizeDateInputForGranularity(value.startDate, granularity, 0),
				endDate: normalizeDateInputForGranularity(value.endDate, granularity, 23)
			});
			return;
		}
		onChange({
			...value,
			granularity
		});
	};
	const updateCustomDate = (patch) => {
		onChange({
			...value,
			...drilldownActive ? { range: "custom" } : {},
			...patch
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
	const openOnly = (menuId) => (nextOpen) => {
		setOpenMenu((current) => nextOpen ? menuId : current === menuId ? null : current);
	};
	const drilldownActive = drilldownDate != null && onClearDrilldown !== void 0;
	const brushCapsuleActive = brushActive && onClearBrush !== void 0;
	const capsuleActive = drilldownActive || brushCapsuleActive;
	const rangeLabel = t(`filter.range.${value.range}`);
	const capsuleLabel = drilldownActive ? t("filter.tempRange") : rangeLabel;
	const rangeDisplay = brushCapsuleActive ? `<${capsuleLabel}` : drilldownActive ? capsuleLabel : void 0;
	const capsuleClearLabel = brushCapsuleActive ? t("filter.brushClear") : t("filter.drilldownBack");
	const metricLabel = t(metric === "tokens" ? "chart.metricTokens" : "chart.metricCost");
	const toggleMetric = () => {
		onMetricChange(metric === "tokens" ? "cost" : "tokens");
	};
	const clearCapsule = (event) => {
		event.stopPropagation();
		if (brushCapsuleActive) onClearBrush?.();
		else onClearDrilldown?.();
	};
	const rangeMenu = /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SelectMenu, {
		id: MENU_RANGE,
		ariaLabel: t("filter.rangeLabel"),
		value: value.range,
		options: rangeChoices,
		displayValue: rangeDisplay,
		hideCaret: capsuleActive,
		onChange: (next) => {
			selectRange(next);
		},
		open: openMenu === MENU_RANGE,
		onOpenChange: openOnly(MENU_RANGE)
	});
	const showCustomRange = value.range === "custom" || drilldownActive;
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		className: "dsh-ai-usage-filters",
		children: [
			capsuleActive ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				className: "dsh-ai-usage-drilldownRange",
				children: [rangeMenu, HintBubble({
					id: CAPSULE_CLEAR_HINT_ID,
					label: capsuleClearLabel,
					placement: "bottom",
					className: "dsh-ai-usage-capsuleClearHint",
					bubbleClassName: "dsh-ai-usage-capsuleClearBubble",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: "dsh-ai-usage-drilldownClear",
						"aria-label": capsuleClearLabel,
						"aria-describedby": CAPSULE_CLEAR_HINT_ID,
						onClick: clearCapsule,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							"aria-hidden": "true",
							children: "×"
						})
					})
				})]
			}) : rangeMenu,
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SelectMenu, {
				id: MENU_GRANULARITY,
				ariaLabel: t("filter.granularityLabel"),
				value: value.granularity,
				options: granularityChoices,
				onChange: (next) => {
					selectGranularity(next);
				},
				open: openMenu === MENU_GRANULARITY,
				onOpenChange: openOnly(MENU_GRANULARITY)
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SelectMenu, {
				id: MENU_PROVIDER,
				ariaLabel: t("filter.providerLabel"),
				value: value.provider,
				options: providerOptions,
				onChange: selectProvider,
				open: openMenu === MENU_PROVIDER,
				onOpenChange: openOnly(MENU_PROVIDER)
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SelectMenu, {
				id: MENU_MODEL,
				ariaLabel: t("filter.modelLabel"),
				value: value.model,
				options: modelMenuOptions,
				onChange: (next) => {
					onChange({
						...value,
						model: next
					});
				},
				open: openMenu === MENU_MODEL,
				onOpenChange: openOnly(MENU_MODEL)
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SelectMenu, {
				id: MENU_WORKDIR,
				ariaLabel: t("filter.workdirLabel"),
				value: value.workdir ?? "",
				options: workdirMenuOptions,
				onChange: (next) => {
					onChange({
						...value,
						workdir: next
					});
				},
				open: openMenu === MENU_WORKDIR,
				onOpenChange: openOnly(MENU_WORKDIR)
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
				type: "button",
				className: "dsh-ai-usage-metricToggle",
				"aria-label": t("chart.metricToggleAria", { metric: metricLabel }),
				onClick: toggleMetric,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "dsh-ai-usage-metricToggleLabel",
					children: metricLabel
				}), MetricSwitchIcon()]
			}),
			showCustomRange ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "dsh-ai-usage-customRangeRow",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "dsh-ai-usage-customRange",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(DateInput, {
							id: INPUT_START_DATE,
							ariaLabel: t("filter.startDate"),
							hourAriaLabel: t("filter.startHour"),
							value: value.startDate,
							granularity: value.granularity,
							defaultHour: 0,
							invalid: rangeProblem !== null,
							onChange: (startDate) => {
								updateCustomDate({ startDate });
							}
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "dsh-ai-usage-rangeDash",
							"aria-hidden": "true",
							children: "–"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(DateInput, {
							id: INPUT_END_DATE,
							ariaLabel: t("filter.endDate"),
							hourAriaLabel: t("filter.endHour"),
							value: value.endDate,
							granularity: value.granularity,
							defaultHour: 23,
							invalid: rangeProblem !== null,
							onChange: (endDate) => {
								updateCustomDate({ endDate });
							}
						})
					]
				})
			}) : null,
			showCustomRange && rangeProblem !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: "dsh-ai-usage-filterHint",
				role: "alert",
				children: t(rangeProblemKey)
			}) : null
		]
	});
}

// src/client/components/PricingCatalogCard.tsx
/**
* Searchable models.dev pricing catalog card rendered beside the usage chart
* and breakdown. It reuses the breakdown table's panel, sticky-header table,
* scrolling list, and footer search styles so both cards read as one surface.
*/
/** Debounce applied to keyword edits before querying the catalog. */
const PRICING_CATALOG_DEBOUNCE_MS = 200;
/** Maximum number of catalog rows fetched for one query. */
const PRICING_CATALOG_LIMIT = 100;
function nextPricingSort(current, column) {
	if (current === null || current.column !== column) return {
		column,
		direction: "desc"
	};
	if (current.direction === "desc") return {
		column,
		direction: "asc"
	};
	return null;
}
function priceValueOf(item, column) {
	const value = item[column];
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function sortCatalogItems(items, sort) {
	if (sort === null) return [...items];
	return items.map((item, index) => ({
		item,
		index
	})).sort((left, right) => {
		const leftValue = priceValueOf(left.item, sort.column);
		const rightValue = priceValueOf(right.item, sort.column);
		if (leftValue === null || rightValue === null) {
			if (leftValue === rightValue) return 0;
			return leftValue === null ? 1 : -1;
		}
		if (leftValue !== rightValue) return sort.direction === "desc" ? rightValue - leftValue : leftValue - rightValue;
		if (left.item.model !== right.item.model) return left.item.model < right.item.model ? -1 : 1;
		if (left.item.provider !== right.item.provider) return left.item.provider < right.item.provider ? -1 : 1;
		return left.index - right.index;
	}).map((entry) => entry.item);
}
/**
* Format a catalog unit price (USD per 1M tokens), preserving an explicit zero
* price while rendering a missing quote as an em dash.
* @param value - quoted price, or `null` when the catalog has no quote.
* @returns compact `$` price string or `—`.
*/
function formatCatalogPrice(value) {
	if (value === null || !Number.isFinite(value)) return "—";
	return `${formatUnitPrice(value)}/M`;
}
function SearchIcon() {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
		className: "dsh-ai-usage-tableSearchIcon",
		"aria-hidden": "true",
		children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
			width: "13",
			height: "13",
			viewBox: "0 0 16 16",
			fill: "none",
			stroke: "currentColor",
			strokeWidth: "1.5",
			strokeLinecap: "round",
			"aria-hidden": "true",
			focusable: "false",
			children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
				cx: "7",
				cy: "7",
				r: "4.25"
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M10.25 10.25 13.5 13.5" })]
		})
	});
}
function priceHeader(label, column, sort, onToggle) {
	const active = sort !== null && sort.column === column ? sort : null;
	const ariaSort = active === null ? "none" : active.direction === "asc" ? "ascending" : "descending";
	const indicator = active === null ? null : active.direction === "asc" ? "↑" : "↓";
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
		scope: "col",
		className: "dsh-ai-usage-num",
		"aria-sort": ariaSort,
		onClick: () => {
			onToggle(column);
		},
		children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
			type: "button",
			className: "dsh-ai-usage-sortButton",
			onClick: (event) => {
				event?.stopPropagation?.();
				onToggle(column);
			},
			children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "dsh-ai-usage-sortLabel",
				children: label
			}), indicator === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "dsh-ai-usage-sortIndicator",
				"aria-hidden": "true",
				children: indicator
			})]
		})
	});
}
function catalogSourceLink() {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("a", {
		className: "dsh-ai-usage-pricingSourceLink",
		href: "https://models.dev",
		target: "_blank",
		rel: "noopener noreferrer",
		children: ["(models.dev)", /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
			className: "dsh-ai-usage-pricingSourceIcon",
			width: "11",
			height: "11",
			viewBox: "0 0 12 12",
			fill: "none",
			stroke: "currentColor",
			strokeWidth: "1.4",
			strokeLinecap: "round",
			strokeLinejoin: "round",
			"aria-hidden": "true",
			focusable: "false",
			children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M3.5 8.5 8.5 3.5" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4.5 3.5h4v4" })]
		})]
	});
}
function priceCell(value) {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
		className: "dsh-ai-usage-num",
		children: formatCatalogPrice(value)
	});
}
function emptyResult() {
	return {
		updatedAt: null,
		total: 0,
		matched: 0,
		items: []
	};
}
/**
* Render the searchable models.dev pricing catalog card.
* @param props - injected translator, Host connection, and refresh tick.
* @returns pricing catalog panel.
*/
function PricingCatalogCard({ t, connection, refreshTick = 0 }) {
	const [query, setQuery] = (0, react.useState)("");
	const [debouncedQuery, setDebouncedQuery] = (0, react.useState)("");
	const [result, setResult] = (0, react.useState)(null);
	const [loading, setLoading] = (0, react.useState)(true);
	const [sort, setSort] = (0, react.useState)(null);
	const requestSeq = (0, react.useRef)(0);
	(0, react.useEffect)(() => {
		const timer = setTimeout(() => {
			setDebouncedQuery(query.trim());
		}, 200);
		return () => {
			clearTimeout(timer);
		};
	}, [query]);
	(0, react.useEffect)(() => {
		const seq = requestSeq.current + 1;
		requestSeq.current = seq;
		const controller = new AbortController();
		setLoading(true);
		listPricing({ connection }, {
			query: debouncedQuery,
			limit: 100
		}, controller.signal).then((next) => {
			if (controller.signal.aborted || requestSeq.current !== seq) return;
			setResult(next);
			setLoading(false);
		}).catch(() => {
			if (controller.signal.aborted || requestSeq.current !== seq) return;
			setResult(emptyResult());
			setLoading(false);
		});
		return () => {
			controller.abort();
		};
	}, [
		connection,
		debouncedQuery,
		refreshTick
	]);
	const items = sortCatalogItems(result?.items ?? [], sort);
	const toggleSort = (column) => {
		setSort((current) => nextPricingSort(current, column));
	};
	const hasQuery = debouncedQuery !== "";
	const refreshing = loading && result !== null;
	const emptyMessage = result === null ? loading ? t("pricing.loading") : t("pricing.empty") : hasQuery ? t("pricing.noMatch") : t("pricing.empty");
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		className: `dsh-ai-usage-panel dsh-ai-usage-tablePanel dsh-ai-usage-pricingPanel${refreshing ? " dsh-ai-usage-refreshing" : ""}`,
		"aria-label": t("pricing.title"),
		"aria-busy": loading,
		children: [items.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			className: "dsh-ai-usage-empty dsh-ai-usage-tableEmpty",
			role: "status",
			children: emptyMessage
		}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			className: "dsh-ai-usage-tableWrap",
			children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
				className: "dsh-ai-usage-table",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("th", {
						scope: "col",
						className: "dsh-ai-usage-pricingModelHeader",
						children: [
							t("pricing.model"),
							" ",
							catalogSourceLink()
						]
					}),
					priceHeader(t("pricing.input"), "input", sort, toggleSort),
					priceHeader(t("pricing.output"), "output", sort, toggleSort),
					priceHeader(t("pricing.cacheRead"), "cacheRead", sort, toggleSort),
					priceHeader(t("pricing.cacheWrite"), "cacheWrite", sort, toggleSort)
				] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tbody", { children: items.map((item) => {
					const displayModel = modelDisplayName(item.model);
					return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
							className: "dsh-ai-usage-tdModel",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: "dsh-ai-usage-modelText",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsh-ai-usage-modelName",
									title: displayModel === item.model ? void 0 : item.model,
									children: displayModel
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsh-ai-usage-modelProvider",
									children: item.provider
								})]
							})
						}),
						priceCell(item.input),
						priceCell(item.output),
						priceCell(item.cacheRead),
						priceCell(item.cacheWrite)
					] }, `${item.provider}\u0000${item.model}`);
				}) })]
			})
		}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			className: "dsh-ai-usage-tableSearch",
			children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "dsh-ai-usage-tableSearchField",
				children: [
					SearchIcon(),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
						type: "text",
						className: "dsh-ai-usage-tableSearchInput",
						value: query,
						placeholder: t("pricing.filterPlaceholder"),
						"aria-label": t("pricing.filterPlaceholder"),
						onChange: (event) => {
							setQuery(event.target.value);
						}
					}),
					query === "" ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: "dsh-ai-usage-tableSearchClear",
						"aria-label": t("pricing.clearFilter"),
						onClick: () => {
							setQuery("");
						},
						children: "×"
					})
				]
			})
		})]
	});
}

// src/client/components/SummaryPills.tsx
/**
* Two compact summary pills for the toolbar. The tokens pill shows total
* tokens plus cache-hit rate; the cost pill shows estimated cost plus request
* count. Each opens an anchored popover with its own breakdown, and only one
* popover can be open at a time (toggle, outside click, or Escape closes it).
*/
const TOKENS_POPOVER_ID = "dsh-ai-usage-tokens-popover";
const COST_POPOVER_ID = "dsh-ai-usage-cost-popover";
function popoverRow({ label, value }) {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		className: "dsh-ai-usage-popoverRow",
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
			className: "dsh-ai-usage-popoverLabel",
			children: label
		}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
			className: "dsh-ai-usage-popoverValue",
			children: value
		})]
	});
}
const tokenIcon = () => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
	className: "dsh-ai-usage-pillIcon",
	width: "14",
	height: "14",
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	focusable: "false",
	children: [
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ellipse", {
			cx: "8",
			cy: "3.5",
			rx: "4.5",
			ry: "1.8"
		}),
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M3.5 3.5v9c0 1 2.01 1.8 4.5 1.8s4.5-.8 4.5-1.8v-9" }),
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M3.5 8c0 1 2.01 1.8 4.5 1.8s4.5-.8 4.5-1.8" })
	]
});
const costIcon = () => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
	className: "dsh-ai-usage-pillIcon",
	width: "14",
	height: "14",
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	focusable: "false",
	children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
		cx: "8",
		cy: "8",
		r: "5.25"
	}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
		cx: "8",
		cy: "8",
		r: "1",
		fill: "currentColor",
		stroke: "none"
	})]
});
/**
* Render the compact summary pills and their mutually exclusive popovers.
* @param props - query summary, cost coverage, translator.
* @returns summary pills element.
*/
function SummaryPills({ summary, costCoverage, t }) {
	const [open, setOpen] = (0, react.useState)(null);
	const rootRef = (0, react.useRef)(null);
	(0, react.useEffect)(() => {
		if (open === null || typeof document === "undefined") return;
		const handlePointerDown = (event) => {
			const root = rootRef.current;
			if (root !== null && root.contains(event.target)) return;
			setOpen(null);
		};
		const handleKeyDown = (event) => {
			if (event.key === "Escape") setOpen(null);
		};
		document.addEventListener("pointerdown", handlePointerDown);
		document.addEventListener("mousedown", handlePointerDown);
		document.addEventListener("click", handlePointerDown);
		document.addEventListener("keydown", handleKeyDown);
		return () => {
			document.removeEventListener("pointerdown", handlePointerDown);
			document.removeEventListener("mousedown", handlePointerDown);
			document.removeEventListener("click", handlePointerDown);
			document.removeEventListener("keydown", handleKeyDown);
		};
	}, [open]);
	const handleKeyDown = (event) => {
		if (event.key !== "Escape") return;
		if (open === null) return;
		event.stopPropagation();
		setOpen(null);
	};
	const toggle = (pill) => {
		setOpen((previous) => previous === pill ? null : pill);
	};
	const hitRateText = formatPercent(summary.cacheHitRate);
	const totalTokensText = formatTokens(summary.totalTokens);
	const costText = formatCoverageCost(summary.costUsd, costCoverage);
	const requestsText = formatCompactCount(summary.requests);
	const tokenPillText = t("summary.pill.tokens", {
		tokens: totalTokensText,
		rate: hitRateText
	});
	const costPillText = t("summary.pill.cost", {
		cost: costText,
		requests: requestsText
	});
	const tokenPillAria = t("summary.pill.tokensAria", {
		tokens: totalTokensText,
		rate: hitRateText
	});
	const costPillAria = t("summary.pill.costAria", {
		cost: costText,
		requests: requestsText
	});
	const costParts = summary.costParts;
	const showCostWrite = costParts !== void 0 && costParts.cacheWrite > 0;
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		ref: rootRef,
		className: "dsh-ai-usage-pills",
		onKeyDown: handleKeyDown,
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
			className: "dsh-ai-usage-pillWrap",
			children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
				type: "button",
				className: `dsh-ai-usage-pill dsh-ai-usage-pillTokens${open === "tokens" ? " dsh-ai-usage-pillOpen" : ""}`,
				"aria-expanded": open === "tokens",
				"aria-controls": TOKENS_POPOVER_ID,
				"aria-haspopup": "dialog",
				"aria-label": tokenPillAria,
				onClick: () => {
					toggle("tokens");
				},
				children: [tokenIcon(), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "dsh-ai-usage-pillText",
					children: tokenPillText
				})]
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				id: TOKENS_POPOVER_ID,
				role: "dialog",
				"aria-label": t("summary.tokensTitle"),
				className: "dsh-ai-usage-popover dsh-ai-usage-popoverTokens",
				hidden: open !== "tokens",
				children: open === "tokens" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "dsh-ai-usage-popoverHead",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "dsh-ai-usage-popoverTitle",
							children: t("summary.tokensTitle")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "dsh-ai-usage-popoverTotal",
							children: formatTokens(summary.totalTokens)
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "dsh-ai-usage-popoverDivider",
						"aria-hidden": "true"
					}),
					popoverRow({
						label: t("summary.cacheHit"),
						value: hitRateText
					}),
					popoverRow({
						label: t("summary.uncachedInput"),
						value: formatTokens(summary.inputTokens)
					}),
					popoverRow({
						label: t("summary.cacheRead"),
						value: formatTokens(summary.cacheReadTokens)
					}),
					popoverRow({
						label: t("summary.output"),
						value: formatTokens(summary.outputTokens)
					}),
					summary.cacheWriteTokens > 0 ? popoverRow({
						label: t("summary.cacheWrite"),
						value: formatTokens(summary.cacheWriteTokens)
					}) : null
				] }) : null
			})]
		}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
			className: "dsh-ai-usage-pillWrap",
			children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
				type: "button",
				className: `dsh-ai-usage-pill dsh-ai-usage-pillCost${open === "cost" ? " dsh-ai-usage-pillOpen" : ""}`,
				"aria-expanded": open === "cost",
				"aria-controls": COST_POPOVER_ID,
				"aria-haspopup": "dialog",
				"aria-label": costPillAria,
				onClick: () => {
					toggle("cost");
				},
				children: [costIcon(), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "dsh-ai-usage-pillText",
					children: costPillText
				})]
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				id: COST_POPOVER_ID,
				role: "dialog",
				"aria-label": t("summary.cost"),
				className: "dsh-ai-usage-popover dsh-ai-usage-popoverCost",
				hidden: open !== "cost",
				children: open === "cost" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "dsh-ai-usage-popoverHead",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "dsh-ai-usage-popoverTitle",
							children: t("summary.cost")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "dsh-ai-usage-popoverTotal",
							children: costText
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "dsh-ai-usage-popoverDivider",
						"aria-hidden": "true"
					}),
					costParts === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						popoverRow({
							label: t("summary.input"),
							value: formatUsd(costParts.input)
						}),
						popoverRow({
							label: t("summary.output"),
							value: formatUsd(costParts.output)
						}),
						popoverRow({
							label: t("summary.cacheRead"),
							value: formatUsd(costParts.cacheRead)
						}),
						showCostWrite ? popoverRow({
							label: t("summary.cacheWrite"),
							value: formatUsd(costParts.cacheWrite)
						}) : null
					] }),
					popoverRow({
						label: t("summary.requests"),
						value: requestsText
					})
				] }) : null
			})]
		})]
	});
}

// src/client/chart-sources.ts
/** Number of sources given their own color/legend entry. */
const TOP_SOURCE_LIMIT = 4;
const PRICING_STATUS_RANK = {
	free: 0,
	matched: 1,
	reference: 2,
	"no-price": 3,
	unmatched: 4
};
function weakerPricingStatus(left, right) {
	return PRICING_STATUS_RANK[left] >= PRICING_STATUS_RANK[right] ? left : right;
}
function finiteNonNegative$1(value) {
	return Number.isFinite(value) && value > 0 ? value : 0;
}
/**
* Whether a source carries any token or cost activity. Empty placeholders
* (`totalTokens === 0 && costUsd === 0`) are filtered out of bars, legends,
* and tooltip rows so they never create a hollow "Other" entry.
* @param source - raw provider/model source.
* @returns true when the source has tokens or recorded cost.
*/
function isMeaningfulSource(source) {
	return finiteNonNegative$1(source.totalTokens) > 0 || finiteNonNegative$1(source.costUsd) > 0;
}
/**
* Stable key for a raw provider/model pair.
* @param provider - raw provider name.
* @param model - raw model id.
* @returns collision-free key.
*/
function sourceKey(provider, model) {
	return `${provider}\u0000${model}`;
}
/**
* Stable aggregation key for one source under the active chart grouping mode.
* `model` previews the same alignment as the breakdown table (`canonicalModel`
* first, otherwise normalized path/channel-suffix cleanup); `provider` folds
* every model of a provider together.
* @param source - raw provider/model source.
* @param groupBy - breakdown grouping mode mirrored by the chart.
* @returns aggregation key.
*/
function chartGroupKey(source, groupBy) {
	if (groupBy === "model") return `model\u0000${modelMergeKey(source)}`;
	if (groupBy === "provider") return `provider\u0000${source.provider}`;
	return sourceKey(source.provider, source.model);
}
function formatProviderCount(count, labels) {
	return labels?.providerCount?.(count) ?? `${count} providers`;
}
function formatModelCount(count, labels) {
	return labels?.modelCount?.(count) ?? `${count} models`;
}
/**
* Read the optional source array from a series point. An absent or empty array
* means the point is rendered with the legacy single-bar fallback.
* @param point - series point from the query.
* @returns source list, or undefined for a legacy point.
*/
function readSources(point) {
	const sources = point.sources;
	return Array.isArray(sources) && sources.length > 0 ? sources : void 0;
}
function compareRows(left, right) {
	if (left.value !== right.value) return right.value - left.value;
	const leftProvider = left.provider ?? "";
	const rightProvider = right.provider ?? "";
	if (leftProvider !== rightProvider) return leftProvider < rightProvider ? -1 : 1;
	if (left.model !== right.model) return left.model < right.model ? -1 : 1;
	return left.key < right.key ? -1 : left.key > right.key ? 1 : 0;
}
function compareGroups(left, right) {
	if (left.value !== right.value) return right.value - left.value;
	if (left.kind !== right.kind) return left.kind === "source" ? -1 : 1;
	const leftProvider = left.provider ?? "";
	const rightProvider = right.provider ?? "";
	if (leftProvider !== rightProvider) return leftProvider < rightProvider ? -1 : 1;
	const leftModel = left.model ?? "";
	const rightModel = right.model ?? "";
	if (leftModel !== rightModel) return leftModel < rightModel ? -1 : 1;
	if (left.label !== right.label) return left.label < right.label ? -1 : 1;
	return left.key < right.key ? -1 : left.key > right.key ? 1 : 0;
}
function createAggregate(key, source) {
	return {
		key,
		provider: source.provider,
		model: source.model,
		totalTokens: 0,
		costUsd: 0,
		knownCostUsd: 0,
		hasKnownCost: false,
		hasUnknownCost: false,
		pricingStatus: source.pricingStatus,
		providers: /* @__PURE__ */ new Set(),
		models: /* @__PURE__ */ new Map(),
		displayFallback: "",
		memberCount: 0
	};
}
function addSourceToAggregate(aggregate, source) {
	const totalTokens = finiteNonNegative$1(source.totalTokens);
	const costUsd = finiteNonNegative$1(source.costUsd);
	const unknown = isUnknownPricingStatus(source.pricingStatus);
	aggregate.totalTokens += totalTokens;
	aggregate.costUsd += costUsd;
	if (unknown) aggregate.hasUnknownCost = true;
	else {
		aggregate.knownCostUsd += costUsd;
		aggregate.hasKnownCost = true;
	}
	aggregate.pricingStatus = aggregate.memberCount === 0 ? source.pricingStatus : weakerPricingStatus(aggregate.pricingStatus, source.pricingStatus);
	aggregate.providers.add(source.provider);
	const modelKey = modelMergeKey(source);
	if (!aggregate.models.has(modelKey)) aggregate.models.set(modelKey, source.model);
	const display = displayModelName(source);
	if (typeof source.canonicalModel === "string" && source.canonicalModel.trim() !== "") {
		if (aggregate.displayCanonical === void 0) aggregate.displayCanonical = display;
	} else if (aggregate.displayFallback === "") aggregate.displayFallback = display;
	aggregate.memberCount += 1;
}
function viewOf(aggregate, groupBy, labels) {
	if (groupBy === "none") {
		const shortModel = modelDisplayName(aggregate.model);
		return {
			label: shortModel,
			legendLabel: shortModel,
			subtitle: aggregate.provider,
			...shortModel === aggregate.model ? {} : { fullLabel: aggregate.model },
			provider: aggregate.provider,
			model: aggregate.model
		};
	}
	if (groupBy === "model") {
		const display = aggregate.displayCanonical ?? aggregate.displayFallback;
		const providers = [...aggregate.providers].sort();
		const count = providers.length;
		const single = count === 1 ? providers[0] : void 0;
		return {
			label: display,
			legendLabel: display,
			subtitle: count === 0 ? void 0 : count === 1 ? single : formatProviderCount(count, labels),
			provider: single,
			model: display
		};
	}
	const provider = aggregate.provider;
	const count = aggregate.models.size;
	const rawSingleModel = count === 1 ? aggregate.models.values().next().value : void 0;
	const singleModel = rawSingleModel === void 0 ? void 0 : modelDisplayName(rawSingleModel);
	const fullSubLabel = rawSingleModel !== void 0 && rawSingleModel !== singleModel ? rawSingleModel : void 0;
	return {
		label: provider,
		legendLabel: provider,
		subtitle: count === 0 ? void 0 : count === 1 ? singleModel : formatModelCount(count, labels),
		...fullSubLabel === void 0 ? {} : { fullSubLabel },
		provider,
		model: singleModel
	};
}
/**
* Aggregate range-wide totals without depending on the active metric, so the
* top-four set and their color slots stay stable when switching Token/金额.
*/
function aggregateSources(points, groupBy) {
	const totals = /* @__PURE__ */ new Map();
	for (const point of points) {
		const sources = readSources(point);
		if (sources === void 0) continue;
		for (const source of sources) {
			if (!isMeaningfulSource(source)) continue;
			const key = chartGroupKey(source, groupBy);
			const existing = totals.get(key);
			if (existing === void 0) {
				const created = createAggregate(key, source);
				addSourceToAggregate(created, source);
				totals.set(key, created);
			} else addSourceToAggregate(existing, source);
		}
	}
	return [...totals.values()].sort((left, right) => {
		if (left.totalTokens !== right.totalTokens) return right.totalTokens - left.totalTokens;
		if (left.knownCostUsd !== right.knownCostUsd) return right.knownCostUsd - left.knownCostUsd;
		return left.key < right.key ? -1 : left.key > right.key ? 1 : 0;
	});
}
function aggregateMetricValue(aggregate, metric, groupBy) {
	if (metric === "tokens") return aggregate.totalTokens;
	return groupBy === "none" ? aggregate.costUsd : aggregate.knownCostUsd;
}
function compareCostAggregates(left, right) {
	if (left.knownCostUsd !== right.knownCostUsd) return right.knownCostUsd - left.knownCostUsd;
	if (left.totalTokens !== right.totalTokens) return right.totalTokens - left.totalTokens;
	return left.key < right.key ? -1 : left.key > right.key ? 1 : 0;
}
/**
* Select the active metric's top sources and their color slots.
*
* The token top four always anchor slots `0..3` in token-rank order. Under the
* cost metric the top four are re-selected by known cost, but any entry that
* also belongs to the token anchors keeps its original slot; only the slots
* freed by dropped token anchors are handed to new cost entrants in ascending
* order. This surfaces the biggest spenders without ever recoloring a shared
* model.
*/
function selectTopSources(aggregates, metric, groupBy) {
	const tokenTop = aggregates.slice(0, 4);
	const anchorSlots = /* @__PURE__ */ new Map();
	tokenTop.forEach((entry, index) => {
		anchorSlots.set(entry.key, index);
	});
	if (metric === "tokens") return {
		topAggregates: tokenTop,
		colorByKey: anchorSlots
	};
	const topAggregates = [...aggregates.filter((entry) => entry.knownCostUsd > 0 || aggregateMetricValue(entry, "cost", groupBy) > 0)].sort(compareCostAggregates).slice(0, 4);
	const colorByKey = /* @__PURE__ */ new Map();
	const usedSlots = /* @__PURE__ */ new Set();
	for (const entry of topAggregates) {
		const anchor = anchorSlots.get(entry.key);
		if (anchor === void 0) continue;
		colorByKey.set(entry.key, anchor);
		usedSlots.add(anchor);
	}
	let nextFreeSlot = 0;
	for (const entry of topAggregates) {
		if (colorByKey.has(entry.key)) continue;
		while (usedSlots.has(nextFreeSlot)) nextFreeSlot += 1;
		colorByKey.set(entry.key, nextFreeSlot);
		usedSlots.add(nextFreeSlot);
	}
	return {
		topAggregates,
		colorByKey
	};
}
/** Flatten every raw source present in a series (used for legend stats fallbacks). */
function collectChartSources(points) {
	const sources = [];
	for (const point of points) {
		const raw = readSources(point);
		if (raw === void 0) continue;
		for (const source of raw) sources.push(source);
	}
	return sources;
}
function sourceCoverage(sources) {
	let hasKnown = false;
	let hasUnknown = false;
	for (const source of sources) {
		if (source.requests <= 0 && source.totalTokens <= 0) continue;
		if (isUnknownPricingStatus(source.pricingStatus)) hasUnknown = true;
		else hasKnown = true;
	}
	if (!hasKnown && !hasUnknown) return "empty";
	if (hasKnown && hasUnknown) return "partial";
	return hasUnknown ? "none" : "full";
}
function bucketPlan(point, metric, topKeys, colorByKey, groupBy, labels, otherLabel) {
	const rawSources = point.sources;
	const hasSourceField = Array.isArray(rawSources);
	const sources = readSources(point);
	if (sources === void 0) return hasSourceField ? {
		hasSources: false,
		rows: [],
		groups: [],
		coverage: "empty"
	} : {
		hasSources: false,
		rows: [],
		groups: []
	};
	const meaningfulSources = sources.filter(isMeaningfulSource);
	if (meaningfulSources.length === 0) return {
		hasSources: false,
		rows: [],
		groups: [],
		coverage: "empty"
	};
	const grouped = /* @__PURE__ */ new Map();
	for (const source of meaningfulSources) {
		const key = chartGroupKey(source, groupBy);
		const existing = grouped.get(key);
		if (existing === void 0) {
			const created = createAggregate(key, source);
			addSourceToAggregate(created, source);
			grouped.set(key, created);
		} else addSourceToAggregate(existing, source);
	}
	const rows = [...grouped.values()].map((aggregate) => {
		const view = viewOf(aggregate, groupBy, labels);
		const isTop = topKeys.has(aggregate.key);
		const slot = colorByKey.get(aggregate.key);
		return {
			key: aggregate.key,
			provider: view.provider ?? "",
			model: view.model ?? "",
			label: view.label,
			subtitle: view.subtitle,
			totalTokens: aggregate.totalTokens,
			costUsd: aggregate.costUsd,
			pricingStatus: aggregate.pricingStatus,
			isTop,
			colorSlot: isTop && slot !== void 0 ? slot : "other",
			knownCostUsd: aggregate.knownCostUsd,
			hasKnownCost: aggregate.hasKnownCost,
			hasUnknownCost: aggregate.hasUnknownCost,
			value: metric === "tokens" ? aggregate.totalTokens : groupBy === "none" ? aggregate.costUsd : aggregate.knownCostUsd,
			memberCount: aggregate.memberCount
		};
	}).sort(compareRows);
	const groups = [];
	const otherRows = [];
	for (const row of rows) if (row.isTop) groups.push({
		key: row.key,
		kind: "source",
		provider: row.provider === "" ? void 0 : row.provider,
		model: row.model === "" ? void 0 : row.model,
		label: row.label,
		subtitle: row.subtitle,
		totalTokens: row.totalTokens,
		costUsd: row.costUsd,
		pricingStatus: row.pricingStatus,
		knownCostUsd: row.knownCostUsd,
		hasKnownCost: row.hasKnownCost,
		hasUnknownCost: row.hasUnknownCost,
		value: row.value,
		colorSlot: row.colorSlot,
		memberCount: row.memberCount
	});
	else otherRows.push(row);
	if (otherRows.length > 0) {
		const knownCostUsd = otherRows.reduce((sum, row) => sum + row.knownCostUsd, 0);
		groups.push({
			key: "other",
			kind: "other",
			label: otherLabel,
			totalTokens: otherRows.reduce((sum, row) => sum + row.totalTokens, 0),
			costUsd: otherRows.reduce((sum, row) => sum + row.costUsd, 0),
			knownCostUsd,
			hasKnownCost: otherRows.some((row) => row.hasKnownCost),
			hasUnknownCost: otherRows.some((row) => row.hasUnknownCost),
			value: otherRows.reduce((sum, row) => sum + row.value, 0),
			colorSlot: "other",
			memberCount: otherRows.reduce((sum, row) => sum + row.memberCount, 0)
		});
	}
	groups.sort(compareGroups);
	return {
		hasSources: true,
		rows,
		groups,
		coverage: sourceCoverage(meaningfulSources)
	};
}
/**
* Build the range-wide source plan for one metric perspective.
* @param points - series points of the current query.
* @param metric - active chart metric.
* @param otherLabel - localized label for the folded `other` legend entry.
* @returns top source keys, legend entries, and per-bucket rows/groups.
*/
function buildChartSourcePlan(points, metric, otherLabel, groupBy = "none", labels) {
	const aggregates = aggregateSources(points, groupBy);
	const { topAggregates, colorByKey } = selectTopSources(aggregates, metric, groupBy);
	const topKeys = topAggregates.map((entry) => entry.key);
	const topKeySet = new Set(topKeys);
	const foldedAggregates = aggregates.filter((entry) => !topKeySet.has(entry.key));
	const legend = topAggregates.map((entry) => {
		const slot = colorByKey.get(entry.key);
		const view = viewOf(entry, groupBy, labels);
		return {
			key: entry.key,
			kind: "source",
			provider: view.provider,
			model: view.model,
			label: view.legendLabel,
			subtitle: view.subtitle,
			...view.fullLabel === void 0 ? {} : { fullLabel: view.fullLabel },
			...view.fullSubLabel === void 0 ? {} : { fullSubLabel: view.fullSubLabel },
			value: aggregateMetricValue(entry, metric, groupBy),
			colorSlot: slot === void 0 ? "other" : slot
		};
	});
	if (foldedAggregates.length > 0) legend.push({
		key: "other",
		kind: "other",
		label: otherLabel,
		value: foldedAggregates.reduce((sum, entry) => sum + aggregateMetricValue(entry, metric, groupBy), 0),
		colorSlot: "other"
	});
	return {
		hasSources: aggregates.length > 0,
		topKeys,
		legend,
		buckets: points.map((point) => bucketPlan(point, metric, topKeySet, colorByKey, groupBy, labels, otherLabel))
	};
}
/**
* Format a source row's cost: unknown quotes show a dash, while fully known
* quotes (including explicit free) show USD. A folded `other` group that mixes
* known and unknown prices also shows a dash instead of an unqualified
* subtotal; the click-through source list keeps each row's own value.
* @param row - source or group cost fields.
* @returns display string.
*/
function sourceCostLabel(row) {
	if (!row.hasKnownCost || row.hasUnknownCost === true) return "—";
	return formatUsd(row.knownCostUsd);
}
/**
* Height reserved under the tooltip card for the X-axis baseline and its time
* labels. A tooltip's bottom edge stops above this band so it never covers
* labels such as `05:00` or `08:00`.
*/
const TOOLTIP_BOTTOM_RESERVE = 36;
/**
* Estimated tooltip height for compact padding, border, the two-line
* date/total header, and the source-list separator.
*/
const TOOLTIP_FIXED_HEIGHT = 52;
/** Estimated height reserved for the "click to see all" hint row. */
const TOOLTIP_HINT_HEIGHT = 20;
/** Main/sub line heights of a compact two-line source row. */
const TOOLTIP_SOURCE_MAIN_LINE_HEIGHT = 14;
const TOOLTIP_SOURCE_SUB_LINE_HEIGHT = 13;
const TOOLTIP_SOURCE_MIN_ROW_HEIGHT = 27;
/**
* Horizontal space reserved in a source row for the swatch, gaps, and the
* single right-aligned column that stacks the two numeric values. The
* model/provider column wraps inside the remaining width.
*/
const TOOLTIP_SOURCE_FIXED_WIDTH = 88;
/** Height of one compact single-line row in the legacy token breakdown. */
const TOOLTIP_STATIC_ROW_HEIGHT = 14;
function estimateTooltipRowHeight(row, maxWidth) {
	const modelWidth = Math.max(36, maxWidth - TOOLTIP_SOURCE_FIXED_WIDTH);
	const modelLines = Math.max(1, Math.ceil(row.label.length * 5.8 / modelWidth));
	const providerChars = row.provider?.length ?? 0;
	const providerLines = providerChars > 0 ? Math.max(1, Math.ceil(providerChars * 5.6 / modelWidth)) : 0;
	return Math.max(TOOLTIP_SOURCE_MIN_ROW_HEIGHT, modelLines * TOOLTIP_SOURCE_MAIN_LINE_HEIGHT + providerLines * TOOLTIP_SOURCE_SUB_LINE_HEIGHT + 2);
}
function tooltipRowHeights(groupCount, maxWidth, rows) {
	const total = Math.max(0, Math.floor(groupCount));
	const fallbackRowHeight = maxWidth >= 232 ? 29 : maxWidth >= 160 ? 34 : 40;
	return Array.from({ length: total }, (_, index) => {
		const row = rows?.[index];
		return row === void 0 ? fallbackRowHeight : estimateTooltipRowHeight(row, maxWidth);
	});
}
/**
* Decide how many tooltip source groups fit inside the chart frame. Each
* source shows the primary/subtitle lines in a wrapping left column and the
* two right-aligned values stacked on the right; when row estimates are
* provided, wrapped label and subtitle lengths are included.
* The estimate uses the tooltip's clamped max width and the frame's real
* height. When the full list does not fit, leading groups are kept and one
* hint row is reserved for the click-through full source panel.
* @param groupCount - number of source groups available for the bucket.
* @param maxWidth - tooltip max width already clamped to the chart frame.
* @param frameHeight - rendered chart frame height in CSS pixels.
* @param rows - optional labels/providers used to estimate wrapped row heights.
* @returns visible source count and hidden leftover count.
*/
function fitTooltipSources(groupCount, maxWidth, frameHeight, rows) {
	const total = Math.max(0, Math.floor(groupCount));
	if (total === 0) return {
		visibleCount: 0,
		hiddenCount: 0
	};
	const availableHeight = Math.max(0, frameHeight - 16);
	const room = Math.max(0, availableHeight - TOOLTIP_FIXED_HEIGHT);
	const heights = tooltipRowHeights(total, maxWidth, rows);
	if (heights.reduce((sum, height) => sum + height, 0) <= room) return {
		visibleCount: total,
		hiddenCount: 0
	};
	const limit = Math.max(0, room - TOOLTIP_HINT_HEIGHT);
	let used = 0;
	let visibleCount = 0;
	while (visibleCount < total - 1 && used + heights[visibleCount] <= limit) {
		used += heights[visibleCount];
		visibleCount += 1;
	}
	return {
		visibleCount,
		hiddenCount: total - visibleCount
	};
}
/**
* Estimate the rendered height of the tooltip card for one source budget, so
* vertical placement can clamp the card inside the frame without waiting for
* a browser layout pass.
* @param groupCount - number of source groups available for the bucket.
* @param maxWidth - tooltip width in CSS pixels.
* @param budget - visible/hidden source counts from `fitTooltipSources`.
* @param rows - optional labels/providers used to estimate wrapped heights.
* @returns estimated card height in CSS pixels.
*/
function estimateTooltipHeight(groupCount, maxWidth, budget, rows, staticRowCount = 0) {
	const visible = tooltipRowHeights(groupCount, maxWidth, rows).slice(0, Math.max(0, budget.visibleCount)).reduce((sum, height) => sum + height, 0);
	const hint = budget.hiddenCount > 0 ? TOOLTIP_HINT_HEIGHT : 0;
	const staticRows = Math.max(0, Math.floor(staticRowCount)) * TOOLTIP_STATIC_ROW_HEIGHT;
	return TOOLTIP_FIXED_HEIGHT + visible + hint + staticRows;
}
/** Preferred maximum tooltip width in pixels (compact two-line value layout). */
const TOOLTIP_MAX_WIDTH = 204;
/** Minimum gap between a tooltip and the chart's left/right edge. */
const TOOLTIP_EDGE_MARGIN = 8;
/** Horizontal gap between a bar and the beside-it tooltip. */
const TOOLTIP_BAR_GAP = 12;
/**
* Place the tooltip horizontally beside the active bar: to its right when the
* bar is in the left half of the frame, to its left otherwise. The width is
* clamped to the space on that side and the card never crosses the frame.
* @param input - bar bounds, frame width, and optional gap/margin overrides.
* @returns chosen side, left edge, and width in CSS pixels.
*/
function placeSideTooltip(input) {
	const margin = input.margin ?? 8;
	const gap = input.gap ?? 12;
	const frameWidth = Math.max(0, input.frameWidth);
	const side = (input.barLeft + input.barRight) / 2 <= frameWidth / 2 ? "right" : "left";
	const available = side === "right" ? frameWidth - margin - (input.barRight + gap) : input.barLeft - gap - margin;
	const maxWidth = input.maxWidth ?? 204;
	const width = Math.max(0, Math.min(maxWidth, available));
	const unclampedLeft = side === "right" ? input.barRight + gap : input.barLeft - gap - width;
	const left = Math.min(Math.max(unclampedLeft, margin), Math.max(margin, frameWidth - margin - width));
	return {
		side,
		left: Math.round(left * 100) / 100,
		width: Math.round(width * 100) / 100
	};
}
/**
* Place the tooltip vertically near the top / upper-middle of the active bar
* and clamp it inside the frame's safe vertical band. The card's bottom edge
* always stays above the X-axis baseline and its time labels (the bottom
* reserve), and short bars pull the card down until it rests just above that
* baseline instead of covering the axis.
* @param input - bar top, card height, frame height, and optional overrides.
* @returns top edge in CSS pixels.
*/
function tooltipTopForBar(input) {
	const margin = input.margin ?? 8;
	const offset = input.offset ?? 6;
	const bottomReserve = Math.max(0, input.bottomReserve ?? 36);
	const preferred = input.barTop - offset;
	const bottomLimit = input.frameHeight - bottomReserve;
	const maxTop = Math.max(0, bottomLimit - Math.max(0, input.cardHeight));
	return Math.round(Math.min(Math.max(preferred, Math.min(margin, maxTop)), maxTop) * 100) / 100;
}

// src/client/chart-legend.ts
function finiteNonNegative(value) {
	return Number.isFinite(value) && value > 0 ? value : 0;
}
function emptyTotals() {
	return {
		totalTokens: 0,
		inputTokens: 0,
		cacheReadTokens: 0,
		cacheWriteTokens: 0,
		costUsd: 0,
		costKnown: false,
		itemCount: 0
	};
}
function addTotals(target, source) {
	target.totalTokens += source.totalTokens;
	target.inputTokens += source.inputTokens;
	target.cacheReadTokens += source.cacheReadTokens;
	target.cacheWriteTokens += source.cacheWriteTokens;
	target.costUsd += source.costUsd;
	target.costKnown = target.costKnown || source.costKnown;
	target.itemCount += source.itemCount;
}
/**
* Aggregate breakdown/source rows into chart legend keys.
* @param rows - raw breakdown rows or series sources.
* @param groupBy - active chart grouping mode.
* @returns totals keyed by the same group key the chart plan uses.
*/
function buildChartLegendStats(rows, groupBy) {
	const stats = /* @__PURE__ */ new Map();
	for (const row of rows) {
		const totalTokens = finiteNonNegative(row.totalTokens);
		if (totalTokens <= 0 && finiteNonNegative(row.costUsd) <= 0) continue;
		const key = chartGroupKey(row, groupBy);
		let current = stats.get(key);
		if (current === void 0) {
			current = emptyTotals();
			stats.set(key, current);
		}
		current.totalTokens += totalTokens;
		current.inputTokens += finiteNonNegative(row.inputTokens);
		current.cacheReadTokens += finiteNonNegative(row.cacheReadTokens);
		current.cacheWriteTokens += finiteNonNegative(row.cacheWriteTokens);
		if (!isUnknownPricingStatus(row.pricingStatus)) {
			current.costKnown = true;
			current.costUsd += finiteNonNegative(row.costUsd);
		}
	}
	return stats;
}
/**
* Add an `other` totals entry that sums every group outside the active top
* keys. Its `itemCount` is the number of folded legend groups.
* @param stats - per-group totals.
* @param topKeys - keys currently colored as top sources.
* @returns a copy of `stats` with `other` appended when non-empty.
*/
function withOtherLegendTotals(stats, topKeys) {
	const result = new Map(stats);
	const top = new Set(topKeys);
	const other = emptyTotals();
	let itemCount = 0;
	for (const [key, totals] of stats) {
		if (top.has(key)) continue;
		addTotals(other, totals);
		itemCount += 1;
	}
	if (itemCount > 0) {
		other.itemCount = itemCount;
		result.set("other", other);
	}
	return result;
}
/**
* Format a legend hover bubble's single-line segments.
* @param entry - legend entry (`source` or `other`).
* @param totals - range-wide totals for the entry.
* @param metric - active chart metric whose segment is highlighted.
* @param formatItems - localized formatter for the folded item count.
* @returns ordered bubble segments without separators.
*/
function legendBubbleSegments(entry, totals, metric, formatItems) {
	const resolved = totals ?? emptyTotals();
	const promptTokens = resolved.inputTokens + resolved.cacheReadTokens + resolved.cacheWriteTokens;
	const rate = promptTokens > 0 ? formatPercent(resolved.cacheReadTokens / promptTokens) : "—";
	const segments = [
		{
			key: "tokens",
			text: `${formatTokens(resolved.totalTokens)} tok`,
			primary: metric === "tokens"
		},
		{
			key: "cost",
			text: resolved.costKnown ? formatUsd(resolved.costUsd) : "—",
			primary: metric === "cost"
		},
		{
			key: "rate",
			text: rate,
			primary: false
		}
	];
	if (entry.kind === "other") segments.push({
		key: "items",
		text: formatItems(resolved.itemCount),
		primary: false
	});
	return segments;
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
* bars growing upward from the zero baseline. When a point carries `sources`
* the bar is stacked by the raw provider/model combination (top four sources
* range-wide plus a folded "other" group); without `sources` the legacy single
* bar is kept. The whole slot owns brush drag and double-click interaction,
* while a tight hover rect around each non-zero bar shows the detail tooltip.
*/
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
const TOOLTIP_HOVER_DELAY_MS = 350;
const BRUSH_HANDLE_HIT_WIDTH = 12;
const BRUSH_LABEL_CHAR_WIDTH = 6;
const BRUSH_LABEL_GAP = 8;
function pad2$1(value) {
	return String(value).padStart(2, "0");
}
function formatAxisTimeLines(ms, granularity, spanMs) {
	const date = new Date(ms);
	const day = `${pad2$1(date.getMonth() + 1)}-${pad2$1(date.getDate())}`;
	if (granularity === "day") return [day];
	const time = `${pad2$1(date.getHours())}:${pad2$1(date.getMinutes())}`;
	return spanMs > 864e5 ? [day, time] : [time];
}
function formatPointLabel(ms, granularity) {
	return granularity === "day" ? formatDateTimeLocal(ms).slice(0, 10) : formatDateTimeLocal(ms);
}
function dayKeyOf(ms) {
	const date = new Date(ms);
	return `${date.getFullYear()}-${pad2$1(date.getMonth() + 1)}-${pad2$1(date.getDate())}`;
}
function formatBrushDayLabel(ms) {
	const date = new Date(ms);
	return `${pad2$1(date.getMonth() + 1)}-${pad2$1(date.getDate())}`;
}
function formatBrushHourLabel(ms) {
	return `${pad2$1(new Date(ms).getHours())}:00`;
}
function brushContainsIndex(selection, index) {
	const start = Math.min(selection.startIndex, selection.endIndex);
	const end = Math.max(selection.startIndex, selection.endIndex);
	return index >= start && index <= end;
}
function sameBrushSelection(left, right) {
	return left.startIndex === right.startIndex && left.endIndex === right.endIndex && left.startMs === right.startMs && left.endMs === right.endMs;
}
function matchesPointerId(activePointerId, event) {
	if (activePointerId === null || typeof event.pointerId !== "number") return true;
	return event.pointerId === activePointerId;
}
function brushEdgeTargetIndex(viewBoxX, plotLeft, slotWidth, count, edge) {
	if (count <= 0 || !(slotWidth > 0)) return 0;
	const raw = (viewBoxX - plotLeft) / slotWidth;
	const index = edge === "start" ? Math.floor(raw) : Math.ceil(raw) - 1;
	return Math.max(0, Math.min(count - 1, index));
}
function isZeroUsage(point) {
	return point.totalTokens === 0 && point.costUsd === 0;
}
function buildXTicks(count, plotWidth) {
	if (count <= 0) return [];
	const maxLabels = Math.max(2, Math.floor(plotWidth / 90));
	if (count <= maxLabels) return Array.from({ length: count }, (_, index) => index);
	const indexes = /* @__PURE__ */ new Set();
	for (let step = 0; step < maxLabels; step += 1) indexes.add(Math.round(step / (maxLabels - 1) * (count - 1)));
	return [...indexes].sort((left, right) => left - right);
}
function sourceColorClass(slot) {
	return slot === "other" ? "dsh-ai-usage-sourceOther" : `dsh-ai-usage-source${slot}`;
}
function renderSourceRow({ rowKey, colorSlot, label, subtitle, tokens, cost, metric }) {
	const tokensFirst = metric === "tokens";
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		className: "dsh-ai-usage-sourceRow",
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: `dsh-ai-usage-sourceSwatch ${sourceColorClass(colorSlot)}`,
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "dsh-ai-usage-sourceModel",
				children: label
			}),
			subtitle === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "dsh-ai-usage-sourceProvider",
				children: subtitle
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "dsh-ai-usage-sourceValues",
				children: tokensFirst ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "dsh-ai-usage-sourceTokens dsh-ai-usage-sourceValueMain",
					children: tokens
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "dsh-ai-usage-sourceCost dsh-ai-usage-sourceValueSub",
					children: cost
				})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "dsh-ai-usage-sourceCost dsh-ai-usage-sourceValueMain",
					children: cost
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "dsh-ai-usage-sourceTokens dsh-ai-usage-sourceValueSub",
					children: tokens
				})] })
			})
		]
	}, rowKey);
}
/**
* Render the trend panel for the active query.
* @param props - series points, granularity, controlled metric, change callback, coverage, translator.
* @returns chart panel element.
*/
function UsageBarChart({ series, granularity, metric, groupBy = "none", breakdown, legendBreakdown, costCoverage, onDayDoubleClick, onDrilldownBack, brushSelection = null, onBrushChange, onBrushDoubleClick, t }) {
	const [width, setWidth] = (0, react.useState)(DEFAULT_CHART_WIDTH);
	const [actualWidth, setActualWidth] = (0, react.useState)(DEFAULT_CHART_WIDTH);
	const [hoverIndex, setHoverIndex] = (0, react.useState)(null);
	const [focusIndex, setFocusIndex] = (0, react.useState)(null);
	const [previewBrush, setPreviewBrush] = (0, react.useState)(null);
	const [activeBrushHandle, setActiveBrushHandle] = (0, react.useState)(null);
	const [legendHoverKey, setLegendHoverKey] = (0, react.useState)(null);
	const [legendFocusKey, setLegendFocusKey] = (0, react.useState)(null);
	const [rovingIndex, setRovingIndex] = (0, react.useState)(0);
	const frameRef = (0, react.useRef)(null);
	const slotRefs = (0, react.useRef)([]);
	const brushDragCleanupRef = (0, react.useRef)(null);
	const activeDragPointerIdRef = (0, react.useRef)(null);
	const handleDraggedRef = (0, react.useRef)(false);
	const hoverIndexRef = (0, react.useRef)(null);
	const hoverTimerRef = (0, react.useRef)(null);
	const pendingHoverIndexRef = (0, react.useRef)(null);
	const suppressNextDblClickRef = (0, react.useRef)(false);
	const suppressDblClickAtRef = (0, react.useRef)(0);
	const cancelHoverTimer = () => {
		if (hoverTimerRef.current !== null) {
			clearTimeout(hoverTimerRef.current);
			hoverTimerRef.current = null;
		}
		pendingHoverIndexRef.current = null;
	};
	(0, react.useEffect)(() => {
		const node = frameRef.current;
		if (node === null) return;
		const update = () => {
			const measured = Math.round(node.clientWidth);
			const next = Math.max(MIN_CHART_WIDTH, measured > 0 ? measured : DEFAULT_CHART_WIDTH);
			const nextActual = measured > 0 ? Math.max(1, measured) : DEFAULT_CHART_WIDTH;
			setWidth((previous) => previous === next ? previous : next);
			setActualWidth((previous) => previous === nextActual ? previous : nextActual);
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
	const setHover = (next) => {
		hoverIndexRef.current = next;
		setHoverIndex((previous) => previous === next ? previous : next);
	};
	(0, react.useEffect)(() => {
		brushDragCleanupRef.current?.();
		cancelHoverTimer();
		setHover(null);
		setFocusIndex(null);
		setPreviewBrush(null);
		setActiveBrushHandle(null);
		setLegendHoverKey(null);
		setLegendFocusKey(null);
		setRovingIndex(0);
		suppressNextDblClickRef.current = false;
		handleDraggedRef.current = false;
	}, [
		series,
		metric,
		groupBy,
		granularity
	]);
	(0, react.useEffect)(() => () => {
		cancelHoverTimer();
		brushDragCleanupRef.current?.();
	}, []);
	const values = series.map((point) => metric === "tokens" ? point.totalTokens : point.costUsd);
	const hasData = chartHasData(metric, series.length, costCoverage);
	const sourcePlan = buildChartSourcePlan(series, metric, t("chart.other"), groupBy, {
		providerCount: (count) => t("table.group.providerCount", { count }),
		modelCount: (count) => t("table.group.modelCount", { count })
	});
	const legendTotals = withOtherLegendTotals(buildChartLegendStats(legendBreakdown ?? breakdown ?? collectChartSources(series), groupBy), sourcePlan.topKeys);
	const activeLegendKey = legendHoverKey ?? legendFocusKey;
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
	const svgHeight = granularity === "hour" && spanMs > 864e5 ? 272 : CHART_HEIGHT;
	const xTicks = buildXTicks(series.length, plotWidth);
	const activeIndex = hoverIndex ?? focusIndex;
	const activePoint = activeIndex !== null ? series[activeIndex] : void 0;
	const showTooltip = activeLegendKey === null && activePoint !== void 0 && !isZeroUsage(activePoint) && previewBrush === null;
	const dayDrillDown = granularity === "day" && onDrilldownBack === void 0 ? onDayDoubleClick : void 0;
	const plotDoubleClick = onDrilldownBack;
	const hoverHitDoubleClick = brushSelection !== null || granularity === "day" && onDayDoubleClick !== void 0 || plotDoubleClick !== void 0;
	const activeBucket = activeIndex !== null ? sourcePlan.buckets[activeIndex] : void 0;
	const activeCoverage = activeBucket?.coverage ?? costCoverage;
	const frameHeight = actualWidth > 0 && width > 0 ? svgHeight * (actualWidth / width) : svgHeight;
	const scale = width > 0 ? actualWidth / width : 1;
	const activeBarLeft = activeIndex !== null ? barX(activeIndex) * scale : 0;
	const activeBarRight = activeIndex !== null ? (barX(activeIndex) + barWidth) * scale : 0;
	const activeBarTop = activeIndex !== null ? (baseY - barHeight(values[activeIndex] ?? 0)) * scale : 0;
	const sideTooltip = placeSideTooltip({
		barLeft: activeBarLeft,
		barRight: activeBarRight,
		frameWidth: actualWidth
	});
	const tooltipSourceRows = activeBucket?.hasSources === true ? activeBucket.groups.map((group) => ({
		label: group.label,
		provider: group.subtitle
	})) : [];
	const tooltipSourceCount = activeBucket?.hasSources === true ? activeBucket.groups.length : 0;
	const tooltipSourceBudget = fitTooltipSources(tooltipSourceCount, sideTooltip.width, frameHeight, tooltipSourceRows);
	const tooltipHeight = estimateTooltipHeight(tooltipSourceCount, sideTooltip.width, {
		visibleCount: tooltipSourceBudget.visibleCount,
		hiddenCount: 0
	}, tooltipSourceRows, activeBucket?.hasSources === true ? 0 : 4);
	const tooltipTop = tooltipTopForBar({
		barTop: activeBarTop,
		cardHeight: tooltipHeight,
		frameHeight
	});
	const activeTokens = activePoint === void 0 ? "" : formatTokens(activePoint.totalTokens);
	const activeCost = activePoint === void 0 ? "" : formatCoverageCost(activePoint.costUsd, activeCoverage);
	const tooltipPrimary = metric === "tokens" ? activeTokens : activeCost;
	const tooltipSecondary = metric === "tokens" ? activeCost : activeTokens;
	const lastIndex = Math.max(0, series.length - 1);
	const effectiveRovingIndex = Math.min(rovingIndex, lastIndex);
	const activeBrush = previewBrush ?? brushSelection;
	const brushSpan = activeBrush === null || series.length === 0 ? null : {
		start: Math.max(0, Math.min(lastIndex, Math.min(activeBrush.startIndex, activeBrush.endIndex))),
		end: Math.max(0, Math.min(lastIndex, Math.max(activeBrush.startIndex, activeBrush.endIndex)))
	};
	const brushLeft = brushSpan === null ? 0 : PADDING.left + brushSpan.start * slotWidth;
	const brushRight = brushSpan === null ? 0 : PADDING.left + (brushSpan.end + 1) * slotWidth;
	const brushLabels = (() => {
		if (brushSpan === null) return null;
		const startPoint = series[brushSpan.start];
		const endPoint = series[brushSpan.end];
		if (startPoint === void 0 || endPoint === void 0) return null;
		const count = brushSpan.end - brushSpan.start + 1;
		const fallback = () => [{
			key: "single",
			text: `${count}${granularity === "hour" ? "h" : "d"}`,
			className: "dsh-ai-usage-brushLabel dsh-ai-usage-brushLabelSingle"
		}];
		if (brushSpan.start === brushSpan.end) return fallback();
		const sameDay = dayKeyOf(startPoint.bucketMs) === dayKeyOf(endPoint.bucketMs);
		const crossDay = granularity === "hour" && !sameDay;
		const leftText = granularity === "day" ? formatBrushDayLabel(startPoint.bucketMs) : formatBrushHourLabel(startPoint.bucketMs);
		const rightText = granularity === "day" ? formatBrushDayLabel(endPoint.bucketMs) : formatBrushHourLabel(endPoint.bucketMs);
		const leftChars = crossDay ? Math.max(formatBrushDayLabel(startPoint.bucketMs).length, leftText.length) : leftText.length;
		const rightChars = crossDay ? Math.max(formatBrushDayLabel(endPoint.bucketMs).length, rightText.length) : rightText.length;
		if (Math.max(0, (brushRight - brushLeft) * scale - 12) < (leftChars + rightChars) * BRUSH_LABEL_CHAR_WIDTH + BRUSH_LABEL_GAP) return fallback();
		if (crossDay) return [
			{
				key: "start-date",
				text: formatBrushDayLabel(startPoint.bucketMs),
				className: "dsh-ai-usage-brushLabel dsh-ai-usage-brushLabelStart"
			},
			{
				key: "start-time",
				text: leftText,
				className: "dsh-ai-usage-brushLabel dsh-ai-usage-brushLabelInside dsh-ai-usage-brushLabelStart"
			},
			{
				key: "end-date",
				text: formatBrushDayLabel(endPoint.bucketMs),
				className: "dsh-ai-usage-brushLabel dsh-ai-usage-brushLabelEnd"
			},
			{
				key: "end-time",
				text: rightText,
				className: "dsh-ai-usage-brushLabel dsh-ai-usage-brushLabelInside dsh-ai-usage-brushLabelEnd"
			}
		];
		return [{
			key: "start",
			text: leftText,
			className: "dsh-ai-usage-brushLabel dsh-ai-usage-brushLabelStart"
		}, {
			key: "end",
			text: rightText,
			className: "dsh-ai-usage-brushLabel dsh-ai-usage-brushLabelEnd"
		}];
	})();
	const brushLabelContainerStyle = brushSpan === null ? void 0 : {
		left: `${brushLeft * scale}px`,
		top: `${PADDING.top * scale}px`,
		width: `${Math.max(0, (brushRight - brushLeft) * scale)}px`,
		height: `${plotHeight * scale}px`
	};
	const emptyMessage = metric === "tokens" ? t("chart.empty") : costCoverage === "none" ? t("chart.noPricing") : t("chart.empty");
	const pointerToViewBoxX = (event) => {
		const owner = event.currentTarget?.ownerSVGElement ?? null;
		const rect = typeof owner?.getBoundingClientRect === "function" ? owner.getBoundingClientRect() : null;
		const renderedWidth = rect !== null && rect.width > 0 ? rect.width : width;
		const viewBoxPerCssPixel = renderedWidth > 0 ? width / renderedWidth : 1;
		const svgLeft = rect?.left ?? 0;
		return (clientX) => (clientX - svgLeft) * viewBoxPerCssPixel;
	};
	const clearHover = (index) => {
		if (index !== void 0) {
			if (pendingHoverIndexRef.current === index) cancelHoverTimer();
			if (hoverIndexRef.current === index) setHover(null);
			return;
		}
		cancelHoverTimer();
		setHover(null);
	};
	const activate = (index) => {
		if (previewBrush !== null) return;
		if (hoverIndexRef.current === index) return;
		if (pendingHoverIndexRef.current === index) return;
		cancelHoverTimer();
		setHover(null);
		pendingHoverIndexRef.current = index;
		hoverTimerRef.current = setTimeout(() => {
			hoverTimerRef.current = null;
			pendingHoverIndexRef.current = null;
			setHover(index);
		}, 350);
	};
	const clearBarSelection = () => {
		clearHover();
		setFocusIndex(null);
	};
	const focusSlot = (index) => {
		clearHover();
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
	const handleDoubleClick = (index, bucketMs, fromHoverHit) => {
		if (suppressNextDblClickRef.current) {
			suppressNextDblClickRef.current = false;
			if (Date.now() - suppressDblClickAtRef.current <= 600) return;
		}
		if (brushSelection !== null) {
			if (onBrushDoubleClick !== void 0 && brushContainsIndex(brushSelection, index)) onBrushDoubleClick(brushSelection);
			return;
		}
		if (previewBrush !== null) return;
		if (fromHoverHit && granularity === "day" && onDayDoubleClick !== void 0) {
			onDayDoubleClick(bucketMs);
			return;
		}
		if (dayDrillDown !== void 0) {
			dayDrillDown(bucketMs);
			return;
		}
		plotDoubleClick?.();
	};
	const handleSlotPointerDown = (event, index) => {
		const incomingPointerId = event !== void 0 && typeof event.pointerId === "number" ? event.pointerId : null;
		if (brushDragCleanupRef.current !== null && incomingPointerId !== null && activeDragPointerIdRef.current !== null && incomingPointerId !== activeDragPointerIdRef.current) return;
		if (event?.button === 0) clearHover();
		if (event === void 0) return;
		if (event.button !== 0) return;
		if (onBrushChange === void 0 || typeof window === "undefined" || series.length === 0) return;
		brushDragCleanupRef.current?.();
		const toViewBoxX = pointerToViewBoxX(event);
		const startClientX = typeof event.clientX === "number" ? event.clientX : 0;
		const activePointerId = incomingPointerId;
		const anchorIndex = index;
		let moved = false;
		const computeSelection = (clientX) => {
			const viewBoxX = toViewBoxX(clientX);
			const targetIndex = brushSlotIndexAt(viewBoxX, PADDING.left, slotWidth, series.length);
			return buildBrushSelection(series, anchorIndex, targetIndex, granularity);
		};
		const handleMove = (moveEvent) => {
			if (!matchesPointerId(activePointerId, moveEvent)) return;
			const clientX = typeof moveEvent.clientX === "number" ? moveEvent.clientX : startClientX;
			if (!moved) {
				if (Math.abs(clientX - startClientX) <= 6) return;
				moved = true;
				clearHover();
				setFocusIndex(null);
				if (typeof moveEvent.preventDefault === "function") moveEvent.preventDefault();
			}
			const selection = computeSelection(clientX);
			if (selection === null) return;
			setPreviewBrush((previous) => previous !== null && sameBrushSelection(previous, selection) ? previous : selection);
		};
		const detach = () => {
			window.removeEventListener("pointermove", handleMove);
			window.removeEventListener("pointerup", handleUp);
			window.removeEventListener("pointercancel", handleCancel);
			if (brushDragCleanupRef.current === detach) {
				brushDragCleanupRef.current = null;
				activeDragPointerIdRef.current = null;
			}
		};
		const finish = (upEvent, cancelled) => {
			detach();
			setPreviewBrush(null);
			if (cancelled) return;
			if (moved && upEvent !== null) {
				const selection = computeSelection(upEvent.clientX);
				if (selection !== null) onBrushChange(selection);
				return;
			}
			if (!moved && brushSelection !== null) {
				if (brushContainsIndex(brushSelection, anchorIndex)) return;
				suppressNextDblClickRef.current = true;
				suppressDblClickAtRef.current = Date.now();
				onBrushChange(null);
			}
		};
		const handleUp = (upEvent) => {
			if (!matchesPointerId(activePointerId, upEvent)) return;
			finish(upEvent, false);
		};
		const handleCancel = (cancelEvent) => {
			if (!matchesPointerId(activePointerId, cancelEvent)) return;
			finish(null, true);
		};
		window.addEventListener("pointermove", handleMove);
		window.addEventListener("pointerup", handleUp);
		window.addEventListener("pointercancel", handleCancel);
		brushDragCleanupRef.current = detach;
		activeDragPointerIdRef.current = activePointerId;
	};
	const handleBrushHandlePointerDown = (event, edge) => {
		event.stopPropagation();
		if (event.button !== 0) return;
		if (onBrushChange === void 0 || typeof window === "undefined" || series.length === 0) return;
		if (brushSelection === null) return;
		const incomingPointerId = typeof event.pointerId === "number" ? event.pointerId : null;
		if (brushDragCleanupRef.current !== null && incomingPointerId !== null && activeDragPointerIdRef.current !== null && incomingPointerId !== activeDragPointerIdRef.current) return;
		if (typeof event.preventDefault === "function") event.preventDefault();
		brushDragCleanupRef.current?.();
		const lockedSelection = brushSelection;
		const anchorIndex = edge === "start" ? lockedSelection.endIndex : lockedSelection.startIndex;
		const toViewBoxX = pointerToViewBoxX(event);
		const startClientX = typeof event.clientX === "number" ? event.clientX : 0;
		const activePointerId = incomingPointerId;
		let moved = false;
		handleDraggedRef.current = false;
		setPreviewBrush(null);
		setHoverIndex(null);
		setFocusIndex(null);
		setActiveBrushHandle(edge);
		const computeSelection = (clientX) => {
			const targetIndex = brushEdgeTargetIndex(toViewBoxX(clientX), PADDING.left, slotWidth, series.length, edge);
			return buildBrushSelection(series, anchorIndex, targetIndex, granularity);
		};
		const handleMove = (moveEvent) => {
			if (!matchesPointerId(activePointerId, moveEvent)) return;
			moved = true;
			handleDraggedRef.current = true;
			setActiveBrushHandle(edge);
			if (typeof moveEvent.preventDefault === "function") moveEvent.preventDefault();
			const clientX = typeof moveEvent.clientX === "number" ? moveEvent.clientX : startClientX;
			const selection = computeSelection(clientX);
			if (selection === null) return;
			setPreviewBrush((previous) => previous !== null && sameBrushSelection(previous, selection) ? previous : selection);
		};
		const detach = () => {
			window.removeEventListener("pointermove", handleMove);
			window.removeEventListener("pointerup", handleUp);
			window.removeEventListener("pointercancel", handleCancel);
			if (brushDragCleanupRef.current === detach) {
				brushDragCleanupRef.current = null;
				activeDragPointerIdRef.current = null;
			}
		};
		const finish = (upEvent, cancelled) => {
			detach();
			setPreviewBrush(null);
			setActiveBrushHandle(null);
			if (cancelled || upEvent === null) return;
			const upClientX = typeof upEvent.clientX === "number" ? upEvent.clientX : startClientX;
			if (!moved && upClientX === startClientX) return;
			const selection = computeSelection(upClientX);
			if (selection === null) return;
			if (sameBrushSelection(selection, lockedSelection)) return;
			onBrushChange(selection);
		};
		const handleUp = (upEvent) => {
			if (!matchesPointerId(activePointerId, upEvent)) return;
			finish(upEvent, false);
		};
		const handleCancel = (cancelEvent) => {
			if (!matchesPointerId(activePointerId, cancelEvent)) return;
			finish(null, true);
		};
		window.addEventListener("pointermove", handleMove);
		window.addEventListener("pointerup", handleUp);
		window.addEventListener("pointercancel", handleCancel);
		brushDragCleanupRef.current = detach;
		activeDragPointerIdRef.current = activePointerId;
	};
	const renderGroupRow = (group) => renderSourceRow({
		rowKey: group.key,
		colorSlot: group.colorSlot,
		label: group.kind === "other" ? t("chart.other") : group.label,
		subtitle: group.kind === "other" ? void 0 : group.subtitle,
		tokens: formatTokens(group.totalTokens),
		cost: sourceCostLabel(group),
		metric
	});
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		className: "dsh-ai-usage-panel dsh-ai-usage-barChartPanel",
		children: [hasData && sourcePlan.legend.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			className: "dsh-ai-usage-panelHead dsh-ai-usage-barChartHead",
			children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "dsh-ai-usage-chartLegend",
				role: "list",
				"aria-label": t("chart.sources"),
				children: sourcePlan.legend.map((entry, index) => {
					const bubbleId = `dsh-ai-usage-legend-hint-${index}`;
					const bubbleLabel = legendBubbleSegments(entry, legendTotals.get(entry.key), metric, (count) => t("chart.legendItems", { count })).map((segment, segmentIndex) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						className: "dsh-ai-usage-chartLegendBubblePart",
						children: [segmentIndex > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "dsh-ai-usage-chartLegendBubbleSep",
							"aria-hidden": "true",
							children: " · "
						}) : null, /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: segment.primary ? "dsh-ai-usage-chartLegendBubblePrimary" : "dsh-ai-usage-chartLegendBubbleSecondary",
							children: segment.text
						})]
					}, segment.key));
					return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						role: "listitem",
						className: `dsh-ai-usage-chartLegendItem${activeLegendKey === entry.key ? " dsh-ai-usage-chartLegendItemActive" : ""}`,
						children: HintBubble({
							id: bubbleId,
							label: bubbleLabel,
							placement: "bottom",
							className: index >= sourcePlan.legend.length - 1 ? "dsh-ai-usage-chartLegendHint dsh-ai-usage-chartLegendHintEnd" : "dsh-ai-usage-chartLegendHint",
							bubbleClassName: "dsh-ai-usage-chartLegendBubble",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: "dsh-ai-usage-chartLegendTrigger",
								tabIndex: 0,
								"aria-describedby": bubbleId,
								onPointerEnter: () => {
									clearBarSelection();
									setLegendHoverKey(entry.key);
								},
								onPointerDown: () => {
									clearHover();
									setLegendHoverKey(entry.key);
								},
								onPointerLeave: () => {
									setLegendHoverKey((current) => current === entry.key ? null : current);
								},
								onPointerCancel: () => {
									setLegendHoverKey((current) => current === entry.key ? null : current);
								},
								onFocus: () => {
									clearBarSelection();
									setLegendFocusKey(entry.key);
								},
								onBlur: () => {
									setLegendFocusKey((current) => current === entry.key ? null : current);
								},
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: `dsh-ai-usage-chartLegendSwatch ${sourceColorClass(entry.colorSlot)}`,
									"aria-hidden": "true"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: "dsh-ai-usage-chartLegendLabel",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "dsh-ai-usage-chartLegendModel",
										title: entry.fullLabel,
										children: entry.label
									}), entry.subtitle === void 0 && entry.provider === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "dsh-ai-usage-chartLegendProvider",
										title: entry.fullSubLabel,
										children: entry.subtitle ?? entry.provider
									})]
								})]
							})
						})
					}, entry.key);
				})
			})
		}) : null, /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			className: "dsh-ai-usage-barChartContainer",
			children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				ref: frameRef,
				className: "dsh-ai-usage-barChartFrame",
				children: !hasData ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "dsh-ai-usage-barChartEmpty",
					children: emptyMessage
				}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
						className: "dsh-ai-usage-barChartSvg",
						role: "group",
						"aria-label": t("chart.ariaLabel"),
						width,
						height: svgHeight,
						viewBox: `0 0 ${width} ${svgHeight}`,
						onPointerLeave: () => {
							clearHover();
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", {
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
										const axisLines = formatAxisTimeLines(point.bucketMs, granularity, spanMs);
										if (axisLines.length === 2) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("text", {
											className: "dsh-ai-usage-axisText",
											x,
											y: baseY + 14,
											textAnchor: anchor,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("tspan", {
												x,
												children: axisLines[0]
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tspan", {
												x,
												dy: 13,
												children: axisLines[1]
											})]
										}, point.bucketMs);
										return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
											className: "dsh-ai-usage-axisText",
											x,
											y: 252,
											textAnchor: anchor,
											children: axisLines[0]
										}, point.bucketMs);
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
										className: "dsh-ai-usage-barBaseline",
										x1: PADDING.left,
										x2: PADDING.left + plotWidth,
										y1: baseY,
										y2: baseY
									}),
									brushSpan === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
										className: "dsh-ai-usage-brushOverlay",
										x: brushLeft,
										y: PADDING.top,
										width: Math.max(0, brushRight - brushLeft),
										height: plotHeight
									}),
									series.map((point, index) => {
										const value = values[index] ?? 0;
										const height = barHeight(value);
										if (height <= 0) return null;
										const active = activeIndex === index;
										const isOutsideBrush = brushSpan !== null && (index < brushSpan.start || index > brushSpan.end);
										const dimmed = isOutsideBrush;
										const bucket = sourcePlan.buckets[index];
										const groups = bucket?.hasSources === true ? bucket.groups.filter((group) => group.value > 0) : [];
										const groupTotal = groups.reduce((sum, group) => sum + group.value, 0);
										if (groups.length === 0 || groupTotal <= 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
											className: `dsh-ai-usage-bar${active ? " dsh-ai-usage-barActive" : ""}${dimmed ? " dsh-ai-usage-barSlotDimmed" : ""}`,
											x: barX(index),
											y: baseY - height,
											width: barWidth,
											height
										}, point.bucketMs);
										let cursor = 0;
										return groups.map((group) => {
											const start = cursor / groupTotal;
											cursor += group.value;
											const end = cursor / groupTotal;
											const bottomY = baseY - start * height;
											const topY = baseY - end * height;
											const legendClass = isOutsideBrush || activeLegendKey === null ? "" : group.key === activeLegendKey ? " dsh-ai-usage-barSegmentHighlight" : " dsh-ai-usage-barSegmentDim";
											return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
												className: `dsh-ai-usage-bar dsh-ai-usage-barSegment ${sourceColorClass(group.colorSlot)}${active ? " dsh-ai-usage-barActive" : ""}${legendClass}${dimmed ? " dsh-ai-usage-barSlotDimmed" : ""}`,
												x: barX(index),
												y: topY,
												width: barWidth,
												height: Math.max(0, bottomY - topY),
												"data-source-kind": group.kind
											}, `${point.bucketMs}-${group.key}`);
										});
									})
								]
							}),
							series.map((point, index) => {
								const active = activeIndex === index;
								const height = barHeight(values[index] ?? 0);
								const hoverHit = !isZeroUsage(point);
								const hitWidth = Math.min(slotWidth, barWidth + 12);
								const hitHeight = Math.min(plotHeight, Math.max(height + 8, 36));
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", {
									ref: (node) => {
										slotRefs.current[index] = node;
									},
									className: "dsh-ai-usage-barSlot",
									tabIndex: index === effectiveRovingIndex ? 0 : -1,
									role: "img",
									"aria-label": t("chart.slotAria", { time: formatPointLabel(point.bucketMs, granularity) }),
									"aria-describedby": active && showTooltip ? TOOLTIP_ID : void 0,
									onKeyDown: (event) => {
										handleSlotKeyDown(event, index);
									},
									onPointerDown: (event) => {
										handleSlotPointerDown(event, index);
									},
									onDoubleClick: brushSelection !== null || dayDrillDown !== void 0 || plotDoubleClick !== void 0 ? () => {
										handleDoubleClick(index, point.bucketMs, false);
									} : void 0,
									style: dayDrillDown === void 0 ? void 0 : { cursor: "pointer" },
									onFocus: () => {
										clearHover();
										setFocusIndex((previous) => previous === index ? previous : index);
										setRovingIndex(index);
									},
									onBlur: () => {
										setFocusIndex((previous) => previous === index ? null : previous);
									},
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
										className: "dsh-ai-usage-barSlotArea",
										x: slotX(index),
										y: PADDING.top,
										width: slotWidth,
										height: plotHeight,
										fill: "transparent"
									}), hoverHit ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
										className: "dsh-ai-usage-barHoverHit",
										x: barX(index) + (barWidth - hitWidth) / 2,
										y: baseY - hitHeight,
										width: hitWidth,
										height: hitHeight,
										fill: "transparent",
										onPointerEnter: () => {
											activate(index);
										},
										onPointerMove: () => {
											activate(index);
										},
										onPointerLeave: () => {
											clearHover(index);
										},
										onPointerCancel: () => {
											clearHover(index);
										},
										onDoubleClick: hoverHitDoubleClick ? (event) => {
											event?.stopPropagation?.();
											handleDoubleClick(index, point.bucketMs, true);
										} : void 0
									}) : null]
								}, `slot-${point.bucketMs}`);
							}),
							brushSpan === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
									className: `dsh-ai-usage-brushLine${activeBrushHandle === "start" ? " dsh-ai-usage-brushLineActive" : ""}`,
									x1: brushLeft,
									x2: brushLeft,
									y1: PADDING.top,
									y2: baseY
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
									className: `dsh-ai-usage-brushLine${activeBrushHandle === "end" ? " dsh-ai-usage-brushLineActive" : ""}`,
									x1: brushRight,
									x2: brushRight,
									y1: PADDING.top,
									y2: baseY
								}),
								brushSelection === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("g", {
									className: "dsh-ai-usage-brushHandles",
									children: [{
										edge: "start",
										x: brushLeft
									}, {
										edge: "end",
										x: brushRight
									}].map(({ edge, x }) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
										className: `dsh-ai-usage-brushHandle${activeBrushHandle === edge ? " dsh-ai-usage-brushHandleActive" : ""}`,
										x: x - BRUSH_HANDLE_HIT_WIDTH / 2,
										y: PADDING.top,
										width: BRUSH_HANDLE_HIT_WIDTH,
										height: plotHeight,
										fill: "transparent",
										onPointerDown: (event) => {
											handleBrushHandlePointerDown(event, edge);
										},
										onDoubleClick: (event) => {
											event?.stopPropagation?.();
											if (handleDraggedRef.current) {
												handleDraggedRef.current = false;
												return;
											}
											if (brushSelection !== null && onBrushDoubleClick !== void 0) onBrushDoubleClick(brushSelection);
										},
										onPointerEnter: () => {
											setActiveBrushHandle(edge);
										},
										onPointerLeave: () => {
											setActiveBrushHandle((current) => current === edge ? null : current);
										},
										onPointerCancel: () => {
											setActiveBrushHandle((current) => current === edge ? null : current);
										}
									}, edge))
								})
							] })
						]
					}),
					brushLabels === null || brushLabelContainerStyle === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "dsh-ai-usage-brushLabels",
						style: brushLabelContainerStyle,
						"aria-hidden": "true",
						children: brushLabels.map((label) => {
							const selectionLeftPx = brushLeft * scale;
							const selectionRightPx = brushRight * scale;
							let style;
							if (label.key === "single") {
								const half = label.text.length * BRUSH_LABEL_CHAR_WIDTH / 2;
								const maxCenter = Math.max(half + 2, actualWidth - half - 2);
								const targetCenterPx = (selectionLeftPx + selectionRightPx) / 2;
								style = { left: `${Math.min(maxCenter, Math.max(half + 2, targetCenterPx)) - selectionLeftPx}px` };
							}
							return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: label.className,
								style,
								children: label.text
							}, label.key);
						})
					}),
					showTooltip ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						id: TOOLTIP_ID,
						className: "dsh-ai-usage-tooltip",
						style: {
							left: `${sideTooltip.left}px`,
							top: `${tooltipTop}px`,
							width: `${sideTooltip.width}px`,
							maxWidth: `${sideTooltip.width}px`,
							maxHeight: `${Math.max(0, frameHeight - 36 - tooltipTop)}px`,
							minWidth: 0,
							boxSizing: "border-box"
						},
						role: "tooltip",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "dsh-ai-usage-tooltipHeader",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsh-ai-usage-tooltipHeaderMeta",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsh-ai-usage-tooltipHeaderMain",
									children: formatPointLabel(activePoint.bucketMs, granularity)
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsh-ai-usage-tooltipHeaderSub",
									children: t("table.short.total")
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsh-ai-usage-tooltipHeaderValues",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsh-ai-usage-tooltipHeaderMain",
									children: tooltipPrimary
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsh-ai-usage-tooltipHeaderSub",
									children: tooltipSecondary
								})]
							})]
						}), activeBucket?.hasSources === true ? activeBucket.groups.length > 0 && tooltipSourceBudget.visibleCount > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "dsh-ai-usage-sourceList",
							children: activeBucket.groups.slice(0, tooltipSourceBudget.visibleCount).map(renderGroupRow)
						}) : null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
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
							})
						] })]
					}) : null
				] })
			})
		})]
	});
}

// src/client/components/UsagePage.tsx
/**
* The AI usage dashboard page: a title row with right-aligned summary pills
* and refresh action, a full-width filter row, a two-column trend chart +
* breakdown layout on wide screens, and one-screen fallback stacking on
* narrow ones.
*/
/** How long the inline "Refreshed" confirmation stays visible. */
const REFRESH_FEEDBACK_MS = 1200;
const REFRESH_HINT_ID = "dsh-ai-usage-refresh-hint";
const HOUR_MS = 36e5;
function pad2(value) {
	return String(value).padStart(2, "0");
}
function formatDayZoomLabel(startDate, endDate) {
	return startDate.slice(0, 4) === endDate.slice(0, 4) ? `${startDate.slice(5)}~${endDate.slice(5)}` : `${startDate}~${endDate}`;
}
function formatHourZoomLabel(selection) {
	const start = new Date(selection.startMs);
	const end = /* @__PURE__ */ new Date(selection.endMs - HOUR_MS + 1);
	const day = (date) => `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
	const time = (date) => `${pad2(date.getHours())}:00`;
	if (start.getFullYear() === end.getFullYear() && day(start) === day(end)) return `${time(start)}~${time(end)}`;
	return `${day(start)}~${day(end)}`;
}
function createInitialFilterValue() {
	const dates = initialRangeDates();
	const prefs = loadUiPrefs();
	const range = prefs.preset ?? "24h";
	return {
		range,
		granularity: prefs.granularity ?? defaultGranularity(range),
		startDate: dates.startDate,
		endDate: dates.endDate,
		provider: "",
		model: "",
		workdir: "",
		zoomBounds: null
	};
}
function messageOf(cause) {
	if (cause instanceof Error) return cause.message;
	return typeof cause === "string" ? cause : "";
}
function RefreshIcon() {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
		className: "dsh-ai-usage-refreshIcon",
		width: "13",
		height: "13",
		viewBox: "0 0 16 16",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.5",
		strokeLinecap: "round",
		strokeLinejoin: "round",
		"aria-hidden": "true",
		focusable: "false",
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M13.5 8a5.5 5.5 0 1 1-1.7-4" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M13.5 2.5V5H11" })]
	});
}
/**
* Render the AI usage dashboard.
* @param props - injected translator and Host connection.
* @returns page element.
*/
function UsagePage({ t, connection }) {
	const [filter, setFilter] = (0, react.useState)(createInitialFilterValue);
	const [drilldownReturn, setDrilldownReturn] = (0, react.useState)(null);
	const [metric, setMetric] = (0, react.useState)(() => loadUiPrefs().metric ?? "tokens");
	const [groupBy, setGroupBy] = (0, react.useState)(() => loadUiPrefs().groupBy ?? "none");
	const [feedback, setFeedback] = (0, react.useState)("idle");
	const [refreshing, setRefreshing] = (0, react.useState)(false);
	const [state, dispatch] = (0, react.useReducer)(usageQueryReducer, void 0, createUsageQueryState);
	const [brushSelection, setBrushSelection] = (0, react.useState)(null);
	const [brushResult, setBrushResult] = (0, react.useState)(null);
	const [reloadTick, setReloadTick] = (0, react.useState)(0);
	const [outerSnapshotTick, setOuterSnapshotTick] = (0, react.useState)(0);
	const [pricingRefreshTick, setPricingRefreshTick] = (0, react.useState)(0);
	const requestSeq = (0, react.useRef)(0);
	const brushRequestSeq = (0, react.useRef)(0);
	const brushSelectionRef = (0, react.useRef)(null);
	/** Inclusive bounds of the latest outer query; undefined for `all`. */
	const outerBoundsRef = (0, react.useRef)(void 0);
	const refreshInFlight = (0, react.useRef)(false);
	const tzOffsetMinutes = -(/* @__PURE__ */ new Date()).getTimezoneOffset();
	const temporaryZoom = drilldownReturn !== null;
	(0, react.useEffect)(() => {
		if (temporaryZoom) return;
		saveUiPrefs({
			preset: filter.range,
			granularity: filter.granularity
		});
	}, [
		filter.range,
		filter.granularity,
		temporaryZoom
	]);
	(0, react.useEffect)(() => {
		saveUiPrefs({ metric });
	}, [metric]);
	(0, react.useEffect)(() => {
		saveUiPrefs({ groupBy });
	}, [groupBy]);
	(0, react.useEffect)(() => {
		brushSelectionRef.current = brushSelection;
	}, [brushSelection]);
	(0, react.useEffect)(() => {
		if (customRangeProblem(filter) !== null) return;
		const params = buildUsageQueryParams(filter, Date.now(), tzOffsetMinutes);
		if (params === null) return;
		outerBoundsRef.current = typeof params.startMs === "number" && typeof params.endMs === "number" ? {
			startMs: params.startMs,
			endMs: params.endMs
		} : void 0;
		const seq = requestSeq.current + 1;
		requestSeq.current = seq;
		const key = usageQueryKey(filter, tzOffsetMinutes);
		const requestReloadTick = reloadTick;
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
			setOuterSnapshotTick(requestReloadTick);
			const current = brushSelectionRef.current;
			if (current !== null) {
				const aligned = realignBrushSelection(result.series, current, params.granularity ?? filter.granularity);
				if (aligned === null) {
					brushRequestSeq.current += 1;
					brushSelectionRef.current = null;
					setBrushSelection(null);
					setBrushResult(null);
				} else if (aligned.startIndex !== current.startIndex || aligned.endIndex !== current.endIndex || aligned.startMs !== current.startMs || aligned.endMs !== current.endMs) {
					brushSelectionRef.current = aligned;
					setBrushSelection(aligned);
					if (aligned.startMs !== current.startMs || aligned.endMs !== current.endMs) {
						brushRequestSeq.current += 1;
						setBrushResult(null);
					}
				}
			}
		}).catch((cause) => {
			if (controller.signal.aborted) return;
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
	const clearBrush = () => {
		brushRequestSeq.current += 1;
		brushSelectionRef.current = null;
		setBrushSelection(null);
		setBrushResult(null);
	};
	const startZoom = (label, patch) => {
		clearBrush();
		if (drilldownReturn === null) setDrilldownReturn({
			range: filter.range,
			granularity: filter.granularity,
			startDate: filter.startDate,
			endDate: filter.endDate,
			label
		});
		else setDrilldownReturn({
			...drilldownReturn,
			label
		});
		setFilter((current) => ({
			...current,
			...patch
		}));
	};
	const handleBrushChange = (selection) => {
		if (selection !== null && brushSelection !== null) {
			if (selection.startMs === brushSelection.startMs && selection.endMs === brushSelection.endMs) {
				if (selection.startIndex !== brushSelection.startIndex || selection.endIndex !== brushSelection.endIndex) {
					brushSelectionRef.current = selection;
					setBrushSelection(selection);
				}
				return;
			}
		}
		brushRequestSeq.current += 1;
		brushSelectionRef.current = selection;
		setBrushSelection(selection);
		setBrushResult(null);
	};
	const brushStartMs = brushSelection === null ? null : brushSelection.startMs;
	const brushEndMs = brushSelection === null ? null : brushSelection.endMs;
	(0, react.useEffect)(() => {
		if (brushSelection === null) return;
		const outerBounds = outerBoundsRef.current;
		const innerSelection = {
			startMs: outerBounds?.startMs !== void 0 ? Math.max(brushSelection.startMs, outerBounds.startMs) : brushSelection.startMs,
			endMs: outerBounds?.endMs !== void 0 ? Math.min(brushSelection.endMs, outerBounds.endMs) : brushSelection.endMs
		};
		const params = buildBrushQueryParams(filter, innerSelection, tzOffsetMinutes);
		const outerQueryKey = usageQueryKey(filter, tzOffsetMinutes);
		const requestReloadTick = reloadTick;
		const targetStartMs = brushSelection.startMs;
		const targetEndMs = brushSelection.endMs;
		const seq = brushRequestSeq.current + 1;
		brushRequestSeq.current = seq;
		const controller = new AbortController();
		queryUsage({ connection }, params, controller.signal).then((result) => {
			if (controller.signal.aborted || seq !== brushRequestSeq.current) return;
			setBrushResult({
				outerQueryKey,
				outerReloadTick: requestReloadTick,
				startMs: targetStartMs,
				endMs: targetEndMs,
				summary: result.summary,
				breakdown: result.breakdown
			});
		}).catch(() => {
			if (controller.signal.aborted || seq !== brushRequestSeq.current) return;
			clearBrush();
		});
		return () => {
			controller.abort();
		};
	}, [
		connection,
		filter,
		brushStartMs,
		brushEndMs,
		reloadTick,
		tzOffsetMinutes
	]);
	const handleRefresh = async () => {
		if (refreshInFlight.current) return;
		refreshInFlight.current = true;
		setRefreshing(true);
		setFeedback("idle");
		dispatch({ type: "pricing/start" });
		let pricingOk = false;
		try {
			const refreshed = await refreshPricing({ connection }, true);
			if (pricingRefreshSucceeded(refreshed)) {
				dispatch({
					type: "pricing/success",
					meta: {
						fetchedAt: refreshed.fetchedAt,
						modelCount: refreshed.modelCount
					}
				});
				pricingOk = true;
			} else dispatch({
				type: "pricing/failure",
				message: ""
			});
		} catch (cause) {
			dispatch({
				type: "pricing/failure",
				message: messageOf(cause)
			});
		}
		refreshInFlight.current = false;
		setRefreshing(false);
		setReloadTick((tick) => tick + 1);
		setPricingRefreshTick((tick) => tick + 1);
		if (pricingOk) setFeedback("refreshed");
	};
	const handleDayDoubleClick = (bucketStartMs) => {
		const dayStr = formatDateInput(new Date(bucketStartMs));
		startZoom(dayStr, {
			range: "custom",
			startDate: `${dayStr} 00:00`,
			endDate: `${dayStr} 23:00`,
			granularity: "hour",
			zoomBounds: null
		});
	};
	const handleBrushDoubleClick = (selection) => {
		if (filter.granularity === "day") {
			const startDate = formatDateInput(new Date(selection.startMs));
			const endDate = formatDateInput(new Date(selection.endMs));
			if (selection.startIndex === selection.endIndex) {
				startZoom(startDate, {
					range: "custom",
					startDate: `${startDate} 00:00`,
					endDate: `${startDate} 23:00`,
					granularity: "hour",
					zoomBounds: null
				});
				return;
			}
			startZoom(formatDayZoomLabel(startDate, endDate), {
				range: "custom",
				startDate,
				endDate,
				granularity: "day",
				zoomBounds: null
			});
			return;
		}
		startZoom(formatHourZoomLabel(selection), {
			startDate: formatDateTimeHourInput(new Date(selection.startMs)),
			endDate: formatDateTimeHourInput(new Date(selection.endMs)),
			granularity: "hour",
			zoomBounds: {
				startMs: selection.startMs,
				endMs: selection.endMs
			}
		});
	};
	const handleClearDrilldown = () => {
		if (drilldownReturn === null) return;
		clearBrush();
		const snapshot = drilldownReturn;
		setFilter((current) => ({
			...current,
			range: snapshot.range,
			granularity: snapshot.granularity,
			startDate: snapshot.startDate,
			endDate: snapshot.endDate,
			zoomBounds: null
		}));
		setDrilldownReturn(null);
	};
	const handleFilterChange = (next) => {
		if (next.range !== filter.range || next.granularity !== filter.granularity || next.startDate !== filter.startDate || next.endDate !== filter.endDate) {
			clearBrush();
			setDrilldownReturn(null);
			setFilter({
				...next,
				zoomBounds: null
			});
			return;
		}
		setFilter(next);
	};
	(0, react.useEffect)(() => {
		if (feedback !== "refreshed") return;
		const timer = setTimeout(() => {
			setFeedback("idle");
		}, REFRESH_FEEDBACK_MS);
		return () => {
			clearTimeout(timer);
		};
	}, [feedback]);
	const rangeProblem = customRangeProblem(filter);
	const currentKey = usageQueryKey(filter, tzOffsetMinutes);
	const displayed = rangeProblem === null ? selectVisibleSnapshot(state, currentKey) : null;
	const visible = displayed === null ? null : displayed.snapshot;
	const costCoverage = computeCostCoverage(visible === null ? [] : visible.result.breakdown);
	const brushMatchesVisible = brushSelection !== null && brushResult !== null && visible !== null && brushResult.outerQueryKey === visible.key && brushResult.outerReloadTick === outerSnapshotTick && brushResult.startMs === brushSelection.startMs && brushResult.endMs === brushSelection.endMs;
	const localSummary = brushMatchesVisible ? brushResult.summary : null;
	const localBreakdown = brushMatchesVisible ? brushResult.breakdown : null;
	const summaryCostCoverage = computeCostCoverage(localBreakdown ?? (visible === null ? [] : visible.result.breakdown));
	const filterOptions = selectFilterOptions(state);
	const pending = rangeProblem === null && selectPending(state, currentKey);
	const loadError = rangeProblem === null ? selectLoadError(state, currentKey) : null;
	const refreshingContent = visible !== null && (pending || refreshing || displayed?.stale === true);
	const pricingMeta = selectPricingMeta(state);
	const pricingTime = pricingMeta.fetchedAt === null ? null : formatShortDateTimeLocal(pricingMeta.fetchedAt);
	const pricingInfo = pricingTime === null ? t("summary.pricingNotFetched") : pricingMeta.modelCount > 0 ? `${t("summary.pricingUpdated", { time: pricingTime })}\n${t("summary.pricingModels", { count: formatCompactCount(pricingMeta.modelCount) })}` : t("summary.pricingUpdated", { time: pricingTime });
	const pricingError = state.pricingError;
	const refreshLabel = refreshing ? t("action.refreshing") : feedback === "refreshed" ? t("action.refreshed") : t("action.refresh");
	const refreshDisabled = refreshing || pending;
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
		className: "dsh-ai-usage-page",
		children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			className: "dsh-ai-usage-scroll",
			children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "dsh-ai-usage-content",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
						className: "dsh-ai-usage-heading",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "dsh-ai-usage-header",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h1", { children: t("page.title") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsh-ai-usage-headerRight",
								children: [visible === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SummaryPills, {
									summary: localSummary ?? visible.result.summary,
									costCoverage: summaryCostCoverage,
									t
								}), HintBubble({
									label: pricingInfo,
									placement: "bottom",
									id: REFRESH_HINT_ID,
									className: "dsh-ai-usage-refreshHint",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
										type: "button",
										className: "dsh-ai-usage-button dsh-ai-usage-refreshButton",
										onClick: () => {
											handleRefresh();
										},
										disabled: refreshDisabled,
										"aria-busy": refreshing || pending,
										"aria-describedby": REFRESH_HINT_ID,
										children: [RefreshIcon(), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: refreshLabel })]
									})
								})]
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(FilterBar, {
							value: filter,
							filters: filterOptions,
							onChange: handleFilterChange,
							metric,
							onMetricChange: setMetric,
							drilldownDate: drilldownReturn?.label ?? null,
							onClearDrilldown: handleClearDrilldown,
							brushActive: brushSelection !== null,
							onClearBrush: clearBrush,
							t
						})]
					}),
					loadError === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "dsh-ai-usage-error",
						role: "alert",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: "dsh-ai-usage-errorText",
							children: [t("page.loadError"), loadError === "" ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsh-ai-usage-errorDetail",
								children: ` ${loadError}`
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: "dsh-ai-usage-button",
							onClick: () => {
								setReloadTick((tick) => tick + 1);
							},
							children: t("action.retry")
						})]
					}),
					pricingError === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "dsh-ai-usage-error",
						role: "alert",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: "dsh-ai-usage-errorText",
							children: [t("page.pricingError"), pricingError === "" ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsh-ai-usage-errorDetail",
								children: ` ${pricingError}`
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: "dsh-ai-usage-button",
							onClick: () => {
								handleRefresh();
							},
							children: t("action.retry")
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "dsh-ai-usage-body",
						"aria-busy": pending || refreshing,
						children: visible === null ? pending ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "dsh-ai-usage-loading",
							role: "status",
							children: t("page.loading")
						}) : null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: `dsh-ai-usage-layout${refreshingContent ? " dsh-ai-usage-refreshing" : ""}`,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(UsageBarChart, {
									series: visible.result.series,
									breakdown: visible.result.breakdown,
									legendBreakdown: localBreakdown ?? void 0,
									granularity: visible.params.granularity ?? filter.granularity,
									metric,
									groupBy,
									costCoverage,
									onDayDoubleClick: handleDayDoubleClick,
									onDrilldownBack: drilldownReturn === null ? void 0 : handleClearDrilldown,
									brushSelection,
									onBrushChange: handleBrushChange,
									onBrushDoubleClick: handleBrushDoubleClick,
									t
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(BreakdownTable, {
									rows: localBreakdown ?? visible.result.breakdown,
									t,
									metric,
									groupBy,
									onGroupByChange: setGroupBy
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									style: { minWidth: 0 },
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PricingCatalogCard, {
										t,
										connection,
										refreshTick: pricingRefreshTick
									})
								})
							]
						})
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
		"description": "Tracks token usage and estimates API cost by provider and model, with trend charts, breakdown tables, and a pricing catalog.",
		"detail": "docs/detail.en.md"
	},
	nav: { "title": "Usage" },
	page: {
		"title": "AI Usage",
		"loading": "Loading usage data…",
		"loadError": "Could not load usage data.",
		"pricingError": "Could not refresh the pricing catalog."
	},
	action: {
		"refresh": "Refresh",
		"refreshing": "Refreshing…",
		"refreshed": "Refreshed",
		"retry": "Retry"
	},
	filter: {
		"rangeLabel": "Time range",
		"tempRange": "Temp range",
		"drilldownBack": "Back to previous view (Double-click chart)",
		"brushClear": "Clear brush selection",
		"range": {
			"24h": "24h",
			"7d": "7d",
			"30d": "30d",
			"all": "All",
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
		"workdirLabel": "Workdir",
		"workdirAll": "All Workdirs",
		"workdirUncategorized": "Uncategorized",
		"startDate": "Start date",
		"endDate": "End date",
		"startHour": "Start hour",
		"endHour": "End hour",
		"customRangeMissing": "Select both a start date and an end date.",
		"customRangeInvalid": "Select valid start and end dates.",
		"customRangeOrder": "The start date must not be after the end date."
	},
	summary: {
		"tokensTitle": "Token usage",
		"cost": "Cost",
		"requests": "Requests",
		"input": "Input",
		"output": "Output",
		"cacheRead": "Cache read",
		"cacheWrite": "Cache write",
		"cacheHit": "Cache hit",
		"uncachedInput": "Uncached input",
		"pricingUpdated": "Synced: {time}",
		"pricingNotFetched": "Pricing catalog not loaded",
		"pricingModels": "Models: {count}",
		"pill": {
			"tokens": "{tokens} tok · {rate}",
			"cost": "{cost} · {requests} req",
			"tokensAria": "Tokens {tokens}, cache hit rate {rate}",
			"costAria": "Cost {cost}, requests {requests}"
		}
	},
	chart: {
		"ariaLabel": "Usage bar chart",
		"slotAria": "Usage at {time}",
		"tokens": "Token",
		"cost": "Cost",
		"metricTokens": "Token",
		"metricCost": "Cost",
		"metricToggleAria": "Current metric: {metric}. Click to switch.",
		"empty": "No usage in this range.",
		"totalTokens": "Total tokens",
		"tooltipCost": "Cost",
		"noPricing": "No cost data in this range.",
		"other": "Other",
		"sources": "Sources",
		"sourceDetails": "Source details",
		"close": "Close",
		"legendItems": "{count} items",
		"moreSources": "Click to see all"
	},
	table: {
		"model": "Model",
		"requests": "Requests",
		"inputTokens": "Input tokens",
		"outputTokens": "Output tokens",
		"cacheReadTokens": "Cache read tokens",
		"cacheTokens": "Cache tokens (read / write)",
		"cacheHitRate": "Cache hit rate",
		"cost": "Cost",
		"total": "Total",
		"short": {
			"requests": "Requests",
			"input": "Input",
			"output": "Output",
			"cache": "Read / Write",
			"cacheRead": "Cache read",
			"cacheRate": "Cache rate",
			"cost": "Cost",
			"total": "Total"
		},
		"unitPricingAria": "Standard API price per 1M tokens: {prices}",
		"unitPricingLine": "{prices} /M",
		"empty": "No usage matches the current filters.",
		"filterPlaceholder": "Filter model or provider…",
		"clearFilter": "Clear filter",
		"noMatch": "No models or providers match this filter.",
		"groupByLabel": "Group rows",
		"groupBy": {
			"none": "Details (no grouping)",
			"model": "Group by model",
			"provider": "Group by provider"
		},
		"group": {
			"providerHeader": "Provider",
			"providerCount": "{count} providers",
			"modelCount": "{count} models",
			"providers": "Providers: {list}",
			"models": "Models: {list}"
		},
		"statusValue": {
			"matched": "Matched",
			"reference": "Reference price",
			"free": "Free",
			"noPrice": "No price",
			"unmatched": "Unmatched"
		}
	},
	pricing: {
		"title": "Pricing catalog",
		"model": "Model",
		"input": "Input",
		"output": "Output",
		"cacheRead": "Cache Read",
		"cacheWrite": "Cache Write",
		"count": "models.dev · {shown} / {total}",
		"filterPlaceholder": "Search model or provider…",
		"clearFilter": "Clear search",
		"empty": "No prices for models used so far.",
		"noMatch": "No models or providers match this search.",
		"loading": "Loading pricing catalog…"
	}
};

// locale/zh.json
var zh_default = {
	meta: {
		"title": "AI 用量",
		"description": "按 Provider 与模型统计 Token 消耗量并估算 API 费用，提供趋势图表、用量明细与价格目录。",
		"detail": "docs/detail.zh.md"
	},
	nav: { "title": "用量" },
	page: {
		"title": "AI 用量",
		"loading": "正在加载用量数据…",
		"loadError": "无法加载用量数据。",
		"pricingError": "无法刷新价格表。"
	},
	action: {
		"refresh": "刷新",
		"refreshing": "刷新中…",
		"refreshed": "已刷新",
		"retry": "重试"
	},
	filter: {
		"rangeLabel": "时间范围",
		"tempRange": "临时区间",
		"drilldownBack": "返回上一次视图 (双击图表)",
		"brushClear": "清除局部选中",
		"range": {
			"24h": "24h",
			"7d": "7d",
			"30d": "30d",
			"all": "全部",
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
		"workdirLabel": "工作目录",
		"workdirAll": "全部目录",
		"workdirUncategorized": "未分类",
		"startDate": "开始日期",
		"endDate": "结束日期",
		"startHour": "开始小时",
		"endHour": "结束小时",
		"customRangeMissing": "请选择开始日期和结束日期。",
		"customRangeInvalid": "请选择有效的开始日期和结束日期。",
		"customRangeOrder": "开始日期不能晚于结束日期。"
	},
	summary: {
		"tokensTitle": "Token 用量",
		"cost": "金额",
		"requests": "请求次数",
		"input": "输入",
		"output": "输出",
		"cacheRead": "缓存读取",
		"cacheWrite": "缓存写入",
		"cacheHit": "缓存命中",
		"uncachedInput": "未缓存输入",
		"pricingUpdated": "同步: {time}",
		"pricingNotFetched": "价格表尚未加载",
		"pricingModels": "模型数量: {count}",
		"pill": {
			"tokens": "{tokens} tok · {rate}",
			"cost": "{cost} · {requests} 次",
			"tokensAria": "Token {tokens}，缓存命中率 {rate}",
			"costAria": "金额 {cost}，请求 {requests} 次"
		}
	},
	chart: {
		"ariaLabel": "用量柱状图",
		"slotAria": "{time} 用量",
		"tokens": "Token",
		"cost": "金额",
		"metricTokens": "Token",
		"metricCost": "金额",
		"metricToggleAria": "当前指标：{metric}，点击切换",
		"empty": "该时间范围内暂无用量。",
		"totalTokens": "总 Token",
		"tooltipCost": "金额",
		"noPricing": "该时间范围内暂无金额数据。",
		"other": "其他",
		"sources": "来源",
		"sourceDetails": "来源明细",
		"close": "关闭",
		"legendItems": "{count} 项",
		"moreSources": "点击查看全部"
	},
	table: {
		"model": "模型",
		"requests": "请求数",
		"inputTokens": "输入 Token",
		"outputTokens": "输出 Token",
		"cacheReadTokens": "缓存读取 Token",
		"cacheTokens": "缓存 Token（读 / 写）",
		"cacheHitRate": "缓存命中率",
		"cost": "金额",
		"total": "总计",
		"short": {
			"requests": "请求",
			"input": "输入",
			"output": "输出",
			"cache": "读 / 写",
			"cacheRead": "缓存读",
			"cacheRate": "缓存率",
			"cost": "金额",
			"total": "总计"
		},
		"unitPricingAria": "标准 API 单价（$/1M）：{prices}",
		"unitPricingLine": "{prices} /M",
		"empty": "当前筛选条件下暂无用量数据。",
		"filterPlaceholder": "筛选模型 / Provider…",
		"clearFilter": "清空筛选",
		"noMatch": "没有匹配的模型或 Provider。",
		"groupByLabel": "分组方式",
		"groupBy": {
			"none": "明细（不合并）",
			"model": "按模型合并",
			"provider": "按 Provider 合并"
		},
		"group": {
			"providerHeader": "Provider",
			"providerCount": "{count} 个 Provider",
			"modelCount": "{count} 个模型",
			"providers": "Provider: {list}",
			"models": "模型: {list}"
		},
		"statusValue": {
			"matched": "已匹配",
			"reference": "参考官方价",
			"free": "免费",
			"noPrice": "无价格",
			"unmatched": "未匹配"
		}
	},
	pricing: {
		"title": "价格目录",
		"model": "模型",
		"input": "输入",
		"output": "输出",
		"cacheRead": "缓存读",
		"cacheWrite": "缓存写",
		"count": "models.dev · {shown} / {total}",
		"filterPlaceholder": "检索模型 / Provider…",
		"clearFilter": "清空检索",
		"empty": "暂无已使用模型的价格。",
		"noMatch": "没有匹配的模型或 Provider。",
		"loading": "正在加载价格目录…"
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

// src/client/chart-styles.ts
/**
* Scoped chart additions for source stacking, the compact legend, and the
* hover/focus tooltip. `styles.ts` concatenates `CHART_CSS` into
* `USAGE_PAGE_CSS`; every rule keeps the `.dsh-ai-usage-*` prefix and uses a
* restrained low-saturation palette so stacked sources stay distinguishable
* without being glaring in either light or dark themes.
*/
const MONO_FONT$1 = "var(--dsw-font-mono, var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace))";
const TOOLTIP_MAX_HEIGHT$1 = `calc(100% - ${8 + 36}px)`;
const CHART_CSS = `
/*
 * The legend now owns the whole chart header. Reserve a fixed 14px buffer
 * below the wrapped legend (including provider subtitles) before the SVG top:
 * with the SVG's 16px top inset, the top gridline and the brush date labels
 * that hang above it stay clear of the legend.
 */
.dsh-ai-usage-barChartHead {
  flex: none;
  padding-bottom: 14px;
}

.dsh-ai-usage-chartLegend {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 4px 10px;
  min-width: 0;
  margin: 0;
  padding: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
}

.dsh-ai-usage-chartLegendItem {
  display: inline-flex;
  align-items: flex-start;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
}

.dsh-ai-usage-chartLegendHint {
  position: relative;
  min-width: 0;
  max-width: 100%;
}

.dsh-ai-usage-chartLegendTrigger {
  display: inline-flex;
  align-items: flex-start;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
  border-radius: 4px;
  outline: none;
}

.dsh-ai-usage-chartLegendTrigger:focus-visible {
  outline: 2px solid var(--dsw-alias-label-secondary);
  outline-offset: 2px;
}

.dsh-ai-usage-chartLegendHint > .dsh-ai-usage-hintBubble {
  z-index: 70;
  width: max-content;
  max-width: min(240px, calc(100vw - 24px));
  padding: 3px 8px;
  font-size: 11px;
  line-height: 1.35;
  white-space: normal;
  overflow-wrap: normal;
}

.dsh-ai-usage-chartLegendHintEnd > .dsh-ai-usage-hintBubble {
  right: 0;
  left: auto;
  transform: none;
}

.dsh-ai-usage-chartLegendBubblePrimary {
  color: var(--dsw-alias-tooltip-label, #ffffff);
  font-weight: 500;
  white-space: nowrap;
}

.dsh-ai-usage-chartLegendBubbleSecondary {
  opacity: 0.72;
  white-space: nowrap;
}

.dsh-ai-usage-chartLegendSwatch {
  flex: none;
  width: 7px;
  height: 7px;
  margin-top: 3px;
  border-radius: 2px;
  background-color: var(--dsh-ai-usage-source-color);
}

.dsh-ai-usage-chartLegendLabel {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  min-width: 0;
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-chartLegendModel {
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}

.dsh-ai-usage-chartLegendProvider {
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  line-height: 1.2;
  white-space: nowrap;
}

.dsh-ai-usage-source0 {
  --dsh-ai-usage-source-color: #60a5fa;
}

.dsh-ai-usage-source1 {
  --dsh-ai-usage-source-color: #34d399;
}

.dsh-ai-usage-source2 {
  --dsh-ai-usage-source-color: #fbbf24;
}

.dsh-ai-usage-source3 {
  --dsh-ai-usage-source-color: #f87171;
}

.dsh-ai-usage-sourceOther {
  --dsh-ai-usage-source-color: #94a3b8;
}

.dsh-ai-usage-bar.dsh-ai-usage-source0,
.dsh-ai-usage-bar.dsh-ai-usage-source1,
.dsh-ai-usage-bar.dsh-ai-usage-source2,
.dsh-ai-usage-bar.dsh-ai-usage-source3,
.dsh-ai-usage-bar.dsh-ai-usage-sourceOther {
  fill: var(--dsh-ai-usage-source-color);
}

.dsh-ai-usage-bar.dsh-ai-usage-barSegment {
  stroke: none;
}

.dsh-ai-usage-bar.dsh-ai-usage-barSegment.dsh-ai-usage-barActive {
  fill: var(--dsh-ai-usage-source-color);
  filter: brightness(1.08);
}

.dsh-ai-usage-bar.dsh-ai-usage-barSegment {
  transition: opacity 0.12s ease;
}

.dsh-ai-usage-bar.dsh-ai-usage-barSegment.dsh-ai-usage-barSegmentHighlight {
  filter: brightness(1.08);
}

.dsh-ai-usage-bar.dsh-ai-usage-barSegment.dsh-ai-usage-barSegmentDim {
  opacity: 0.25;
}

.dsh-ai-usage-brushOverlay {
  fill: var(--dsw-alias-state-business-primary, #60a5fa);
  opacity: 0.08;
  pointer-events: none;
}

.dsh-ai-usage-brushLine {
  stroke: var(--dsw-alias-state-business-primary, #60a5fa);
  stroke-width: 1.5;
  pointer-events: none;
  transition: stroke-width 0.12s ease, filter 0.12s ease;
}

.dsh-ai-usage-brushLine.dsh-ai-usage-brushLineActive {
  stroke-width: 2.5;
  filter: brightness(1.15);
}

.dsh-ai-usage-brushHandle {
  fill: transparent;
  stroke: none;
  cursor: ew-resize;
}

.dsh-ai-usage-brushLabels {
  position: absolute;
  overflow: visible;
  pointer-events: none;
  user-select: none;
}

.dsh-ai-usage-brushLabel {
  position: absolute;
  bottom: calc(100% + 2px);
  font-size: 10px;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: var(--dsw-alias-state-business-primary, #60a5fa);
  pointer-events: none;
  user-select: none;
}

.dsh-ai-usage-brushLabelInside {
  top: 2px;
  bottom: auto;
}

.dsh-ai-usage-brushLabelStart {
  left: 2px;
}

.dsh-ai-usage-brushLabelEnd {
  right: 2px;
}

.dsh-ai-usage-brushLabelSingle {
  transform: translateX(-50%);
}

.dsh-ai-usage-bar.dsh-ai-usage-barSlotDimmed {
  opacity: 0.3;
}

.dsh-ai-usage-sourceList {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceList {
  margin-top: 4px;
  padding-top: 4px;
  border-top: 0.5px solid var(--dsw-alias-border-l4);
}

.dsh-ai-usage-tooltip {
  box-sizing: border-box;
  min-width: 0;
  max-height: ${TOOLTIP_MAX_HEIGHT$1};
  overflow: hidden;
}

.dsh-ai-usage-sourceRow {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto;
  column-gap: 6px;
  row-gap: 0;
  align-items: start;
  min-width: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 15px;
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceRow {
  font-size: 11px;
  line-height: 14px;
}

.dsh-ai-usage-sourceSwatch {
  grid-column: 1;
  grid-row: 1 / span 2;
  width: 8px;
  height: 8px;
  margin-top: 3px;
  border-radius: 2px;
  background-color: var(--dsh-ai-usage-source-color);
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceSwatch {
  margin-top: 3px;
}

.dsh-ai-usage-sourceModel {
  grid-column: 2;
  grid-row: 1;
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}

.dsh-ai-usage-sourceProvider {
  grid-column: 2;
  grid-row: 2;
  min-width: 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  line-height: 13px;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceProvider {
  line-height: 13px;
}

.dsh-ai-usage-sourceValues {
  grid-column: 3;
  grid-row: 1 / span 2;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: flex-start;
  min-width: 0;
}

.dsh-ai-usage-sourceTokens,
.dsh-ai-usage-sourceCost {
  min-width: 0;
  font-family: ${MONO_FONT$1};
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.dsh-ai-usage-sourceValueMain {
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT$1};
  font-size: 11px;
  line-height: 15px;
  font-variant-numeric: tabular-nums;
  font-weight: 500;
  text-align: right;
  white-space: nowrap;
}

.dsh-ai-usage-sourceValueSub {
  color: var(--dsw-alias-label-tertiary);
  font-family: ${MONO_FONT$1};
  font-size: 10px;
  line-height: 13px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceValueMain {
  line-height: 14px;
}

`;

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
const TOOLTIP_MAX_HEIGHT = `calc(100% - ${8 + 36}px)`;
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
  max-width: calc(1440px + 2 * clamp(24px, 4vw, 48px));
  min-height: 100%;
  margin: 0 auto;
  padding: 0 clamp(24px, 4vw, 48px) 32px;
}

.dsh-ai-usage-heading {
  position: relative;
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 28px;
  margin-bottom: 12px;
  overflow: visible;
}

.dsh-ai-usage-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  min-width: 0;
}

.dsh-ai-usage-headerRight {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.dsh-ai-usage-heading h1 {
  flex: none;
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 20px;
  font-weight: 500;
  line-height: 28px;
  white-space: nowrap;
}

.dsh-ai-usage-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.dsh-ai-usage-customRangeRow {
  display: flex;
  flex: 0 1 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  min-width: 0;
}

.dsh-ai-usage-customRange {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.dsh-ai-usage-rangeDash {
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-dateInputGroup {
  display: inline-flex;
  flex: none;
  align-items: center;
  box-sizing: border-box;
  height: 34px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background-color: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

@media (hover: hover) {
  .dsh-ai-usage-dateInputGroup:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsh-ai-usage-dateInputGroup:focus-within {
  border-color: var(--dsw-alias-state-business-primary);
}

.dsh-ai-usage-dateInputGroup[data-invalid='true'] {
  border-color: var(--dsw-alias-state-error-primary);
}

.dsh-ai-usage-dateSeg {
  box-sizing: border-box;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.dsh-ai-usage-dateSegYear {
  width: 36px;
}

.dsh-ai-usage-dateSegShort {
  width: 19px;
}

.dsh-ai-usage-dateSegHour {
  margin-left: 6px;
  text-align: right;
}

.dsh-ai-usage-dateSeg::placeholder {
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-dateSeg::selection {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 28%, transparent);
  color: var(--dsw-alias-label-primary);
}

.dsh-ai-usage-dateSeg:focus,
.dsh-ai-usage-dateSeg:focus-visible {
  outline: none;
}

.dsh-ai-usage-dateSep {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
  user-select: none;
}

.dsh-ai-usage-dateMinuteSuffix {
  flex: none;
  color: var(--dsw-text-muted, var(--dsw-alias-label-tertiary));
  font: inherit;
  font-variant-numeric: tabular-nums;
  cursor: text;
  user-select: none;
}

.dsh-ai-usage-selectWrap {
  position: relative;
  display: inline-flex;
  flex: none;
  min-width: 0;
  max-width: 180px;
}

.dsh-ai-usage-selectTrigger {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  max-width: 100%;
  height: 34px;
  padding: 0 12px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background-color: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  white-space: nowrap;
  cursor: pointer;
}

.dsh-ai-usage-selectTrigger:disabled {
  color: var(--dsw-alias-label-tertiary);
  cursor: default;
}

@media (hover: hover) {
  .dsh-ai-usage-selectTrigger:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsh-ai-usage-selectTrigger:focus-visible {
  outline: none;
  border-color: var(--dsw-alias-state-business-primary);
}

.dsh-ai-usage-selectValue {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dsh-ai-usage-selectCaret {
  flex: none;
  color: var(--dsw-alias-label-primary);
}

.dsh-ai-usage-metricToggle {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  height: 34px;
  padding: 0 12px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background-color: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  white-space: nowrap;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-metricToggle:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsh-ai-usage-metricToggle:focus-visible {
  outline: none;
  border-color: var(--dsw-alias-state-business-primary);
}

.dsh-ai-usage-metricToggleIcon {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-drilldownRange {
  position: relative;
  display: inline-flex;
  flex: none;
  align-items: center;
  min-width: 0;
  height: 34px;
  box-sizing: border-box;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background-color: var(--dsw-alias-bg-layer-3);
}

@media (hover: hover) {
  .dsh-ai-usage-drilldownRange:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsh-ai-usage-drilldownRange:focus-within {
  border-color: var(--dsw-alias-state-business-primary);
}

.dsh-ai-usage-drilldownRange .dsh-ai-usage-selectWrap {
  flex: 0 1 auto;
  min-width: 0;
  height: 100%;
  max-width: none;
}

.dsh-ai-usage-drilldownRange .dsh-ai-usage-selectTrigger {
  height: 100%;
  max-width: 100%;
  gap: 0;
  padding: 0 2px 0 12px;
  border: 0;
  border-radius: var(--dsw-radius-md) 0 0 var(--dsw-radius-md);
  background: transparent;
  font-variant-numeric: tabular-nums;
}

@media (hover: hover) {
  .dsh-ai-usage-drilldownRange .dsh-ai-usage-selectTrigger:hover:not(:disabled) {
    background: transparent;
  }
}

.dsh-ai-usage-drilldownRange .dsh-ai-usage-selectTrigger:focus-visible {
  border-color: transparent;
}

.dsh-ai-usage-drilldownClear {
  display: inline-flex;
  flex: none;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 100%;
  padding: 0;
  border: 0;
  border-radius: 0 var(--dsw-radius-md) var(--dsw-radius-md) 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-drilldownClear:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-drilldownClear:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.dsh-ai-usage-capsuleClearHint {
  flex-shrink: 0;
  align-self: stretch;
  height: 100%;
}

.dsh-ai-usage-capsuleClearHint > .dsh-ai-usage-hintBubble {
  z-index: 70;
  left: 0;
  right: auto;
  width: max-content;
  max-width: min(320px, calc(100vw - 24px));
  padding: 3px 8px;
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
  transform: none;
}

.dsh-ai-usage-selectMenu {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 60;
  box-sizing: border-box;
  min-width: 140px;
  max-width: min(260px, calc(100vw - 32px));
  overflow: hidden;
  border: 0;
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-menu-surface-fill, var(--dsw-alias-bg-layer-2, #2b2d31));
  color: var(--dsw-alias-label-primary);
  backdrop-filter: var(--dsw-menu-backdrop-filter);
  box-shadow: var(--dsw-elevation-prominent, 0 8px 24px rgba(0, 0, 0, 0.18), 0 1px 2px rgba(0, 0, 0, 0.08));
}

.dsh-ai-usage-selectMenu[hidden] {
  display: none;
}

.dsh-ai-usage-selectMenu[data-placement='up'] {
  top: auto;
  bottom: calc(100% + 4px);
}

.dsh-ai-usage-selectMenu[data-align='right'] {
  left: auto;
  right: 0;
}

.dsh-ai-usage-selectMenuList {
  box-sizing: border-box;
  max-height: 320px;
  padding: 4px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--dsw-alias-label-tertiary) 55%, transparent) transparent;
}

.dsh-ai-usage-selectMenuList::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

.dsh-ai-usage-selectMenuList::-webkit-scrollbar-track {
  margin: 8px 0;
  background: transparent;
}

.dsh-ai-usage-selectMenuList::-webkit-scrollbar-thumb {
  border: 2px solid transparent;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-tertiary) 50%, transparent) padding-box;
}

.dsh-ai-usage-selectMenuList::-webkit-scrollbar-thumb:hover {
  background: color-mix(in srgb, var(--dsw-alias-label-tertiary) 72%, transparent) padding-box;
}

.dsh-ai-usage-selectOption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  box-sizing: border-box;
  width: 100%;
  min-height: 34px;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
}

.dsh-ai-usage-selectOptionLabel {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

@media (hover: hover) {
  .dsh-ai-usage-selectOption:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-selectOptionActive,
.dsh-ai-usage-selectOption[aria-selected='true'] {
  color: var(--dsw-alias-label-primary);
}

.dsh-ai-usage-selectOptionActive {
  background: var(--dsw-alias-interactive-bg-hover);
}

.dsh-ai-usage-selectCheck {
  flex: none;
  color: var(--dsw-alias-label-primary);
  font-size: 11px;
  line-height: 1;
}

.dsh-ai-usage-filterHint {
  flex-basis: 100%;
  margin: 0;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 18px;
}

.dsh-ai-usage-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  height: 28px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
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
.dsh-ai-usage-pill:focus-visible,
.dsh-ai-usage-statusDot:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.dsh-ai-usage-refreshHint {
  flex: none;
}

.dsh-ai-usage-refreshButton {
  gap: 4px;
  height: 32px;
  padding: 0 12px;
  border: 0.5px solid transparent;
  border-radius: var(--dsw-radius-md);
  box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsh-button-outline-color, var(--dsw-alias-border-l3));
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
}

.dsh-ai-usage-refreshIcon {
  flex: none;
}

.dsh-ai-usage-refreshButton[aria-busy='true'] .dsh-ai-usage-refreshIcon {
  animation: dsh-ai-usage-spin 1s linear infinite;
}

@keyframes dsh-ai-usage-spin {
  to { transform: rotate(360deg); }
}

.dsh-ai-usage-pills {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  min-height: 34px;
  gap: 6px;
  min-width: 0;
}

.dsh-ai-usage-pillWrap {
  position: relative;
  display: inline-flex;
  flex: none;
}

.dsh-ai-usage-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  box-sizing: border-box;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-pill:hover {
    background: color-mix(in srgb, var(--dsw-alias-label-primary) 11%, transparent);
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-pill:active {
  background: var(--dsw-alias-interactive-bg-active);
}

.dsh-ai-usage-pill.dsh-ai-usage-pillOpen {
  background: var(--dsw-alias-interactive-bg-active);
  color: var(--dsw-alias-label-primary);
}

.dsh-ai-usage-pillIcon {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-pillText {
  font-family: ${MONO_FONT};
  font-variant-numeric: tabular-nums;
}

.dsh-ai-usage-popover {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 30;
  box-sizing: border-box;
  min-width: 190px;
  max-width: min(260px, calc(100vw - 32px));
  padding: 10px 12px;
  border: 0;
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-menu-surface-fill, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-primary);
  backdrop-filter: var(--dsw-menu-backdrop-filter);
  box-shadow: var(--dsw-elevation-prominent, 0 8px 24px rgba(0, 0, 0, 0.16), 0 1px 2px rgba(0, 0, 0, 0.08));
  font-size: 12px;
  line-height: 18px;
}

.dsh-ai-usage-popover[hidden] {
  display: none;
}

.dsh-ai-usage-popoverTokens {
  min-width: 210px;
}

.dsh-ai-usage-popoverHead {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.dsh-ai-usage-popoverTitle {
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
}

.dsh-ai-usage-popoverTotal {
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.dsh-ai-usage-popoverDivider {
  height: 0.5px;
  margin: 8px 0;
  background: var(--dsw-alias-border-l4);
}

.dsh-ai-usage-popoverRow {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  min-width: 0;
  line-height: 20px;
}

.dsh-ai-usage-popoverLabel {
  flex: none;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  white-space: nowrap;
}

.dsh-ai-usage-popoverValue {
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.dsh-ai-usage-hint {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.dsh-ai-usage-hintBubble {
  position: absolute;
  left: 50%;
  z-index: 60;
  box-sizing: border-box;
  width: max-content;
  max-width: 240px;
  padding: 3px 7px;
  border: none;
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-tooltip-bg, var(--dsh-tooltip-bg, #3f4248));
  color: var(--dsw-alias-tooltip-label, #ffffff);
  box-shadow: none;
  font-size: 13px;
  font-weight: 400;
  line-height: 20px;
  text-align: left;
  white-space: pre-line;
  overflow-wrap: anywhere;
  pointer-events: none;
  transform: translateX(-50%);
  opacity: 0;
  visibility: hidden;
  transition: opacity 0.12s ease, visibility 0.12s ease;
}

.dsh-ai-usage-hintBubbleTop {
  bottom: calc(100% + 6px);
}

.dsh-ai-usage-hintBubbleBottom {
  top: calc(100% + 6px);
}

.dsh-ai-usage-hint:hover > .dsh-ai-usage-hintBubble,
.dsh-ai-usage-hint:focus-within > .dsh-ai-usage-hintBubble,
.dsh-ai-usage-hint:has(> :focus-visible) > .dsh-ai-usage-hintBubble {
  opacity: 1;
  visibility: visible;
}

.dsh-ai-usage-refreshHint > .dsh-ai-usage-hintBubble {
  top: calc(100% + 6px);
  right: 0;
  left: auto;
  transform: none;
}

.dsh-ai-usage-statusHint {
  flex: none;
}

.dsh-ai-usage-statusHint > .dsh-ai-usage-hintBubble {
  top: 50%;
  bottom: auto;
  left: calc(100% + 8px);
  transform: translateY(-50%);
}

.dsh-ai-usage-statusDot {
  display: inline-block;
  flex: none;
  width: 8px;
  height: 8px;
  margin-top: 5px;
  border-radius: 50%;
  background: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-statusDot[data-tone='success'] {
  background: var(--dsw-alias-state-success-primary, #34d399);
}

.dsh-ai-usage-statusDot[data-tone='warn'] {
  background: var(--dsw-alias-state-warn-primary, #fbbf24);
}

.dsh-ai-usage-statusDot[data-tone='error'] {
  background: var(--dsw-alias-state-error-primary, #f87171);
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
  height: 26px;
  padding: 0 10px;
}

.dsh-ai-usage-body {
  container-type: inline-size;
}

.dsh-ai-usage-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  align-items: stretch;
  transition: opacity 150ms ease;
}

.dsh-ai-usage-layout.dsh-ai-usage-refreshing {
  opacity: 0.72;
}

@container (min-width: 1080px) {
  .dsh-ai-usage-layout {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: stretch;
  }
}

.dsh-ai-usage-loading {
  padding: 36px 20px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 14px;
  text-align: center;
}

.dsh-ai-usage-panel {
  min-width: 0;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-xl, 20px);
  background: var(--dsw-alias-settings-card-fill);
  transition: opacity 150ms ease;
}

.dsh-ai-usage-panel.dsh-ai-usage-refreshing {
  opacity: 0.72;
}

.dsh-ai-usage-tablePanel {
  display: flex;
  flex-direction: column;
  height: auto;
  max-height: 360px;
  min-height: 0;
  /* Strictly clip the table scrollbars and sticky header inside the rounded card. */
  overflow: hidden;
}

.dsh-ai-usage-panelHead {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  box-sizing: border-box;
  min-height: 34px;
  padding: 8px 12px;
}

.dsh-ai-usage-barChartHead {
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  min-height: 34px;
  padding: 8px 12px 0;
}

.dsh-ai-usage-barChartPanel {
  display: flex;
  flex-direction: column;
  height: 330px;
  min-height: 0;
}

@container (min-width: 1080px) {
  .dsh-ai-usage-tablePanel:not(.dsh-ai-usage-pricingPanel) {
    height: 330px;
  }
}

.dsh-ai-usage-barChartContainer {
  padding: 0 10px 10px;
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
  fill: #60a5fa;
}

.dsh-ai-usage-bar.dsh-ai-usage-barActive {
  fill: #60a5fa;
  filter: brightness(1.08);
}

.dsh-ai-usage-barSlot {
  fill: transparent;
  pointer-events: all;
  cursor: default;
  outline: none;
}

.dsh-ai-usage-barSlot:focus-visible .dsh-ai-usage-barSlotArea {
  stroke: #60a5fa;
  stroke-width: 1;
}

.dsh-ai-usage-barHoverHit {
  fill: transparent;
  pointer-events: all;
}

.dsh-ai-usage-tooltip {
  position: absolute;
  z-index: 2;
  box-sizing: border-box;
  min-width: 0;
  max-height: ${TOOLTIP_MAX_HEIGHT};
  padding: 6px 8px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.14);
  font-size: 11px;
  line-height: 15px;
  overflow: hidden;
  pointer-events: none;
}

.dsh-ai-usage-tooltipHeader {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  column-gap: 8px;
  align-items: start;
  min-width: 0;
}

.dsh-ai-usage-tooltipHeaderMeta,
.dsh-ai-usage-tooltipHeaderValues {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.dsh-ai-usage-tooltipHeaderMeta {
  align-items: flex-start;
}

.dsh-ai-usage-tooltipHeaderValues {
  align-items: flex-end;
  text-align: right;
}

.dsh-ai-usage-tooltipHeaderMain {
  color: var(--dsw-alias-label-primary);
  font-size: 11px;
  line-height: 14px;
  white-space: nowrap;
}

.dsh-ai-usage-tooltipHeaderValues .dsh-ai-usage-tooltipHeaderMain,
.dsh-ai-usage-tooltipHeaderValues .dsh-ai-usage-tooltipHeaderSub {
  font-family: ${MONO_FONT};
  font-variant-numeric: tabular-nums;
}

.dsh-ai-usage-tooltipHeaderSub {
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  line-height: 13px;
  white-space: nowrap;
}

.dsh-ai-usage-tooltipRow {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  line-height: 14px;
  white-space: nowrap;
}

.dsh-ai-usage-tooltipValue {
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-size: 11px;
  line-height: 14px;
  font-variant-numeric: tabular-nums;
}

.dsh-ai-usage-tableSearch {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  box-sizing: border-box;
  padding: 8px 10px;
  border-top: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l3));
  border-bottom: none;
  border-bottom-left-radius: calc(var(--dsw-radius-xl, 20px) - 1px);
  border-bottom-right-radius: calc(var(--dsw-radius-xl, 20px) - 1px);
  background: transparent;
}

.dsh-ai-usage-tableSearchField {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-tableSearchField:focus-within {
  border-color: var(--dsw-alias-state-business-primary);
}

.dsh-ai-usage-tableSearchIcon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-tableSearchInput {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  outline: none;
}

.dsh-ai-usage-tableSearchInput::placeholder {
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-tableSearchClear {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-tableSearchClear:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-tableSearchClear:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.dsh-ai-usage-tableGroupMenu {
  flex: none;
  max-width: min(180px, 55%);
}

.dsh-ai-usage-tableGroupMenu .dsh-ai-usage-selectTrigger {
  gap: 6px;
  height: 28px;
  padding: 0 8px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background-color: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
}

.dsh-ai-usage-tableEmpty {
  flex: 1;
  min-height: 0;
  padding: 28px 20px;
  border-top-left-radius: calc(var(--dsw-radius-xl, 20px) - 1px);
  border-top-right-radius: calc(var(--dsw-radius-xl, 20px) - 1px);
}

.dsh-ai-usage-tableWrap {
  flex: 1;
  min-height: 0;
  overflow-x: auto;
  overflow-y: auto;
  border-top-left-radius: calc(var(--dsw-radius-xl, 20px) - 1px);
  border-top-right-radius: calc(var(--dsw-radius-xl, 20px) - 1px);
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--dsw-alias-label-tertiary) 55%, transparent) transparent;
}

.dsh-ai-usage-tableWrap::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

.dsh-ai-usage-tableWrap::-webkit-scrollbar-track {
  background: transparent;
  margin: 8px 0;
}

.dsh-ai-usage-tableWrap::-webkit-scrollbar-thumb {
  border: 2px solid transparent;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-tertiary) 50%, transparent) padding-box;
}

.dsh-ai-usage-tableWrap::-webkit-scrollbar-thumb:hover {
  background: color-mix(in srgb, var(--dsw-alias-label-tertiary) 72%, transparent) padding-box;
}

.dsh-ai-usage-table {
  width: 100%;
  min-width: 430px;
  border-collapse: collapse;
  font-size: 12px;
  line-height: 18px;
}

.dsh-ai-usage-table th {
  padding: 7px 6px;
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-module-platform));
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  font-weight: 500;
  text-align: left;
  white-space: nowrap;
}

.dsh-ai-usage-table thead th {
  position: sticky;
  top: 0;
  z-index: 2;
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-module-platform));
  border-bottom: none;
  box-shadow: inset 0 -1px 0 var(--dsw-alias-border-l2, var(--dsw-alias-border-l3));
}

.dsh-ai-usage-table th:first-child,
.dsh-ai-usage-table td:first-child {
  padding-left: 10px;
}

.dsh-ai-usage-table th:last-child,
.dsh-ai-usage-table td:last-child {
  padding-right: 10px;
}

.dsh-ai-usage-table th.dsh-ai-usage-num {
  text-align: right;
}

.dsh-ai-usage-pricingModelHeader {
  white-space: nowrap;
}

.dsh-ai-usage-pricingSourceLink {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: var(--dsw-alias-label-tertiary);
  font-weight: 400;
  text-decoration: underline;
  text-decoration-style: dashed;
  text-decoration-color: color-mix(in srgb, currentColor 45%, transparent);
  text-underline-offset: 2px;
  cursor: pointer;
  transition: color 120ms ease, text-decoration-color 120ms ease;
}

.dsh-ai-usage-pricingSourceIcon {
  flex: none;
  width: 11px;
  height: 11px;
}

@media (hover: hover) {
  .dsh-ai-usage-pricingSourceLink:hover {
    color: var(--dsw-alias-label-primary);
    text-decoration-style: solid;
    text-decoration-color: currentColor;
  }
}

.dsh-ai-usage-pricingSourceLink:focus-visible {
  color: var(--dsw-alias-label-primary);
  text-decoration-style: solid;
  text-decoration-color: currentColor;
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
  border-radius: var(--dsw-radius-sm);
}

.dsh-ai-usage-sortButton {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.dsh-ai-usage-sortLabel {
  padding-bottom: 1px;
  border-bottom: 1px dashed color-mix(in srgb, var(--dsw-text-muted, var(--dsw-alias-label-tertiary)) 42%, transparent);
  transition: color 120ms ease, border-color 120ms ease;
}

@media (hover: hover) {
  .dsh-ai-usage-sortButton:hover .dsh-ai-usage-sortLabel,
  .dsh-ai-usage-table thead th:hover .dsh-ai-usage-sortLabel {
    color: var(--dsw-text, var(--dsw-alias-label-primary));
    border-bottom-style: solid;
    border-bottom-color: color-mix(in srgb, var(--dsw-text-muted, var(--dsw-alias-label-tertiary)) 72%, transparent);
  }
}

.dsh-ai-usage-sortButton:focus-visible .dsh-ai-usage-sortLabel {
  color: var(--dsw-text, var(--dsw-alias-label-primary));
  border-bottom-style: solid;
  border-bottom-color: var(--dsw-text-muted, var(--dsw-alias-label-secondary));
}

.dsh-ai-usage-sortButton:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
  border-radius: var(--dsw-radius-sm);
}

.dsh-ai-usage-sortIndicator {
  color: var(--dsw-alias-label-primary);
  font-size: 10px;
  line-height: 1;
}

.dsh-ai-usage-table td {
  padding: 7px 6px;
  color: var(--dsw-alias-label-primary);
  vertical-align: middle;
}

.dsh-ai-usage-table tbody td {
  border-top: none;
  border-bottom: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l3));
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

.dsh-ai-usage-tdModel {
  min-width: 110px;
}

.dsh-ai-usage-modelCell {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}

.dsh-ai-usage-modelText {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.dsh-ai-usage-modelName {
  color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
  line-height: 17px;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-modelProvider {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 15px;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-tdTotal {
  text-align: right;
}

.dsh-ai-usage-cellMain {
  display: block;
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.dsh-ai-usage-cellSub {
  display: block;
  margin-top: 1px;
  color: var(--dsw-alias-label-tertiary);
  font-family: ${MONO_FONT};
  font-size: 10px;
  line-height: 14px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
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
}
${CHART_CSS}`;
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