import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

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

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/core/util.js
function getEnumValues(entries) {
	const numericValues = Object.values(entries).filter((v) => typeof v === "number");
	return Object.entries(entries).filter(([k, _]) => numericValues.indexOf(+k) === -1).map(([_, v]) => v);
}
function joinValues(array, separator = "|") {
	return array.map((val) => stringifyPrimitive(val)).join(separator);
}
function jsonStringifyReplacer(_, value) {
	if (typeof value === "bigint") return value.toString();
	return value;
}
var Cached = class {
	constructor(getter) {
		this._getter = getter;
		this._value = void 0;
	}
	get value() {
		const getter = this._getter;
		if (getter !== void 0) {
			this._value = getter();
			this._getter = void 0;
		}
		return this._value;
	}
};
function cached(getter) {
	return new Cached(getter);
}
function nullish(input) {
	return input === null || input === void 0;
}
function cleanRegex(source) {
	const start = source.startsWith("^") ? 1 : 0;
	const end = source.endsWith("$") ? source.length - 1 : source.length;
	return source.slice(start, end);
}
function floatSafeRemainder(val, step) {
	const ratio = val / step;
	const roundedRatio = Math.round(ratio);
	const tolerance = 4 * Number.EPSILON * Math.max(Math.abs(ratio), 1);
	if (Math.abs(ratio - roundedRatio) < tolerance) return 0;
	return ratio - roundedRatio;
}
function assignProp(target, prop, value) {
	Object.defineProperty(target, prop, {
		value,
		writable: true,
		enumerable: true,
		configurable: true
	});
}
/**
* Whichever object a def's `shape` currently answers from: the one the caller passed until the first read, the frozen copy after it.
*
* Its keys and descriptors read without invoking anything, which is what lets a discriminated union check its discriminator, and the cycle walk read a shape, without resolving a getter that references the schema being constructed. A def that answers `shape` from an accessor of its own has none.
*/
function rawShape(def) {
	const desc = Object.getOwnPropertyDescriptor(def, "shape");
	return desc?.get ? desc.get.raw : desc?.value;
}
function sourceShape(schema) {
	return rawShape(schema._zod.def) ?? schema._zod.def.shape;
}
function deferProp(target, key, getter) {
	Object.defineProperty(target, key, {
		get() {
			const value = getter();
			assignProp(this, key, value);
			return value;
		},
		enumerable: true,
		configurable: true
	});
}
function putProp(target, key, value) {
	if (key in target) assignProp(target, key, value);
	else target[key] = value;
}
/**
* Copies `keys` of `source`'s shape onto `target`, each value passed through `wrap`.
*
* A key the source has resolved is copied through now, so the derived shape states it outright and nothing has to resolve it to learn what it holds. A key the source still defers stays deferred, and reads back through the source's own `shape`, so it resolves once and both shapes get that one schema.
*/
function mirrorShape(target, source, keys, wrap) {
	const raw = sourceShape(source);
	for (const key of keys) {
		const desc = Object.getOwnPropertyDescriptor(raw, key);
		if (!desc.enumerable) continue;
		if (desc.get) deferProp(target, key, () => {
			const value = source._zod.def.shape[key];
			return wrap ? wrap(value, key) : value;
		});
		else putProp(target, key, wrap ? wrap(desc.value, key) : desc.value);
	}
}
function mirrorProps(target, source) {
	for (const key of Reflect.ownKeys(source)) {
		const desc = Object.getOwnPropertyDescriptor(source, key);
		if (!desc.enumerable) continue;
		if (desc.get) deferProp(target, key, () => source[key]);
		else putProp(target, key, desc.value);
	}
}
function mergeDefs(...defs) {
	const mergedDescriptors = {};
	for (const def of defs) {
		const descriptors = Object.getOwnPropertyDescriptors(def);
		Object.assign(mergedDescriptors, descriptors);
	}
	return Object.defineProperties({}, mergedDescriptors);
}
function esc(str) {
	return JSON.stringify(str);
}
function slugify(input) {
	return input.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
}
const captureStackTrace = "captureStackTrace" in Error ? Error.captureStackTrace : (..._args) => {};
function isObject(data) {
	return typeof data === "object" && data !== null && !Array.isArray(data);
}
const allowsEval = /* @__PURE__*/ cached(() => {
	if (globalConfig.jitless) return false;
	if (typeof navigator !== "undefined" && navigator?.userAgent?.includes("Cloudflare")) return false;
	try {
		new Function("");
		return true;
	} catch (_) {
		return false;
	}
});
function isPlainObject(o) {
	if (isObject(o) === false) return false;
	const ctor = o.constructor;
	if (ctor === void 0) return true;
	if (typeof ctor !== "function") return true;
	const prot = ctor.prototype;
	if (isObject(prot) === false) return false;
	if (Object.prototype.hasOwnProperty.call(prot, "isPrototypeOf") === false) return false;
	return true;
}
function shallowClone(o) {
	if (isPlainObject(o)) return { ...o };
	if (Array.isArray(o)) return [...o];
	if (o instanceof Map) return new Map(o);
	if (o instanceof Set) return new Set(o);
	return o;
}
const propertyKeyTypes = /* @__PURE__*/ new Set([
	"string",
	"number",
	"symbol"
]);
function escapeRegex(str) {
	return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function clone(inst, def, params) {
	const cl = new inst._zod.constr(def ?? inst._zod.def);
	if (!def || params?.parent) cl._zod.parent = inst;
	return cl;
}
function normalizeParams(_params) {
	const params = _params;
	if (!params) return {};
	if (typeof params === "string") return { error: () => params };
	if (params?.message !== void 0) {
		if (params?.error !== void 0) throw new Error("Cannot specify both `message` and `error` params");
		params.error = params.message;
	}
	delete params.message;
	if (typeof params.error === "string") return {
		...params,
		error: () => params.error
	};
	return params;
}
function stringifyPrimitive(value) {
	if (typeof value === "bigint") return value.toString() + "n";
	if (typeof value === "string") return `"${value}"`;
	return `${value}`;
}
function optionalKeys(shape) {
	return Object.keys(shape).filter((k) => {
		return shape[k]._zod.optin !== void 0 && shape[k]._zod.optout === "optional";
	});
}
const NUMBER_FORMAT_RANGES = /*@__PURE__*/ (() => ({
	safeint: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
	int32: [-2147483648, 2147483647],
	uint32: [0, 4294967295],
	float32: [-34028234663852886e22, 34028234663852886e22],
	float64: [-Number.MAX_VALUE, Number.MAX_VALUE]
}))();
const BIGINT_FORMAT_RANGES = {
	int64: [/* @__PURE__*/ BigInt("-9223372036854775808"), /* @__PURE__*/ BigInt("9223372036854775807")],
	uint64: [/* @__PURE__*/ BigInt(0), /* @__PURE__*/ BigInt("18446744073709551615")]
};
function pick(schema, mask) {
	const currDef = schema._zod.def;
	const checks = currDef.checks;
	if (checks && checks.length > 0) throw new Error(".pick() cannot be used on object schemas containing refinements");
	const newShape = {};
	mirrorShape(newShape, schema, maskedKeys(schema, mask));
	return clone(schema, mergeDefs(currDef, {
		shape: newShape,
		checks: []
	}));
}
function maskedKeys(schema, mask) {
	const raw = sourceShape(schema);
	const keys = [];
	for (const key of Reflect.ownKeys(mask)) {
		if (!Object.getOwnPropertyDescriptor(raw, key)?.enumerable) throw new Error(`Unrecognized key: "${String(key)}"`);
		if (mask[key]) keys.push(key);
	}
	return keys;
}
function omit(schema, mask) {
	const currDef = schema._zod.def;
	const checks = currDef.checks;
	if (checks && checks.length > 0) throw new Error(".omit() cannot be used on object schemas containing refinements");
	const omitted = new Set(maskedKeys(schema, mask));
	const newShape = {};
	mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)).filter((key) => !omitted.has(key)));
	return clone(schema, mergeDefs(currDef, {
		shape: newShape,
		checks: []
	}));
}
function extend(schema, shape) {
	if (!isPlainObject(shape)) throw new Error("Invalid input to extend: expected a plain object");
	const checks = schema._zod.def.checks;
	if (checks && checks.length > 0) {
		const existingShape = sourceShape(schema);
		for (const key of Reflect.ownKeys(shape)) if (Object.getOwnPropertyDescriptor(existingShape, key) !== void 0) throw new Error("Cannot overwrite keys on object schemas containing refinements. Use `.safeExtend()` instead.");
	}
	return clone(schema, mergeDefs(schema._zod.def, { shape: extended(schema, shape) }));
}
function extended(schema, shape) {
	const newShape = {};
	mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)));
	mirrorProps(newShape, shape);
	return newShape;
}
function safeExtend(schema, shape) {
	if (!isPlainObject(shape)) throw new Error("Invalid input to safeExtend: expected a plain object");
	return clone(schema, mergeDefs(schema._zod.def, { shape: extended(schema, shape) }));
}
function merge(a, b) {
	if (!b?._zod?.def) throw new Error("Invalid input to merge: expected an object schema. To merge a plain shape, use `.extend()`.");
	if (a._zod.def.checks?.length) throw new Error(".merge() cannot be used on object schemas containing refinements. Use .safeExtend() instead.");
	const newShape = {};
	mirrorShape(newShape, a, Reflect.ownKeys(sourceShape(a)));
	mirrorShape(newShape, b, Reflect.ownKeys(sourceShape(b)));
	return clone(a, mergeDefs(a._zod.def, {
		shape: newShape,
		get catchall() {
			return b._zod.def.catchall;
		},
		checks: b._zod.def.checks ?? []
	}));
}
function partial(Class, schema, mask, name = "partial") {
	const checks = schema._zod.def.checks;
	if (checks && checks.length > 0) throw new Error(`.${name}() cannot be used on object schemas containing refinements`);
	const selected = mask ? new Set(maskedKeys(schema, mask)) : void 0;
	const newShape = {};
	mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)), Class && ((value, key) => selected && !selected.has(key) ? value : new Class({
		type: "optional",
		innerType: value
	})));
	return clone(schema, mergeDefs(schema._zod.def, {
		shape: newShape,
		checks: []
	}));
}
function required(Class, schema, mask) {
	const selected = mask ? new Set(maskedKeys(schema, mask)) : void 0;
	const newShape = {};
	mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)), (value, key) => selected && !selected.has(key) ? value : new Class({
		type: "nonoptional",
		innerType: value
	}));
	return clone(schema, mergeDefs(schema._zod.def, { shape: newShape }));
}
function aborted(x, startIndex = 0) {
	if (x.aborted === true) return true;
	for (let i = startIndex; i < x.issues.length; i++) if (x.issues[i]?.continue !== true) return true;
	return false;
}
function explicitlyAborted(x, startIndex = 0) {
	if (x.aborted === true) return true;
	for (let i = startIndex; i < x.issues.length; i++) if (x.issues[i]?.continue === false) return true;
	return false;
}
function prefixIssues(path, issues) {
	return issues.map((iss) => {
		var _a;
		(_a = iss).path ?? (_a.path = []);
		iss.path.unshift(path);
		return iss;
	});
}
function unwrapMessage(message) {
	return typeof message === "string" ? message : message?.message;
}
/** The leading size checks of `defChecks` that set an upper bound, each paired with it. */
function sizeCaps(defChecks) {
	const caps = [];
	for (const ch of defChecks ?? []) {
		const d = ch._zod.def;
		if (!/_(length|size)$|_equals$/.test(d.check)) break;
		const max = d.maximum ?? d.length ?? d.size;
		if (max >= 0) caps.push([max, ch]);
	}
	return caps;
}
function attachSchema(issues, start, inst) {
	var _a;
	for (let i = start; i < issues.length; i++) (_a = issues[i]).schema ?? (_a.schema = inst);
}
function finalizeIssue(iss, ctx, config) {
	var _a;
	const traits = iss.inst?._zod?.traits;
	if (traits?.has("$ZodType")) {
		if (traits.has("$ZodCheck")) (_a = iss).schema ?? (_a.schema = iss.inst);
		else iss.schema = iss.inst;
	}
	const schemaError = iss.schema !== iss.inst ? iss.schema?._zod.def?.error : void 0;
	const message = iss.message ? iss.message : unwrapMessage(iss.inst?._zod.def?.error?.(iss)) ?? unwrapMessage(schemaError?.(iss)) ?? unwrapMessage(ctx?.error?.(iss)) ?? unwrapMessage(config.customError?.(iss)) ?? unwrapMessage(config.localeError?.(iss)) ?? "Invalid input";
	const full = {};
	for (const k of Object.keys(iss)) {
		if (k === "inst" || k === "schema" || k === "continue" || k === "input" || k === "__proto__") continue;
		full[k] = iss[k];
	}
	full.path ?? (full.path = []);
	full.message = message;
	if (ctx?.reportInput) full.input = iss.input;
	return full;
}
const highSurrogate = /[\uD800-\uDBFF]/;
function codePointLength(str) {
	const units = str.length;
	if (!highSurrogate.test(str)) return units;
	let count = units;
	for (let i = 0; i < units - 1; i++) if ((str.charCodeAt(i) & 64512) === 55296 && (str.charCodeAt(i + 1) & 64512) === 56320) {
		count--;
		i++;
	}
	return count;
}
function getLengthableOrigin(input) {
	if (Array.isArray(input)) return "array";
	if (typeof input === "string") return "string";
	return "unknown";
}
function parsedType(data) {
	const t = typeof data;
	switch (t) {
		case "number": return Number.isNaN(data) ? "nan" : "number";
		case "object": {
			if (data === null) return "null";
			if (Array.isArray(data)) return "array";
			const obj = data;
			if (obj && Object.getPrototypeOf(obj) !== Object.prototype && "constructor" in obj && obj.constructor) return obj.constructor.name;
		}
	}
	return t;
}
function issue(...args) {
	const [iss, input, inst] = args;
	if (typeof iss === "string") return {
		message: iss,
		code: "custom",
		input,
		inst
	};
	return { ...iss };
}
/**
* Installs a trait's members on its prototype. Each value builds that member for the instance on first read; the built value shadows the accessor as an own property, so a detached `const { parse } = schema` keeps working.
*
* Call this from a `proto` initializer, which runs once per prototype — never per instance.
*/
function members(proto, table) {
	for (const key in table) {
		const desc = Object.getOwnPropertyDescriptor(table, key);
		if (desc.get) Object.defineProperty(proto, key, {
			...desc,
			enumerable: false
		});
		else defineBound(proto, key, desc.value);
	}
}
/** Shadows a prototype member with an own value, so a getter that builds from the instance runs once. */
function own(inst, key, value, enumerable = true) {
	Object.defineProperty(inst, key, {
		configurable: true,
		writable: true,
		enumerable,
		value
	});
	return value;
}
/** Like {@link own}, for a member that was never an own data property and has to stay out of `Object.keys`. */
function hide(inst, key, value) {
	return own(inst, key, value, false);
}
/** Adds members a table derives from the instance: each builds on first read and shadows as own data, and assignment shadows the same way, as when these were own properties. */
/* @__NO_SIDE_EFFECTS__ */
function derived(computes, table) {
	for (const key in computes) {
		const compute = computes[key];
		Object.defineProperty(table, key, {
			configurable: true,
			enumerable: true,
			get() {
				return own(this, key, compute(this));
			},
			set(value) {
				own(this, key, value);
			}
		});
	}
	return table;
}
function defineBound(proto, key, fn) {
	Object.defineProperty(proto, key, {
		configurable: true,
		get() {
			return this == null ? fn : own(this, key, fn.bind(this));
		},
		set(value) {
			own(this, key, value);
		}
	});
}
/** Returns the prototype to install on, or `undefined` if this group is already installed on it. */
function claim(inst, sentinel) {
	const proto = Object.getPrototypeOf(inst);
	return sentinel in proto ? void 0 : proto;
}
let installing;
let broke = false;
const breaker = {
	configurable: true,
	get() {
		broke = true;
	}
};
/**
* Installs a lazily-derived internal on the `_zod` prototype of `inst`'s
* constructor, computed from the internals object itself and cached there on
* first read. One accessor per constructor rather than one per instance.
*/
function defineLazyInternal(inst, key, compute) {
	const proto = Object.getPrototypeOf(inst._zod);
	if (key in proto && installing !== inst._zod) {
		installing = void 0;
		return;
	}
	installing = inst._zod;
	Object.defineProperty(proto, key, {
		configurable: true,
		get() {
			Object.defineProperty(this, key, breaker);
			const outer = broke;
			broke = false;
			try {
				const value = compute(this);
				if (broke) delete this[key];
				else Object.defineProperty(this, key, {
					configurable: true,
					writable: true,
					value
				});
				broke = broke || outer;
				return value;
			} catch (err) {
				delete this[key];
				broke = broke || outer;
				throw err;
			}
		},
		set(value) {
			Object.defineProperty(this, key, {
				configurable: true,
				writable: true,
				value
			});
		}
	});
}
/**
* Installs `key` on `inst`'s prototype, computed by `make` on first read and cached there as an own
* data property. One accessor per constructor rather than one per instance, because an own accessor
* puts every instance after the first into v8 dictionary mode. The key doubles as the sentinel.
*/
function installLazyProp(inst, key, make, enumerable) {
	const proto = claim(inst, key);
	if (!proto) return;
	Object.defineProperty(proto, key, {
		configurable: true,
		get() {
			const desc = {
				configurable: true,
				writable: true,
				enumerable,
				value: void 0
			};
			Object.defineProperty(this, key, desc);
			desc.value = make(this);
			Object.defineProperty(this, key, desc);
			return desc.value;
		},
		set(value) {
			Object.defineProperty(this, key, {
				configurable: true,
				writable: true,
				enumerable,
				value
			});
		}
	});
}
/** Marks the thunk `_catch` synthesises for a constant catch value. `Function.length` cannot tell that thunk from a user callback — rest and defaulted parameters both report arity 0 — and a user callback reads `ctx.error`, whose issues only finalize correctly against the caller's per-parse error map. Provenance can say what arity cannot. A plain string key rather than `Symbol.for`, whose call at module scope no bundler can prove pure — the same shape that anchored `urlCanParse` into every build. */
const CONSTANT_CATCH = "~constantCatch";
/** Wraps a constant catch value in a thunk tagged with {@link CONSTANT_CATCH}. */
function constantCatch(value) {
	const fn = () => value;
	fn[CONSTANT_CATCH] = true;
	return fn;
}

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/core/core.js
var _a$1;
const _zodDesc = {
	value: void 0,
	enumerable: false
};
let _E = "captureStackTrace" in Error ? Error : null;
function newError(Definition) {
	const E = _E;
	if (E) {
		const saved = E.stackTraceLimit;
		if (typeof saved === "number") {
			try {
				E.stackTraceLimit = 0;
			} catch {
				_E = null;
				return new Definition();
			}
			try {
				return new Definition();
			} finally {
				E.stackTraceLimit = saved;
			}
		}
	}
	return new Definition();
}
/* @__NO_SIDE_EFFECTS__ */
function $constructor(name, initializer, proto, params) {
	const zodProto = {};
	function Internals(def) {
		this.def = def;
		this.constr = _;
		this.traits = /* @__PURE__ */ new Set();
	}
	Internals.prototype = zodProto;
	const protoMembers = proto;
	const initialized = protoMembers && /* @__PURE__ */ new WeakSet();
	function init(inst, def) {
		if (!inst._zod) {
			_zodDesc.value = new Internals(def);
			try {
				Object.defineProperty(inst, "_zod", _zodDesc);
			} finally {
				_zodDesc.value = void 0;
			}
		} else if (inst._zod.traits.has(name)) return;
		inst._zod.traits.add(name);
		initializer(inst, def);
		if (initialized) {
			const own = Object.getPrototypeOf(inst);
			const ctorProto = inst._zod.constr.prototype;
			let up = own;
			while (up && up !== ctorProto) up = Object.getPrototypeOf(up);
			const target = up ?? own;
			if (!initialized.has(target)) {
				initialized.add(target);
				members(target, protoMembers);
			}
		}
		const proto = _.prototype;
		for (const k in proto) {
			if (!Object.prototype.hasOwnProperty.call(proto, k)) continue;
			if (!(k in inst)) inst[k] = proto[k].bind(inst);
		}
	}
	const Parent = params?.Parent ?? Object;
	class Definition extends Parent {}
	Object.defineProperty(Definition, "name", { value: name });
	function _(def) {
		const inst = params?.Parent ? newError(Definition) : this;
		init(inst, def);
		const deferred = inst._zod.deferred;
		if (deferred) {
			for (const fn of deferred) fn();
			inst._zod.deferred = void 0;
		}
		const pp = globalThis.__zod_globalConfig?.postProcessor;
		if (pp) pp(inst);
		return inst;
	}
	Object.defineProperty(_, "init", { value: init });
	Object.defineProperty(_, Symbol.hasInstance, { value: (inst) => {
		if (params?.Parent && inst instanceof params.Parent) return true;
		return inst?._zod?.traits?.has(name);
	} });
	Object.defineProperty(_, "name", { value: name });
	return _;
}
var $ZodAsyncError = class extends Error {
	constructor() {
		super(`Encountered Promise during synchronous parse. Use .parseAsync() instead.`);
	}
};
var $ZodEncodeError = class extends Error {
	constructor(name) {
		super(`Encountered unidirectional transform during encode: ${name}`);
		this.name = "ZodEncodeError";
	}
};
(_a$1 = globalThis).__zod_globalConfig ?? (_a$1.__zod_globalConfig = {});
const globalConfig = globalThis.__zod_globalConfig;
function config(newConfig) {
	if (newConfig) Object.assign(globalConfig, newConfig);
	return globalConfig;
}

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/core/errors.js
function _getMessage() {
	const internals = this._zod;
	internals.message ?? (internals.message = JSON.stringify(internals.def, jsonStringifyReplacer, 2));
	return internals.message;
}
function _setMessage(value) {
	this._zod.message = value;
}
const _messageDesc = {
	get: _getMessage,
	set: _setMessage,
	enumerable: true,
	configurable: true
};
const _issuesDesc = {
	value: void 0,
	enumerable: false
};
const _installedToString = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
const initializer$1 = (inst, def) => {
	inst.name = "$ZodError";
	_issuesDesc.value = def;
	Object.defineProperty(inst, "issues", _issuesDesc);
	_issuesDesc.value = void 0;
	Object.defineProperty(inst, "message", _messageDesc);
	const proto = Object.getPrototypeOf(inst);
	if (!_installedToString.has(proto)) {
		_installedToString.add(proto);
		Object.defineProperty(proto, "toString", {
			configurable: true,
			enumerable: false,
			get() {
				const value = () => this.message;
				Object.defineProperty(this, "toString", {
					value,
					configurable: true,
					writable: true
				});
				return value;
			},
			set(value) {
				Object.defineProperty(this, "toString", {
					value,
					configurable: true,
					writable: true
				});
			}
		});
	}
};
const $ZodError = /* @__PURE__ */ $constructor("$ZodError", initializer$1);
/** Get-or-create `obj[key]` as an own data property. A path segment naming an inherited member
* ("toString", "constructor") would otherwise read through to the prototype, and assigning
* "__proto__" would hit the setter instead of creating a key. */
function node(obj, key, make) {
	if (!Object.prototype.hasOwnProperty.call(obj, key)) {
		if (key === "__proto__") Object.defineProperty(obj, key, {
			value: make(),
			writable: true,
			enumerable: true,
			configurable: true
		});
		else obj[key] = make();
	}
	return obj[key];
}
function flattenError(error, mapper = (issue) => issue.message) {
	const fieldErrors = {};
	const formErrors = [];
	for (const sub of error.issues) if (sub.path.length > 0) node(fieldErrors, sub.path[0], () => []).push(mapper(sub));
	else formErrors.push(mapper(sub));
	return {
		formErrors,
		fieldErrors
	};
}
function formatError(error, mapper = (issue) => issue.message) {
	const fieldErrors = { _errors: [] };
	const processError = (error, path = []) => {
		for (const issue of error.issues) if (issue.code === "invalid_union" && issue.errors.length) issue.errors.map((issues) => processError({ issues }, [...path, ...issue.path]));
		else if (issue.code === "invalid_key") processError({ issues: issue.issues }, [...path, ...issue.path]);
		else if (issue.code === "invalid_element") processError({ issues: issue.issues }, [...path, ...issue.path]);
		else {
			const fullpath = [...path, ...issue.path];
			if (fullpath.length === 0) fieldErrors._errors.push(mapper(issue));
			else {
				let curr = fieldErrors;
				let i = 0;
				while (i < fullpath.length) {
					const el = fullpath[i];
					const terminal = i === fullpath.length - 1;
					if (el === "_errors") {
						if (terminal) curr._errors.push(mapper(issue));
						i++;
						continue;
					}
					if (!Object.prototype.hasOwnProperty.call(curr, el)) Object.defineProperty(curr, el, {
						value: { _errors: [] },
						enumerable: true,
						writable: true,
						configurable: true
					});
					const node = curr[el];
					if (terminal) node._errors.push(mapper(issue));
					curr = node;
					i++;
				}
			}
		}
	};
	processError(error);
	return fieldErrors;
}

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/core/parse.js
function finalizeParams(callee, params) {
	return {
		callee: params?.callee ?? callee,
		Err: params?.Err
	};
}
const _parse = (_Err) => {
	const fn = (schema, value, _ctx, _params) => {
		const ctx = _ctx ? {
			..._ctx,
			async: false
		} : { async: false };
		const result = schema._zod.run({
			value,
			issues: []
		}, ctx);
		if (result instanceof Promise) throw new $ZodAsyncError();
		if (result.issues.length) {
			const e = new ((_params?.Err) ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
			captureStackTrace(e, _params?.callee ?? fn);
			throw e;
		}
		return result.value;
	};
	return fn;
};
const _parseAsync = (_Err) => {
	const fn = async (schema, value, _ctx, params) => {
		const ctx = _ctx ? {
			..._ctx,
			async: true
		} : { async: true };
		let result = schema._zod.run({
			value,
			issues: []
		}, ctx);
		if (result instanceof Promise) result = await result;
		if (result.issues.length) {
			const e = new ((params?.Err) ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
			captureStackTrace(e, params?.callee ?? fn);
			throw e;
		}
		return result.value;
	};
	return fn;
};
const _safeParse = (_Err) => (schema, value, _ctx) => {
	const ctx = _ctx ? {
		..._ctx,
		async: false
	} : { async: false };
	const result = schema._zod.run({
		value,
		issues: []
	}, ctx);
	if (result instanceof Promise) throw new $ZodAsyncError();
	return result.issues.length ? failure$1(_Err, result.issues, ctx) : {
		success: true,
		data: result.value
	};
};
function failure$1(Err, issues, ctx) {
	let error;
	return {
		success: false,
		get error() {
			if (!error) {
				error = new Err(issues.map((iss) => finalizeIssue(iss, ctx, config())));
				issues = void 0;
				ctx = void 0;
			}
			return error;
		},
		set error(e) {
			error = e;
			issues = void 0;
			ctx = void 0;
		}
	};
}
const _safeParseAsync = (_Err) => async (schema, value, _ctx) => {
	const ctx = _ctx ? {
		..._ctx,
		async: true
	} : { async: true };
	let result = schema._zod.run({
		value,
		issues: []
	}, ctx);
	if (result instanceof Promise) result = await result;
	return result.issues.length ? failure$1(_Err, result.issues, ctx) : {
		success: true,
		data: result.value
	};
};
const COMPILE_INVALID = /* @__PURE__ */ Symbol.for("zod.compile.invalid");
const COMPILE_FALLBACK = /* @__PURE__ */ Symbol.for("zod.compile.fallback");
const validate = ((schema, value, _ctx) => {
	const validator = schema._zod.bag.validator;
	if (validator !== void 0) {
		if (validator(value) !== COMPILE_INVALID) return true;
		if (validator.definite === true && _ctx === void 0) return false;
	}
	return validateFallback(schema, value, _ctx);
});
function validateFallback(schema, value, _ctx) {
	const ctx = _ctx ? {
		..._ctx,
		async: false,
		abortEarly: true
	} : {
		async: false,
		abortEarly: true
	};
	const fallbackRun = schema._zod.bag.fallbackRun;
	let result;
	if (fallbackRun) {
		ctx[COMPILE_FALLBACK] = true;
		result = fallbackRun({
			value,
			issues: []
		}, ctx);
	} else result = schema._zod.run({
		value,
		issues: []
	}, ctx);
	if (result instanceof Promise) throw new $ZodAsyncError();
	return result.issues.length === 0;
}
const validateAsync$1 = async (schema, value, _ctx) => {
	const ctx = _ctx ? {
		..._ctx,
		async: true,
		abortEarly: true
	} : {
		async: true,
		abortEarly: true
	};
	let result = schema._zod.run({
		value,
		issues: []
	}, ctx);
	if (result instanceof Promise) result = await result;
	return result.issues.length === 0;
};
const _encode = (_Err) => {
	const parse = _parse(_Err);
	const fn = (schema, value, _ctx, _params) => {
		const ctx = _ctx ? {
			..._ctx,
			direction: "backward"
		} : { direction: "backward" };
		return parse(schema, value, ctx, finalizeParams(fn, _params));
	};
	return fn;
};
const _decode = (_Err) => {
	const parse = _parse(_Err);
	const fn = (schema, value, _ctx, _params) => {
		return parse(schema, value, _ctx, finalizeParams(fn, _params));
	};
	return fn;
};
const _encodeAsync = (_Err) => {
	const parseAsync = _parseAsync(_Err);
	const fn = async (schema, value, _ctx, _params) => {
		const ctx = _ctx ? {
			..._ctx,
			direction: "backward"
		} : { direction: "backward" };
		return await parseAsync(schema, value, ctx, finalizeParams(fn, _params));
	};
	return fn;
};
const _decodeAsync = (_Err) => {
	const parseAsync = _parseAsync(_Err);
	const fn = async (schema, value, _ctx, _params) => {
		return await parseAsync(schema, value, _ctx, finalizeParams(fn, _params));
	};
	return fn;
};
const _safeEncode = (_Err) => (schema, value, _ctx) => {
	const ctx = _ctx ? {
		..._ctx,
		direction: "backward"
	} : { direction: "backward" };
	return _safeParse(_Err)(schema, value, ctx);
};
const _safeDecode = (_Err) => (schema, value, _ctx) => {
	return _safeParse(_Err)(schema, value, _ctx);
};
const _safeEncodeAsync = (_Err) => async (schema, value, _ctx) => {
	const ctx = _ctx ? {
		..._ctx,
		direction: "backward"
	} : { direction: "backward" };
	return _safeParseAsync(_Err)(schema, value, ctx);
};
const _safeDecodeAsync = (_Err) => async (schema, value, _ctx) => {
	return _safeParseAsync(_Err)(schema, value, _ctx);
};

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/core/regexes.js
/**
* @deprecated CUID v1 is deprecated by its authors due to information leakage
* (timestamps embedded in the id). Use {@link cuid2} instead.
* See https://github.com/paralleldrive/cuid.
*/
const cuid = /^[cC][0-9a-z]{6,}$/;
const cuid2 = /^[0-9a-z]+$/;
const ulid = /^[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}$/;
const xid = /^[0-9a-vA-V]{20}$/;
const ksuid = /^[A-Za-z0-9]{27}$/;
const nanoid = /^[a-zA-Z0-9_-]{21}$/;
function nanoidOfLength(length) {
	return new RegExp(`^[a-zA-Z0-9_-]{${length}}$`);
}
/** ISO 8601-1 duration regex. Does not support the 8601-2 extensions like negative durations or fractional/negative components. */
const duration = /^P(?:(\d+W)|(?!.*W)(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?)$/;
/** A regex for any UUID-like identifier: 8-4-4-4-12 hex pattern */
const guid = /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/;
/** Returns a regex for validating an RFC 9562/4122 UUID.
*
* @param version Optionally specify a version 1-8. If no version is specified, all versions are supported. */
const uuid = (version) => {
	if (!version) return /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;
	return new RegExp(`^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-${version}[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$`);
};
/** Practical email validation */
const email = /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;
const _emoji$1 = `^(?=[\\s\\S]*[\\p{Extended_Pictographic}\\p{Regional_Indicator}\\u20E3])[\\p{Extended_Pictographic}\\p{Emoji_Component}]+$`;
function emoji() {
	return new RegExp(_emoji$1, "u");
}
const ipv4 = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/;
const ipv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/;
const cidrv4 = /^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/([0-9]|[1-2][0-9]|3[0-2])$/;
const cidrv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/;
const base64 = /^$|^(?:[0-9a-zA-Z+/]{4})*(?:(?:[0-9a-zA-Z+/]{2}==)|(?:[0-9a-zA-Z+/]{3}=))?$/;
const base64url = /^(?:[A-Za-z0-9_-]{4})*(?:[A-Za-z0-9_-]{2,3})?$/;
const httpProtocol = /^https?$/;
const e164 = /^\+[1-9]\d{6,14}$/;
const dateSource = `(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))`;
/** Anchors a pattern source. The interpolation lives here rather than at the call site because
* esbuild will not drop a `@__PURE__` call whose own argument interpolates a variable, but it
* will drop `anchor(dateSource)`. Keeping it inline pinned `date` into every bundle. */
function anchor(source) {
	return new RegExp(`^${source}$`);
}
const date = /*@__PURE__*/ anchor(dateSource);
function timeSource(args) {
	const hhmm = `(?:[01]\\d|2[0-3]):[0-5]\\d`;
	return typeof args.precision === "number" ? args.precision === -1 ? `${hhmm}` : args.precision === 0 ? `${hhmm}:[0-5]\\d` : `${hhmm}:[0-5]\\d\\.\\d{${args.precision}}` : args.seconds ? `${hhmm}:[0-5]\\d(?:\\.\\d+)?` : `${hhmm}(?::[0-5]\\d(?:\\.\\d+)?)?`;
}
function time(args) {
	return new RegExp(`^${timeSource(args)}$`);
}
function datetime(args) {
	const opts = ["Z"];
	if (args.offset) opts.push(`([+-](?:[01]\\d|2[0-3]):[0-5]\\d)`);
	const qualified = `${timeSource({
		precision: args.precision,
		seconds: true
	})}(?:${opts.join("|")})`;
	const timeRegex = args.local ? `${qualified}|${timeSource({ precision: args.precision })}` : qualified;
	return new RegExp(`^${dateSource}T(?:${timeRegex})$`);
}
const anyString = /^[\s\S]{0,}$/;
const number$1 = /^-?\d+(?:\.\d+)?$/;
const boolean$1 = /^(?:true|false)$/i;
const lowercase = /^[^A-Z]*$/;
const uppercase = /^[^a-z]*$/;

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/core/checks.js
const $ZodCheck = /*@__PURE__*/ $constructor("$ZodCheck", (inst, def) => {
	var _a;
	inst._zod ?? (inst._zod = {});
	inst._zod.def = def;
	(_a = inst._zod).onattach ?? (_a.onattach = []);
});
/** Default `when` for length-based checks: run only on non-nullish values with a `length`. */
const _whenHasLength = (payload) => {
	const val = payload.value;
	return !nullish(val) && val.length !== void 0;
};
const numericOriginMap = {
	number: "number",
	bigint: "bigint",
	object: "date"
};
const $ZodCheckLessThan = /*@__PURE__*/ $constructor("$ZodCheckLessThan", (inst, def) => {
	$ZodCheck.init(inst, def);
	const origin = numericOriginMap[typeof def.value];
	inst._zod.check = (payload) => {
		if (def.inclusive ? payload.value <= def.value : payload.value < def.value) return;
		payload.issues.push({
			origin: numericOriginMap[typeof payload.value] ?? origin,
			code: "too_big",
			maximum: typeof def.value === "object" ? def.value.getTime() : def.value,
			input: payload.value,
			inclusive: def.inclusive,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckGreaterThan = /*@__PURE__*/ $constructor("$ZodCheckGreaterThan", (inst, def) => {
	$ZodCheck.init(inst, def);
	const origin = numericOriginMap[typeof def.value];
	inst._zod.check = (payload) => {
		if (def.inclusive ? payload.value >= def.value : payload.value > def.value) return;
		payload.issues.push({
			origin: numericOriginMap[typeof payload.value] ?? origin,
			code: "too_small",
			minimum: typeof def.value === "object" ? def.value.getTime() : def.value,
			input: payload.value,
			inclusive: def.inclusive,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckMultipleOf = /*@__PURE__*/ $constructor("$ZodCheckMultipleOf", (inst, def) => {
	$ZodCheck.init(inst, def);
	inst._zod.check = (payload) => {
		if (typeof payload.value !== typeof def.value) throw new Error("Cannot mix number and bigint in multiple_of check.");
		if (typeof payload.value === "bigint" ? def.value !== BigInt(0) && payload.value % def.value === BigInt(0) : floatSafeRemainder(payload.value, def.value) === 0) return;
		payload.issues.push({
			origin: typeof payload.value,
			code: "not_multiple_of",
			divisor: def.value,
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckNumberFormat = /*@__PURE__*/ $constructor("$ZodCheckNumberFormat", (inst, def) => {
	$ZodCheck.init(inst, def);
	def.format = def.format || "float64";
	const isInt = def.format?.includes("int");
	const origin = isInt ? "int" : "number";
	const [minimum, maximum] = NUMBER_FORMAT_RANGES[def.format];
	inst._zod.check = (payload) => {
		const input = payload.value;
		if (isInt) {
			if (!Number.isInteger(input)) {
				payload.issues.push({
					expected: origin,
					format: def.format,
					code: "invalid_type",
					continue: false,
					input,
					inst
				});
				return;
			}
			if (!Number.isSafeInteger(input)) {
				if (input > 0) payload.issues.push({
					input,
					code: "too_big",
					maximum: Number.MAX_SAFE_INTEGER,
					note: "Integers must be within the safe integer range.",
					inst,
					origin,
					inclusive: true,
					continue: !def.abort
				});
				else payload.issues.push({
					input,
					code: "too_small",
					minimum: Number.MIN_SAFE_INTEGER,
					note: "Integers must be within the safe integer range.",
					inst,
					origin,
					inclusive: true,
					continue: !def.abort
				});
				return;
			}
		}
		if (input < minimum) payload.issues.push({
			origin: "number",
			input,
			code: "too_small",
			minimum,
			inclusive: true,
			inst,
			continue: !def.abort
		});
		if (input > maximum) payload.issues.push({
			origin: "number",
			input,
			code: "too_big",
			maximum,
			inclusive: true,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckMaxLength = /*@__PURE__*/ $constructor("$ZodCheckMaxLength", (inst, def) => {
	var _a;
	$ZodCheck.init(inst, def);
	(_a = inst._zod.def).when ?? (_a.when = _whenHasLength);
	inst._zod.check = (payload) => {
		const input = payload.value;
		const units = input.length;
		if ((typeof input === "string" && units > def.maximum ? codePointLength(input) : units) <= def.maximum) return;
		const origin = getLengthableOrigin(input);
		payload.issues.push({
			origin,
			code: "too_big",
			maximum: def.maximum,
			inclusive: true,
			input,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckMinLength = /*@__PURE__*/ $constructor("$ZodCheckMinLength", (inst, def) => {
	var _a;
	$ZodCheck.init(inst, def);
	(_a = inst._zod.def).when ?? (_a.when = _whenHasLength);
	inst._zod.check = (payload) => {
		const input = payload.value;
		const units = input.length;
		if ((typeof input === "string" && units >= def.minimum && units < def.minimum * 2 ? codePointLength(input) : units) >= def.minimum) return;
		const origin = getLengthableOrigin(input);
		payload.issues.push({
			origin,
			code: "too_small",
			minimum: def.minimum,
			inclusive: true,
			input,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckLengthEquals = /*@__PURE__*/ $constructor("$ZodCheckLengthEquals", (inst, def) => {
	var _a;
	$ZodCheck.init(inst, def);
	(_a = inst._zod.def).when ?? (_a.when = _whenHasLength);
	inst._zod.check = (payload) => {
		const input = payload.value;
		const units = input.length;
		const length = typeof input === "string" && units >= def.length && units <= def.length * 2 ? codePointLength(input) : units;
		if (length === def.length) return;
		const origin = getLengthableOrigin(input);
		const tooBig = length > def.length;
		payload.issues.push({
			origin,
			...tooBig ? {
				code: "too_big",
				maximum: def.length
			} : {
				code: "too_small",
				minimum: def.length
			},
			inclusive: true,
			exact: true,
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckStringFormat = /*@__PURE__*/ $constructor("$ZodCheckStringFormat", (inst, def) => {
	var _a, _b;
	$ZodCheck.init(inst, def);
	if (def.pattern) (_a = inst._zod).check ?? (_a.check = (payload) => {
		def.pattern.lastIndex = 0;
		if (def.pattern.test(payload.value)) return;
		payload.issues.push({
			origin: "string",
			code: "invalid_format",
			format: def.format,
			input: payload.value,
			...def.pattern ? { pattern: def.pattern.toString() } : {},
			inst,
			continue: !def.abort
		});
	});
	else (_b = inst._zod).check ?? (_b.check = () => {});
});
const $ZodCheckRegex = /*@__PURE__*/ $constructor("$ZodCheckRegex", (inst, def) => {
	$ZodCheckStringFormat.init(inst, def);
	inst._zod.check = (payload) => {
		def.pattern.lastIndex = 0;
		if (def.pattern.test(payload.value)) return;
		payload.issues.push({
			origin: "string",
			code: "invalid_format",
			format: "regex",
			input: payload.value,
			pattern: def.pattern.toString(),
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckLowerCase = /*@__PURE__*/ $constructor("$ZodCheckLowerCase", (inst, def) => {
	def.pattern ?? (def.pattern = lowercase);
	$ZodCheckStringFormat.init(inst, def);
});
const $ZodCheckUpperCase = /*@__PURE__*/ $constructor("$ZodCheckUpperCase", (inst, def) => {
	def.pattern ?? (def.pattern = uppercase);
	$ZodCheckStringFormat.init(inst, def);
});
const $ZodCheckIncludes = /*@__PURE__*/ $constructor("$ZodCheckIncludes", (inst, def) => {
	$ZodCheck.init(inst, def);
	const escapedRegex = escapeRegex(def.includes);
	def.pattern = new RegExp(typeof def.position === "number" ? `^.{${def.position},}${escapedRegex}` : escapedRegex);
	inst._zod.check = (payload) => {
		if (payload.value.includes(def.includes, def.position)) return;
		payload.issues.push({
			origin: "string",
			code: "invalid_format",
			format: "includes",
			includes: def.includes,
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckStartsWith = /*@__PURE__*/ $constructor("$ZodCheckStartsWith", (inst, def) => {
	$ZodCheck.init(inst, def);
	const pattern = new RegExp(`^${escapeRegex(def.prefix)}.*`);
	def.pattern ?? (def.pattern = pattern);
	inst._zod.check = (payload) => {
		if (payload.value.startsWith(def.prefix)) return;
		payload.issues.push({
			origin: "string",
			code: "invalid_format",
			format: "starts_with",
			prefix: def.prefix,
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckEndsWith = /*@__PURE__*/ $constructor("$ZodCheckEndsWith", (inst, def) => {
	$ZodCheck.init(inst, def);
	const pattern = new RegExp(`.*${escapeRegex(def.suffix)}$`);
	def.pattern ?? (def.pattern = pattern);
	inst._zod.check = (payload) => {
		if (payload.value.endsWith(def.suffix)) return;
		payload.issues.push({
			origin: "string",
			code: "invalid_format",
			format: "ends_with",
			suffix: def.suffix,
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCheckOverwrite = /*@__PURE__*/ $constructor("$ZodCheckOverwrite", (inst, def) => {
	$ZodCheck.init(inst, def);
	inst._zod.check = (payload) => {
		payload.value = def.tx(payload.value);
	};
});

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/core/doc.js
var Doc = class {
	constructor(args = [], closed = {}) {
		this.content = [];
		this.indent = 0;
		this.args = args;
		this.closed = closed;
	}
	indented(fn) {
		this.indent += 1;
		try {
			fn(this);
		} finally {
			this.indent -= 1;
		}
	}
	write(arg) {
		if (typeof arg === "function") {
			arg(this, { execution: "sync" });
			arg(this, { execution: "async" });
			return;
		}
		const lines = arg.split("\n").filter((x) => x);
		const minIndent = Math.min(...lines.map((x) => x.length - x.trimStart().length));
		const dedented = lines.map((x) => x.slice(minIndent)).map((x) => " ".repeat(this.indent * 2) + x);
		for (const line of dedented) this.content.push(line);
	}
	compile() {
		const F = Function;
		const content = this?.content ?? [``];
		return new F(...Object.keys(this.closed), `return function (${this.args.join(", ")}) {\n${content.join("\n")}\n};`)(...Object.values(this.closed));
	}
};

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/core/versions.js
const version = {
	major: 4,
	minor: 6,
	patch: 6
};

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/core/schemas.js
const $ZodType = /*@__PURE__*/ $constructor("$ZodType", (inst, def) => {
	var _a;
	inst ?? (inst = {});
	inst._zod.def = def;
	inst._zod.bag = inst._zod.bag || {};
	inst._zod.version = version;
	const defChecks = inst._zod.def.checks;
	const checks = inst._zod.traits.has("$ZodCheck") ? [inst, ...defChecks ?? []] : defChecks?.length ? [...defChecks] : [];
	for (const ch of checks) for (const fn of ch._zod.onattach) fn(inst);
	if (checks.length === 0) {
		(_a = inst._zod).deferred ?? (_a.deferred = []);
		inst._zod.deferred?.push(() => {
			inst._zod.run = inst._zod.parse;
		});
	} else {
		const runChecks = (payload, checks, ctx) => {
			if (payload.memo) return payload;
			let isAborted = aborted(payload);
			let asyncResult;
			for (const ch of checks) {
				if (ch._zod.def.when) {
					if (explicitlyAborted(payload)) continue;
					if (!ch._zod.def.when(payload)) continue;
				} else if (isAborted) continue;
				const currLen = payload.issues.length;
				const _ = ch._zod.check(payload);
				if (_ instanceof Promise && ctx?.async === false) throw new $ZodAsyncError();
				if (asyncResult || _ instanceof Promise) asyncResult = (asyncResult ?? Promise.resolve()).then(async () => {
					await _;
					if (payload.issues.length === currLen) return;
					attachSchema(payload.issues, currLen, inst);
					if (!isAborted) isAborted = aborted(payload, currLen);
				});
				else {
					if (payload.issues.length === currLen) continue;
					attachSchema(payload.issues, currLen, inst);
					if (!isAborted) isAborted = aborted(payload, currLen);
				}
			}
			if (asyncResult) return asyncResult.then(() => {
				return payload;
			});
			return payload;
		};
		const handleCanaryResult = (canary, payload, ctx) => {
			if (aborted(canary)) {
				canary.aborted = true;
				return canary;
			}
			const checkResult = runChecks(payload, checks, ctx);
			if (checkResult instanceof Promise) {
				if (ctx.async === false) throw new $ZodAsyncError();
				return checkResult.then((checkResult) => inst._zod.parse(checkResult, ctx));
			}
			return inst._zod.parse(checkResult, ctx);
		};
		inst._zod.run = (payload, ctx) => {
			if (ctx.skipChecks) return inst._zod.parse(payload, ctx);
			if (ctx.direction === "backward") {
				const canary = inst._zod.parse({
					value: payload.value,
					issues: []
				}, {
					...ctx,
					skipChecks: true
				});
				if (canary instanceof Promise) return canary.then((canary) => {
					return handleCanaryResult(canary, payload, ctx);
				});
				return handleCanaryResult(canary, payload, ctx);
			}
			const result = inst._zod.parse(payload, ctx);
			if (result instanceof Promise) {
				if (ctx.async === false) throw new $ZodAsyncError();
				return result.then((result) => runChecks(result, checks, ctx));
			}
			return runChecks(result, checks, ctx);
		};
	}
}, {
	get "~standard"() {
		return hide(this, "~standard", standardProps(this));
	},
	set "~standard"(value) {
		own(this, "~standard", value);
	}
});
/** The Standard Schema surface for `inst`. Shared so wrappers can extend it without forcing it. */
const toStandardResult = (r, ctx) => r.issues.length ? { issues: r.issues.map((iss) => finalizeIssue(iss, ctx, config())) } : { value: r.value };
async function validateAsync(inst, value) {
	const ctx = { async: true };
	return toStandardResult(await inst._zod.run({
		value,
		issues: []
	}, ctx), ctx);
}
function standardProps(inst) {
	return {
		validate: (value) => {
			const ctx = { async: false };
			try {
				const r = inst._zod.run({
					value,
					issues: []
				}, ctx);
				if (!(r instanceof Promise)) return toStandardResult(r, ctx);
			} catch (_) {}
			return validateAsync(inst, value);
		},
		vendor: "zod",
		version: 1
	};
}
const $ZodString = /*@__PURE__*/ $constructor("$ZodString", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.pattern = def.pattern ?? anyString;
	inst._zod.parse = (payload, _) => {
		if (def.coerce) try {
			payload.value = String(payload.value);
		} catch (_) {}
		if (typeof payload.value === "string") return payload;
		payload.issues.push({
			expected: "string",
			code: "invalid_type",
			input: payload.value,
			inst
		});
		return payload;
	};
});
const $ZodStringFormat = /*@__PURE__*/ $constructor("$ZodStringFormat", (inst, def) => {
	$ZodCheckStringFormat.init(inst, def);
	$ZodString.init(inst, def);
});
const $ZodGUID = /*@__PURE__*/ $constructor("$ZodGUID", (inst, def) => {
	def.pattern ?? (def.pattern = guid);
	$ZodStringFormat.init(inst, def);
});
const $ZodUUID = /*@__PURE__*/ $constructor("$ZodUUID", (inst, def) => {
	if (def.version) {
		const v = {
			v1: 1,
			v2: 2,
			v3: 3,
			v4: 4,
			v5: 5,
			v6: 6,
			v7: 7,
			v8: 8
		}[def.version];
		if (v === void 0) throw new Error(`Invalid UUID version: "${def.version}"`);
		def.pattern ?? (def.pattern = uuid(v));
	} else def.pattern ?? (def.pattern = uuid());
	$ZodStringFormat.init(inst, def);
});
const $ZodEmail = /*@__PURE__*/ $constructor("$ZodEmail", (inst, def) => {
	def.pattern ?? (def.pattern = email);
	$ZodStringFormat.init(inst, def);
});
/** The `://` guard rejected the input before the URL constructor saw it. */
const URL_BAD_FORMAT = 1;
/** The URL parser rejected the input. */
const URL_UNPARSEABLE = 2;
function canParseURL(input) {
	try {
		if (typeof URL !== "undefined" && typeof URL.canParse === "function") return URL.canParse(input);
		new URL(input);
		return true;
	} catch {
		return false;
	}
}
function validateURL(trimmed, def) {
	if (!("normalize" in def) && !("hostname" in def) && !("protocol" in def)) return canParseURL(trimmed) || 2;
	return parseURLObject(trimmed, def);
}
/** Parses a URL while preserving the non-normalizing HTTP guard. */
function parseURLObject(trimmed, def) {
	if (!def.normalize && def.protocol?.source === httpProtocol.source && !/^https?:\/\//i.test(trimmed)) return 1;
	try {
		if (typeof URL !== "undefined") {
			const URLStatic = URL;
			if (typeof URLStatic.parse === "function") return URLStatic.parse(trimmed) ?? 2;
		}
		return new URL(trimmed);
	} catch {
		return 2;
	}
}
const asciiTabOrNewline = /[\t\n\r]/g;
/** The URL parser deletes every ASCII tab, LF and CR from its input before it parses, so `new URL("https://exa\nmple.com")` reports on `example.com`. Applying the same deletion to the returned value closes the half of that divergence which can move the host; the parser's other rewrite, stripping C0 controls at the edges, cannot. */
function stripTabAndNewline(value) {
	return value.replace(asciiTabOrNewline, "");
}
function urlHostnameOk(url, hostname) {
	hostname.lastIndex = 0;
	return hostname.test(url.hostname);
}
function urlProtocolOk(url, protocol) {
	protocol.lastIndex = 0;
	return protocol.test(url.protocol.endsWith(":") ? url.protocol.slice(0, -1) : url.protocol);
}
const $ZodURL = /*@__PURE__*/ $constructor("$ZodURL", (inst, def) => {
	$ZodStringFormat.init(inst, def);
	inst._zod.check = (payload) => {
		try {
			const trimmed = payload.value.trim();
			const url = validateURL(trimmed, def);
			if (url === 1) {
				payload.issues.push({
					code: "invalid_format",
					format: "url",
					note: "Invalid URL format",
					input: payload.value,
					inst,
					continue: !def.abort
				});
				return;
			}
			if (url === 2) {
				payload.issues.push({
					code: "invalid_format",
					format: "url",
					input: payload.value,
					inst,
					continue: !def.abort
				});
				return;
			}
			if (url === true) {
				payload.value = stripTabAndNewline(trimmed);
				return;
			}
			if (def.hostname && !urlHostnameOk(url, def.hostname)) payload.issues.push({
				code: "invalid_format",
				format: "url",
				note: "Invalid hostname",
				pattern: def.hostname.source,
				input: payload.value,
				inst,
				continue: !def.abort
			});
			if (def.protocol && !urlProtocolOk(url, def.protocol)) payload.issues.push({
				code: "invalid_format",
				format: "url",
				note: "Invalid protocol",
				pattern: def.protocol.source,
				input: payload.value,
				inst,
				continue: !def.abort
			});
			payload.value = def.normalize ? url.href : stripTabAndNewline(trimmed);
			return;
		} catch (_) {
			payload.issues.push({
				code: "invalid_format",
				format: "url",
				input: payload.value,
				inst,
				continue: !def.abort
			});
		}
	};
});
const $ZodEmoji = /*@__PURE__*/ $constructor("$ZodEmoji", (inst, def) => {
	def.pattern ?? (def.pattern = emoji());
	$ZodStringFormat.init(inst, def);
});
const $ZodNanoID = /*@__PURE__*/ $constructor("$ZodNanoID", (inst, def) => {
	if (def.length !== void 0 && (!Number.isInteger(def.length) || def.length < 1)) throw new Error(`Invalid nanoid length: ${def.length}`);
	def.pattern ?? (def.pattern = def.length === void 0 ? nanoid : nanoidOfLength(def.length));
	$ZodStringFormat.init(inst, def);
});
/**
* @deprecated CUID v1 is deprecated by its authors due to information leakage
* (timestamps embedded in the id). Use {@link $ZodCUID2} instead.
* See https://github.com/paralleldrive/cuid.
*/
const $ZodCUID = /*@__PURE__*/ $constructor("$ZodCUID", (inst, def) => {
	def.pattern ?? (def.pattern = cuid);
	$ZodStringFormat.init(inst, def);
});
const $ZodCUID2 = /*@__PURE__*/ $constructor("$ZodCUID2", (inst, def) => {
	def.pattern ?? (def.pattern = cuid2);
	$ZodStringFormat.init(inst, def);
});
const $ZodULID = /*@__PURE__*/ $constructor("$ZodULID", (inst, def) => {
	def.pattern ?? (def.pattern = ulid);
	$ZodStringFormat.init(inst, def);
});
const $ZodXID = /*@__PURE__*/ $constructor("$ZodXID", (inst, def) => {
	def.pattern ?? (def.pattern = xid);
	$ZodStringFormat.init(inst, def);
});
const $ZodKSUID = /*@__PURE__*/ $constructor("$ZodKSUID", (inst, def) => {
	def.pattern ?? (def.pattern = ksuid);
	$ZodStringFormat.init(inst, def);
});
const $ZodISODateTime = /*@__PURE__*/ $constructor("$ZodISODateTime", (inst, def) => {
	def.pattern ?? (def.pattern = datetime(def));
	$ZodStringFormat.init(inst, def);
});
const $ZodISODate = /*@__PURE__*/ $constructor("$ZodISODate", (inst, def) => {
	def.pattern ?? (def.pattern = date);
	$ZodStringFormat.init(inst, def);
});
const $ZodISOTime = /*@__PURE__*/ $constructor("$ZodISOTime", (inst, def) => {
	def.pattern ?? (def.pattern = time(def));
	$ZodStringFormat.init(inst, def);
});
const $ZodISODuration = /*@__PURE__*/ $constructor("$ZodISODuration", (inst, def) => {
	def.pattern ?? (def.pattern = duration);
	$ZodStringFormat.init(inst, def);
});
const $ZodIPv4 = /*@__PURE__*/ $constructor("$ZodIPv4", (inst, def) => {
	def.pattern ?? (def.pattern = ipv4);
	$ZodStringFormat.init(inst, def);
});
/** An IPv6 address is written with hex digits, colons and dots, and nothing else. The guard is what makes the check below an IPv6 check: `new URL("http://[...]")` parses an authority, not an address, so `@` and `\` re-delimit it and `"::@1\\"` validates against the host `0.0.0.1`. The URL parser also deletes ASCII tab, LF and CR rather than failing, which is how `"::1\n"` validated as `::1`. */
const ipv6Alphabet = /^[0-9a-fA-F:.]+$/;
function isValidIPv6(value) {
	if (!ipv6Alphabet.test(value)) return false;
	return canParseURL(`http://[${value}]`);
}
const $ZodIPv6 = /*@__PURE__*/ $constructor("$ZodIPv6", (inst, def) => {
	def.pattern ?? (def.pattern = ipv6);
	$ZodStringFormat.init(inst, def);
	inst._zod.check = (payload) => {
		if (!isValidIPv6(payload.value)) payload.issues.push({
			code: "invalid_format",
			format: "ipv6",
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodCIDRv4 = /*@__PURE__*/ $constructor("$ZodCIDRv4", (inst, def) => {
	def.pattern ?? (def.pattern = cidrv4);
	$ZodStringFormat.init(inst, def);
});
function isValidCIDRv6(value) {
	const parts = value.split("/");
	if (parts.length !== 2) return false;
	const [address, prefix] = parts;
	if (!prefix) return false;
	const prefixNum = Number(prefix);
	if (`${prefixNum}` !== prefix) return false;
	if (prefixNum < 0 || prefixNum > 128) return false;
	return isValidIPv6(address);
}
const $ZodCIDRv6 = /*@__PURE__*/ $constructor("$ZodCIDRv6", (inst, def) => {
	def.pattern ?? (def.pattern = cidrv6);
	$ZodStringFormat.init(inst, def);
	inst._zod.check = (payload) => {
		if (!isValidCIDRv6(payload.value)) payload.issues.push({
			code: "invalid_format",
			format: "cidrv6",
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
function isValidBase64(data) {
	if (data === "") return true;
	if (/\s/.test(data)) return false;
	if (data.length % 4 !== 0) return false;
	try {
		atob(data);
		return true;
	} catch {
		return false;
	}
}
const base64Charset = /^[0-9a-zA-Z+/]*={0,2}$/;
const $ZodBase64 = /*@__PURE__*/ $constructor("$ZodBase64", (inst, def) => {
	def.pattern ?? (def.pattern = base64Charset);
	$ZodStringFormat.init(inst, def);
	inst._zod.check = (payload) => {
		if (isValidBase64(payload.value)) return;
		payload.issues.push({
			code: "invalid_format",
			format: "base64",
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const base64urlCharset = /^[A-Za-z0-9_-]*$/;
function isValidBase64URL(data) {
	if (!base64urlCharset.test(data)) return false;
	const base64 = data.replace(/[-_]/g, (c) => c === "-" ? "+" : "/");
	return isValidBase64(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
}
const $ZodBase64URL = /*@__PURE__*/ $constructor("$ZodBase64URL", (inst, def) => {
	def.pattern ?? (def.pattern = base64urlCharset);
	$ZodStringFormat.init(inst, def);
	inst._zod.check = (payload) => {
		if (isValidBase64URL(payload.value)) return;
		payload.issues.push({
			code: "invalid_format",
			format: "base64url",
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodE164 = /*@__PURE__*/ $constructor("$ZodE164", (inst, def) => {
	def.pattern ?? (def.pattern = e164);
	$ZodStringFormat.init(inst, def);
});
function isValidJWT(token, algorithm = null) {
	try {
		const tokensParts = token.split(".");
		if (tokensParts.length !== 3) return false;
		const [header] = tokensParts;
		if (!header) return false;
		const parsedHeader = JSON.parse(atob(header));
		if ("typ" in parsedHeader && parsedHeader?.typ !== "JWT") return false;
		if (!parsedHeader.alg) return false;
		if (algorithm && (!("alg" in parsedHeader) || parsedHeader.alg !== algorithm)) return false;
		return true;
	} catch {
		return false;
	}
}
const $ZodJWT = /*@__PURE__*/ $constructor("$ZodJWT", (inst, def) => {
	$ZodStringFormat.init(inst, def);
	inst._zod.check = (payload) => {
		if (isValidJWT(payload.value, def.alg)) return;
		payload.issues.push({
			code: "invalid_format",
			format: "jwt",
			input: payload.value,
			inst,
			continue: !def.abort
		});
	};
});
const $ZodNumber = /*@__PURE__*/ $constructor("$ZodNumber", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.pattern = number$1;
	inst._zod.parse = (payload, _ctx) => {
		if (def.coerce) try {
			payload.value = Number(payload.value);
		} catch (_) {}
		const input = payload.value;
		if (typeof input === "number" && !Number.isNaN(input) && Number.isFinite(input)) return payload;
		const received = typeof input === "number" ? Number.isNaN(input) ? "NaN" : !Number.isFinite(input) ? String(input) : void 0 : void 0;
		payload.issues.push({
			expected: "number",
			code: "invalid_type",
			input,
			inst,
			...received ? { received } : {}
		});
		return payload;
	};
});
const $ZodNumberFormat = /*@__PURE__*/ $constructor("$ZodNumberFormat", (inst, def) => {
	$ZodCheckNumberFormat.init(inst, def);
	$ZodNumber.init(inst, def);
});
const $ZodBoolean = /*@__PURE__*/ $constructor("$ZodBoolean", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.pattern = boolean$1;
	inst._zod.parse = (payload, _ctx) => {
		if (def.coerce) try {
			payload.value = Boolean(payload.value);
		} catch (_) {}
		const input = payload.value;
		if (typeof input === "boolean") return payload;
		payload.issues.push({
			expected: "boolean",
			code: "invalid_type",
			input,
			inst
		});
		return payload;
	};
});
const $ZodUnknown = /*@__PURE__*/ $constructor("$ZodUnknown", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.parse = (payload) => payload;
});
const $ZodNever = /*@__PURE__*/ $constructor("$ZodNever", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.parse = (payload, _ctx) => {
		payload.issues.push({
			expected: "never",
			code: "invalid_type",
			input: payload.value,
			inst
		});
		return payload;
	};
});
function capSize(inst, size) {
	const caps = sizeCaps(inst._zod.def.checks);
	if (!caps.length) return;
	const cap = Math.min(...caps.map((c) => c[0]));
	const parse = inst._zod.parse;
	inst._zod.parse = (payload, ctx) => {
		const n = size(payload.value);
		if (n > cap && !ctx?.skipChecks && ctx?.direction !== "backward") {
			for (const [max, ch] of sizeCaps(inst._zod.def.checks)) if (n > max && ch._zod.def.when(payload)) {
				const start = payload.issues.length;
				ch._zod.check(payload);
				payload.issues[start].continue = false;
				attachSchema(payload.issues, start, inst);
				return payload;
			}
		}
		return parse(payload, ctx);
	};
}
const arraySize = (input) => Array.isArray(input) ? input.length : -1;
function handleArrayResult(result, final, index) {
	if (result.issues.length) final.issues.push(...prefixIssues(index, result.issues));
	final.value[index] = result.value;
}
const $ZodArray = /*@__PURE__*/ $constructor("$ZodArray", (inst, def) => {
	$ZodType.init(inst, def);
	const memo = globalConfig.memoizer;
	memo?.attach(inst);
	inst._zod.parse = (payload, ctx) => {
		const input = payload.value;
		if (!Array.isArray(input)) {
			payload.issues.push({
				expected: "array",
				code: "invalid_type",
				input,
				inst
			});
			return payload;
		}
		payload.value = memo ? memo.alloc(inst, payload, Array(input.length), ctx) : Array(input.length);
		const proms = [];
		const abortEarly = ctx?.abortEarly;
		for (let i = 0; i < input.length; i++) {
			const item = input[i];
			const result = def.element._zod.run({
				value: item,
				issues: []
			}, ctx);
			if (result instanceof Promise) proms.push(result.then((result) => handleArrayResult(result, payload, i)));
			else {
				handleArrayResult(result, payload, i);
				if (abortEarly && result.issues.length !== 0 && aborted(result)) break;
			}
		}
		if (proms.length) return Promise.all(proms).then(() => payload);
		return payload;
	};
	capSize(inst, arraySize);
});
function handlePropertyResult(result, final, key, input, optin, optout) {
	const isPresent = key in input;
	const isOptionalOut = optout === "optional";
	if (!isPresent && isOptionalOut && optin === "optional") return;
	if (result.issues.length) {
		if (optin !== void 0 && isOptionalOut && !isPresent) return;
		final.issues.push(...prefixIssues(key, result.issues));
	}
	if (!isPresent && optin === void 0) {
		if (!result.issues.length) final.issues.push({
			code: "invalid_type",
			expected: "nonoptional",
			input: void 0,
			path: [key]
		});
		return;
	}
	if (result.value === void 0) {
		if (isPresent || optin === "defaulted" && !isOptionalOut) final.value[key] = void 0;
	} else final.value[key] = result.value;
}
const NO_SYMBOL_KEYS = [];
function normalizeDef(def) {
	const keys = Object.keys(def.shape);
	const ownSymbols = Object.getOwnPropertySymbols(def.shape);
	const symbolKeys = ownSymbols.length ? ownSymbols : NO_SYMBOL_KEYS;
	const allKeys = symbolKeys.length ? [...keys, ...symbolKeys] : keys;
	for (const k of allKeys) if (!def.shape?.[k]?._zod?.traits?.has("$ZodType")) throw new Error(`Invalid element at key "${String(k)}": expected a Zod schema`);
	const okeys = optionalKeys(def.shape);
	return {
		...def,
		allKeys,
		symbolKeys,
		keySet: new Set(keys),
		numKeys: keys.length,
		optionalKeys: new Set(okeys)
	};
}
function handleCatchall(proms, input, payload, ctx, def, inst, abortEarly) {
	const unrecognized = [];
	const keySet = def.keySet;
	const _catchall = def.catchall._zod;
	const t = _catchall.def.type;
	const optin = _catchall.optin;
	const optout = _catchall.optout;
	let seen = 0;
	for (const key in input) {
		if (abortEarly && payload.issues.length !== seen) {
			if (aborted(payload, seen)) break;
			seen = payload.issues.length;
		}
		if (keySet.has(key)) continue;
		if (key === "__proto__") {
			if (t === "never") unrecognized.push(key);
			continue;
		}
		if (t === "never") {
			unrecognized.push(key);
			continue;
		}
		const r = _catchall.run({
			value: input[key],
			issues: []
		}, ctx);
		if (r instanceof Promise) proms.push(r.then((r) => handlePropertyResult(r, payload, key, input, optin, optout)));
		else handlePropertyResult(r, payload, key, input, optin, optout);
	}
	if (unrecognized.length) payload.issues.push({
		code: "unrecognized_keys",
		keys: unrecognized,
		input,
		inst,
		continue: true
	});
	if (!proms.length) return payload;
	return Promise.all(proms).then(() => {
		return payload;
	});
}
const $ZodObject = /*@__PURE__*/ $constructor("$ZodObject", (inst, def) => {
	$ZodType.init(inst, def);
	const desc = Object.getOwnPropertyDescriptor(def, "shape");
	const sh = desc?.get ? desc.get.raw : def.shape ?? {};
	if (sh) {
		const get = () => {
			const newSh = { ...sh };
			Object.defineProperty(def, "shape", { value: newSh });
			get.raw = newSh;
			return newSh;
		};
		get.raw = sh;
		Object.defineProperty(def, "shape", { get });
	}
	const _normalized = cached(() => normalizeDef(def));
	defineLazyInternal(inst, "propValues", (zod) => {
		const shape = zod.def.shape;
		const propValues = {};
		for (const key in shape) {
			const field = shape[key]._zod;
			if (field.values) {
				if (!Object.prototype.hasOwnProperty.call(propValues, key)) assignProp(propValues, key, /* @__PURE__ */ new Set());
				for (const v of field.values) propValues[key].add(v);
				if (field.optin !== void 0) propValues[key].add(void 0);
			}
		}
		return propValues;
	});
	const isObject$1 = isObject;
	const catchall = def.catchall;
	let value;
	const memo = globalConfig.memoizer;
	memo?.attach(inst);
	inst._zod.parse = (payload, ctx) => {
		value ?? (value = _normalized.value);
		const input = payload.value;
		if (!isObject$1(input)) {
			payload.issues.push({
				expected: "object",
				code: "invalid_type",
				input,
				inst
			});
			return payload;
		}
		payload.value = memo ? memo.alloc(inst, payload, {}, ctx) : {};
		const proms = [];
		const shape = value.shape;
		const abortEarly = ctx?.abortEarly;
		let seen = payload.issues.length;
		for (const key of value.allKeys) {
			if (abortEarly && payload.issues.length !== seen) {
				if (aborted(payload, seen)) break;
				seen = payload.issues.length;
			}
			if (key === "__proto__") continue;
			const el = shape[key];
			const optin = el._zod.optin;
			const optout = el._zod.optout;
			const r = el._zod.run({
				value: input[key],
				issues: []
			}, ctx);
			if (r instanceof Promise) proms.push(r.then((r) => handlePropertyResult(r, payload, key, input, optin, optout)));
			else handlePropertyResult(r, payload, key, input, optin, optout);
		}
		if (!catchall) return proms.length ? Promise.all(proms).then(() => payload) : payload;
		return handleCatchall(proms, input, payload, ctx, _normalized.value, inst, abortEarly === true);
	};
});
const $ZodObjectJIT = /*@__PURE__*/ $constructor("$ZodObjectJIT", (inst, def) => {
	$ZodObject.init(inst, def);
	const superParse = inst._zod.parse;
	const _normalized = cached(() => normalizeDef(def));
	const memo = globalConfig.memoizer;
	const generateFastpass = (shape) => {
		const normalized = _normalized.value;
		const syms = normalized.symbolKeys;
		const doc = new Doc(["payload", "ctx"], {
			shape,
			inst,
			memo,
			syms
		});
		const parseStr = (k) => `shape[${k}]._zod.run({ value: input[${k}], issues: [] }, ctx)`;
		const prefixStr = (id, k) => `
          let ${id}_ab = false;
          for (let i = 0; i < ${id}.issues.length; i++) {
            const iss = ${id}.issues[i];
            iss.path = iss.path ? [${k}, ...iss.path] : [${k}];
            payload.issues.push(iss);
            if (iss.continue !== true) ${id}_ab = true;
          }
          if (${id}_ab && ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }`;
		doc.write(`const input = payload.value;`);
		const ids = Object.create(null);
		let counter = 0;
		for (const key of normalized.allKeys) ids[key] = `key_${counter++}`;
		doc.write(memo ? `const newResult = memo.alloc(inst, payload, {}, ctx);` : `const newResult = {};`);
		for (const key of normalized.allKeys) {
			if (key === "__proto__") continue;
			const id = ids[key];
			const k = typeof key === "symbol" ? `syms[${syms.indexOf(key)}]` : esc(key);
			const isPresent = `${k} in input`;
			const schema = shape[key];
			const optin = schema?._zod?.optin;
			const isOptionalIn = optin !== void 0;
			const isOptionalOut = schema?._zod?.optout === "optional";
			doc.write(`const ${id} = ${parseStr(k)};`);
			if (isOptionalIn && isOptionalOut) {
				const assign = optin === "optional" ? `${id}_present` : `${id}.value !== undefined || ${id}_present`;
				doc.write(`
        const ${id}_present = ${isPresent};
        if (!${id}.issues.length || ${id}_present) {
          if (${id}.issues.length) {${prefixStr(id, k)}
          }

          if (${assign}) {
            newResult[${k}] = ${id}.value;
          }
        }

      `);
			} else if (!isOptionalIn) doc.write(`
        const ${id}_present = ${isPresent};
        if (${id}.issues.length) {${prefixStr(id, k)}
        }
        if (!${id}_present && !${id}.issues.length) {
          payload.issues.push({
            code: "invalid_type",
            expected: "nonoptional",
            input: undefined,
            path: [${k}]
          });
          if (ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }
        }

        if (${id}_present) {
          newResult[${k}] = ${id}.value;
        }

      `);
			else {
				doc.write(`
        if (${id}.issues.length) {${prefixStr(id, k)}
        }
      `);
				if (optin === "defaulted") doc.write(`newResult[${k}] = ${id}.value;`);
				else doc.write(`
        if (${id}.value !== undefined || ${isPresent}) {
          newResult[${k}] = ${id}.value;
        }
      `);
			}
		}
		doc.write(`payload.value = newResult;`);
		doc.write(`return payload;`);
		return doc.compile();
	};
	let fastpass;
	const isObject$2 = isObject;
	const jit = !globalConfig.jitless;
	const allowsEval$1 = allowsEval;
	const fastEnabled = jit && allowsEval$1.value;
	const catchall = def.catchall;
	let value;
	inst._zod.parse = (payload, ctx) => {
		value ?? (value = _normalized.value);
		const input = payload.value;
		if (!isObject$2(input)) {
			payload.issues.push({
				expected: "object",
				code: "invalid_type",
				input,
				inst
			});
			return payload;
		}
		if (jit && fastEnabled && ctx?.async === false && ctx.jitless !== true) {
			if (!fastpass) fastpass = generateFastpass(def.shape);
			payload = fastpass(payload, ctx);
			if (!catchall) return payload;
			return handleCatchall([], input, payload, ctx, value, inst, ctx?.abortEarly === true);
		}
		return superParse(payload, ctx);
	};
});
function handleUnionResults(results, final, inst, ctx) {
	for (const result of results) if (result.issues.length === 0) {
		final.value = result.value;
		return final;
	}
	const nonaborted = results.filter((r) => !aborted(r));
	if (nonaborted.length === 1) {
		final.value = nonaborted[0].value;
		return nonaborted[0];
	}
	final.issues.push({
		code: "invalid_union",
		input: final.value,
		inst,
		errors: results.map((result) => result.issues.map((iss) => finalizeIssue(iss, ctx, config())))
	});
	return final;
}
const $ZodUnion = /*@__PURE__*/ $constructor("$ZodUnion", (inst, def) => {
	$ZodType.init(inst, def);
	defineLazyInternal(inst, "optin", (zod) => zod.def.options.some((o) => o._zod.optin === "defaulted") ? "defaulted" : zod.def.options.some((o) => o._zod.optin !== void 0) ? "optional" : void 0);
	defineLazyInternal(inst, "optout", (zod) => zod.def.options.some((o) => o._zod.optout === "optional") ? "optional" : void 0);
	defineLazyInternal(inst, "values", (zod) => {
		if (zod.def.options.every((o) => o._zod.values)) return new Set(zod.def.options.flatMap((option) => Array.from(option._zod.values)));
	});
	defineLazyInternal(inst, "pattern", (zod) => {
		if (zod.def.options.every((o) => o._zod.pattern)) {
			const patterns = zod.def.options.map((o) => o._zod.pattern);
			return new RegExp(`^(${patterns.map((p) => cleanRegex(p.source)).join("|")})$`);
		}
	});
	const first = def.options.length === 1 ? def.options[0]._zod.run : null;
	inst._zod.parse = (payload, ctx) => {
		if (first) return first(payload, ctx);
		let async = false;
		const results = [];
		for (const option of def.options) {
			const result = option._zod.run({
				value: payload.value,
				issues: []
			}, ctx);
			if (result instanceof Promise) {
				results.push(result);
				async = true;
			} else {
				if (result.issues.length === 0) return result;
				results.push(result);
			}
		}
		if (!async) return handleUnionResults(results, payload, inst, ctx);
		return Promise.all(results).then((results) => {
			return handleUnionResults(results, payload, inst, ctx);
		});
	};
});
const $ZodIntersection = /*@__PURE__*/ $constructor("$ZodIntersection", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.parse = (payload, ctx) => {
		const input = payload.value;
		const left = def.left._zod.run({
			value: input,
			issues: []
		}, ctx);
		const right = def.right._zod.run({
			value: input,
			issues: []
		}, ctx);
		if (left instanceof Promise || right instanceof Promise) return Promise.all([left, right]).then(([left, right]) => {
			return handleIntersectionResults(payload, left, right);
		});
		return handleIntersectionResults(payload, left, right);
	};
});
function mergeValues(a, b) {
	if (a === b) return {
		valid: true,
		data: a
	};
	if (a instanceof Date && b instanceof Date && +a === +b) return {
		valid: true,
		data: a
	};
	if (isPlainObject(a) && isPlainObject(b)) {
		const bKeys = Object.keys(b);
		const sharedKeys = Object.keys(a).filter((key) => bKeys.indexOf(key) !== -1);
		const newObj = {
			...a,
			...b
		};
		if (Object.prototype.hasOwnProperty.call(newObj, "__proto__")) delete newObj.__proto__;
		for (const key of sharedKeys) {
			if (key === "__proto__") continue;
			const sharedValue = mergeValues(a[key], b[key]);
			if (!sharedValue.valid) return {
				valid: false,
				mergeErrorPath: [key, ...sharedValue.mergeErrorPath]
			};
			newObj[key] = sharedValue.data;
		}
		return {
			valid: true,
			data: newObj
		};
	}
	if (Array.isArray(a) && Array.isArray(b)) {
		if (a.length !== b.length) return {
			valid: false,
			mergeErrorPath: []
		};
		const newArray = [];
		for (let index = 0; index < a.length; index++) {
			const itemA = a[index];
			const itemB = b[index];
			const sharedValue = mergeValues(itemA, itemB);
			if (!sharedValue.valid) return {
				valid: false,
				mergeErrorPath: [index, ...sharedValue.mergeErrorPath]
			};
			newArray.push(sharedValue.data);
		}
		return {
			valid: true,
			data: newArray
		};
	}
	return {
		valid: false,
		mergeErrorPath: []
	};
}
function handleIntersectionResults(result, left, right) {
	const unrecKeys = /* @__PURE__ */ new Map();
	let unrecIssue;
	const keyIssues = /* @__PURE__ */ new Map();
	const collect = (iss, side) => {
		let keys;
		if (iss.code === "unrecognized_keys" && !iss.path?.length) {
			unrecIssue ?? (unrecIssue = iss);
			keys = iss.keys;
		} else if (iss.code === "invalid_key" && iss.origin === "record" && iss.path?.length === 1) {
			const k = String(iss.path[0]);
			if (!keyIssues.has(k)) keyIssues.set(k, iss);
			keys = [k];
		} else return false;
		for (const k of keys) {
			if (!unrecKeys.has(k)) unrecKeys.set(k, {});
			unrecKeys.get(k)[side] = true;
		}
		return true;
	};
	for (const iss of left.issues) if (!collect(iss, "l")) result.issues.push(iss);
	for (const iss of right.issues) if (!collect(iss, "r")) result.issues.push(iss);
	const bothKeys = [...unrecKeys].filter(([, f]) => f.l && f.r).map(([k]) => k);
	if (bothKeys.length) {
		const aggregated = unrecIssue ? bothKeys.filter((k) => unrecIssue.keys.includes(k)) : [];
		if (aggregated.length) result.issues.push({
			...unrecIssue,
			keys: aggregated
		});
		for (const k of bothKeys) if (!aggregated.includes(k) && keyIssues.has(k)) result.issues.push(keyIssues.get(k));
	}
	const merged = mergeValues(left.value, right.value);
	if (!merged.valid) {
		if (aborted(result)) return result;
		throw new Error(`Unmergable intersection. Error path: ${JSON.stringify(merged.mergeErrorPath)}`);
	}
	result.value = merged.data;
	return result;
}
const $ZodEnum = /*@__PURE__*/ $constructor("$ZodEnum", (inst, def) => {
	$ZodType.init(inst, def);
	const values = getEnumValues(def.entries);
	const valuesSet = new Set(values);
	inst._zod.values = valuesSet;
	defineLazyInternal(inst, "pattern", (zod) => {
		const patternValues = getEnumValues(zod.def.entries).filter((k) => propertyKeyTypes.has(typeof k));
		return new RegExp(patternValues.length ? `^(${patternValues.map((o) => escapeRegex(o.toString())).join("|")})$` : "^[^\\s\\S]$");
	});
	inst._zod.parse = (payload, _ctx) => {
		const input = payload.value;
		if (valuesSet.has(input)) return payload;
		payload.issues.push({
			code: "invalid_value",
			values,
			input,
			inst
		});
		return payload;
	};
});
const $ZodTransform = /*@__PURE__*/ $constructor("$ZodTransform", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.optin = "optional";
	globalConfig.memoizer?.guard(inst);
	inst._zod.parse = (payload, ctx) => {
		if (ctx.direction === "backward") throw new $ZodEncodeError(inst.constructor.name);
		const _out = def.transform(payload.value, payload);
		if (ctx.async) return (_out instanceof Promise ? _out : Promise.resolve(_out)).then((output) => {
			payload.value = output;
			return payload;
		});
		if (_out instanceof Promise) throw new $ZodAsyncError();
		payload.value = _out;
		return payload;
	};
});
function handleOptionalResult(payload, result) {
	payload.value = result.issues.length ? void 0 : result.value;
	return payload;
}
const $ZodOptional = /*@__PURE__*/ $constructor("$ZodOptional", (inst, def) => {
	$ZodType.init(inst, def);
	defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional");
	inst._zod.optout = "optional";
	defineLazyInternal(inst, "values", (zod) => {
		const values = zod.def.innerType._zod.values;
		return values ? /* @__PURE__ */ new Set([...values, void 0]) : void 0;
	});
	defineLazyInternal(inst, "pattern", (zod) => {
		const pattern = zod.def.innerType._zod.pattern;
		return pattern ? new RegExp(`^(${cleanRegex(pattern.source)})?$`) : void 0;
	});
	inst._zod.parse = (payload, ctx) => {
		if (payload.value === void 0) {
			if (def.innerType._zod.optin !== "defaulted") return payload;
			const result = def.innerType._zod.run({
				value: payload.value,
				issues: []
			}, ctx);
			if (result instanceof Promise) return result.then((result) => handleOptionalResult(payload, result));
			return handleOptionalResult(payload, result);
		}
		return def.innerType._zod.run(payload, ctx);
	};
});
const $ZodExactOptional = /*@__PURE__*/ $constructor("$ZodExactOptional", (inst, def) => {
	$ZodOptional.init(inst, def);
	defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
	defineLazyInternal(inst, "pattern", (zod) => zod.def.innerType._zod.pattern);
	inst._zod.parse = (payload, ctx) => {
		return def.innerType._zod.run(payload, ctx);
	};
});
const $ZodNullable = /*@__PURE__*/ $constructor("$ZodNullable", (inst, def) => {
	$ZodType.init(inst, def);
	defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin);
	defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
	defineLazyInternal(inst, "pattern", (zod) => {
		const pattern = zod.def.innerType._zod.pattern;
		return pattern ? new RegExp(`^(${cleanRegex(pattern.source)}|null)$`) : void 0;
	});
	defineLazyInternal(inst, "values", (zod) => {
		return zod.def.innerType._zod.values ? /* @__PURE__ */ new Set([...zod.def.innerType._zod.values, null]) : void 0;
	});
	inst._zod.parse = (payload, ctx) => {
		if (payload.value === null) return payload;
		return def.innerType._zod.run(payload, ctx);
	};
});
const $ZodDefault = /*@__PURE__*/ $constructor("$ZodDefault", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.optin = "defaulted";
	defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
	inst._zod.parse = (payload, ctx) => {
		if (ctx.direction === "backward") return def.innerType._zod.run(payload, ctx);
		if (payload.value === void 0) {
			payload.value = def.defaultValue;
			/**
			* $ZodDefault returns the default value immediately in forward direction.
			* It doesn't pass the default value into the validator ("prefault"). There's no reason to pass the default value through validation. The validity of the default is enforced by TypeScript statically. Otherwise, it's the responsibility of the user to ensure the default is valid. In the case of pipes with divergent in/out types, you can specify the default on the `in` schema of your ZodPipe to set a "prefault" for the pipe.   */
			return payload;
		}
		const result = def.innerType._zod.run(payload, ctx);
		if (result instanceof Promise) return result.then((result) => handleDefaultResult(result, def));
		return handleDefaultResult(result, def);
	};
});
function handleDefaultResult(payload, def) {
	if (payload.value === void 0) payload.value = def.defaultValue;
	return payload;
}
const $ZodPrefault = /*@__PURE__*/ $constructor("$ZodPrefault", (inst, def) => {
	$ZodType.init(inst, def);
	inst._zod.optin = "defaulted";
	defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
	inst._zod.parse = (payload, ctx) => {
		if (ctx.direction === "backward") return def.innerType._zod.run(payload, ctx);
		if (payload.value === void 0) payload.value = def.defaultValue;
		return def.innerType._zod.run(payload, ctx);
	};
});
const $ZodNonOptional = /*@__PURE__*/ $constructor("$ZodNonOptional", (inst, def) => {
	$ZodType.init(inst, def);
	defineLazyInternal(inst, "values", (zod) => {
		const v = zod.def.innerType._zod.values;
		return v ? new Set([...v].filter((x) => x !== void 0)) : void 0;
	});
	inst._zod.parse = (payload, ctx) => {
		const result = def.innerType._zod.run(payload, ctx);
		if (result instanceof Promise) return result.then((result) => handleNonOptionalResult(result, inst));
		return handleNonOptionalResult(result, inst);
	};
});
function handleNonOptionalResult(payload, inst) {
	if (!payload.issues.length && payload.value === void 0) payload.issues.push({
		code: "invalid_type",
		expected: "nonoptional",
		input: payload.value,
		inst
	});
	return payload;
}
function handleCatchResult(payload, result, def, ctx) {
	if (!result.issues.length) {
		payload.value = result.value;
		if (result.memo) payload.memo = true;
		return payload;
	}
	payload.value = def.catchValue({
		...result,
		value: payload.value,
		error: { issues: result.issues.map((iss) => finalizeIssue(iss, ctx, config())) },
		input: payload.value
	});
	return payload;
}
const $ZodCatch = /*@__PURE__*/ $constructor("$ZodCatch", (inst, def) => {
	$ZodType.init(inst, def);
	defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional");
	defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
	defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
	inst._zod.parse = (payload, ctx) => {
		if (ctx.direction === "backward") return def.innerType._zod.run(payload, ctx);
		const result = def.innerType._zod.run({
			value: payload.value,
			issues: []
		}, ctx);
		if (result instanceof Promise) return result.then((result) => handleCatchResult(payload, result, def, ctx));
		return handleCatchResult(payload, result, def, ctx);
	};
});
const $ZodPipe = /*@__PURE__*/ $constructor("$ZodPipe", (inst, def) => {
	$ZodType.init(inst, def);
	defineLazyInternal(inst, "values", (zod) => zod.def.in._zod.values);
	defineLazyInternal(inst, "optin", (zod) => zod.def.in._zod.optin);
	defineLazyInternal(inst, "optout", (zod) => zod.def.out._zod.optout);
	defineLazyInternal(inst, "propValues", (zod) => zod.def.in._zod.propValues);
	inst._zod.parse = (payload, ctx) => {
		if (ctx.direction === "backward") {
			const right = def.out._zod.run(payload, ctx);
			if (right instanceof Promise) return right.then((right) => handlePipeResult(right, def.in, ctx));
			return handlePipeResult(right, def.in, ctx);
		}
		const left = def.in._zod.run(payload, ctx);
		if (left instanceof Promise) return left.then((left) => handlePipeResult(left, def.out, ctx));
		return handlePipeResult(left, def.out, ctx);
	};
});
function handlePipeResult(left, next, ctx) {
	if (left.issues.some((iss) => iss.code !== "unrecognized_keys")) {
		left.aborted = true;
		return left;
	}
	return next._zod.run({
		value: left.value,
		issues: left.issues
	}, ctx);
}
const $ZodReadonly = /*@__PURE__*/ $constructor("$ZodReadonly", (inst, def) => {
	$ZodType.init(inst, def);
	defineLazyInternal(inst, "propValues", (zod) => zod.def.innerType._zod.propValues);
	defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
	defineLazyInternal(inst, "optin", (zod) => zod.def.innerType?._zod?.optin);
	defineLazyInternal(inst, "optout", (zod) => zod.def.innerType?._zod?.optout);
	inst._zod.parse = (payload, ctx) => {
		if (ctx.direction === "backward") return def.innerType._zod.run(payload, ctx);
		const result = def.innerType._zod.run(payload, ctx);
		if (result instanceof Promise) return result.then(handleReadonlyResult);
		return handleReadonlyResult(result);
	};
});
function handleReadonlyResult(payload) {
	if (!payload.memo) payload.value = Object.freeze(payload.value);
	return payload;
}
const $ZodCustom = /*@__PURE__*/ $constructor("$ZodCustom", (inst, def) => {
	$ZodCheck.init(inst, def);
	$ZodType.init(inst, def);
	inst._zod.parse = (payload, _) => {
		return payload;
	};
	inst._zod.check = (payload) => {
		const input = payload.value;
		const r = def.fn(input);
		if (r instanceof Promise) return r.then((r) => handleRefineResult(r, payload, input, inst));
		handleRefineResult(r, payload, input, inst);
	};
});
function handleRefineResult(result, payload, input, inst) {
	if (!result) {
		const _iss = {
			code: "custom",
			input,
			inst,
			path: [...inst._zod.def.path ?? []],
			continue: !inst._zod.def.abort
		};
		if (inst._zod.def.params) _iss.params = inst._zod.def.params;
		payload.issues.push(issue(_iss));
	}
}

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/core/memoizer.js
var $ZodCyclicError = class extends Error {
	constructor() {
		super(`Cannot parse a reference cycle that closes through a transform`);
		this.name = "ZodCyclicError";
	}
};
/** Keyed off the context object every schema in one parse call already shares. */
const STATE = "~memo";
const NO_ISSUES = [];
function isRef(value) {
	return value !== null && typeof value === "object";
}
function cloneIssues(issues) {
	return issues.map((iss) => iss.path ? {
		...iss,
		path: iss.path.slice()
	} : { ...iss });
}
const recursive = /*@__PURE__*/ new WeakMap();
/** What the walk established, in order of certainty: ordered so the strongest answer among children wins. */
const NONE = 0;
const ASSUMED = 1;
const PROVEN = 2;
/** Whether this schema's subtree contains a cycle, so one parse can re-enter it. */
function isRecursive(inst, stack, resolve) {
	const cached = recursive.get(inst);
	if (cached !== void 0) return cached ? PROVEN : NONE;
	if (stack.has(inst)) return PROVEN;
	stack.add(inst);
	let result = NONE;
	const check = (child) => {
		if (result !== PROVEN && child?._zod) {
			const answer = isRecursive(child, stack, resolve);
			if (answer > result) result = answer;
		}
	};
	const shape = (sh, spread) => {
		let answer = NONE;
		for (const key of Reflect.ownKeys(sh)) {
			const desc = Object.getOwnPropertyDescriptor(sh, key);
			if (spread && !desc.enumerable) continue;
			const child = desc.get ? ASSUMED : desc.value?._zod ? isRecursive(desc.value, stack, resolve) : NONE;
			if (child > answer) answer = child;
		}
		return answer;
	};
	const merge = (answer) => {
		if (answer > result) result = answer;
	};
	const def = inst._zod.def;
	switch (def.type) {
		case "object": {
			const raw = rawShape(def);
			merge(raw ? shape(raw, true) : ASSUMED);
			check(def.catchall);
			break;
		}
		case "array":
			check(def.element);
			break;
		case "tuple":
			for (const el of def.items) check(el);
			check(def.rest);
			break;
		case "record":
		case "map":
			check(def.keyType);
			check(def.valueType);
			break;
		case "set":
			check(def.valueType);
			break;
		case "union":
			for (const el of def.options) check(el);
			break;
		case "intersection":
			check(def.left);
			check(def.right);
			break;
		case "optional":
		case "nullable":
		case "default":
		case "prefault":
		case "catch":
		case "readonly":
		case "nonoptional":
		case "promise":
		case "success":
			check(def.innerType);
			break;
		case "pipe":
			check(def.in);
			check(def.out);
			break;
		case "function":
			check(def.input);
			check(def.output);
			break;
		case "lazy": {
			const inner = def._cachedInner ?? (resolve ? inst._zod.innerType : void 0);
			merge(inner ? isRecursive(inner, stack, false) : ASSUMED);
			break;
		}
		case "template_literal":
		case "string":
		case "number":
		case "int":
		case "boolean":
		case "bigint":
		case "symbol":
		case "undefined":
		case "null":
		case "void":
		case "never":
		case "any":
		case "unknown":
		case "date":
		case "nan":
		case "enum":
		case "literal":
		case "file":
		case "transform":
		case "custom": break;
		default: for (const key in def) {
			const desc = Object.getOwnPropertyDescriptor(def, key);
			if (!desc || desc.get) continue;
			const value = desc.value;
			if (!value || typeof value !== "object") continue;
			if (value._zod) check(value);
			else if (Array.isArray(value)) for (const el of value) check(el);
		}
	}
	stack.delete(inst);
	return settle(inst, result);
}
/** An assumed answer must not outlive the resolution that settles it, so only a certain one is cached. */
function settle(inst, answer) {
	if (answer !== ASSUMED) recursive.set(inst, answer === PROVEN);
	return answer;
}
function bucketFor(state, inst) {
	let bucket = state.buckets.get(inst);
	if (!bucket) {
		bucket = /* @__PURE__ */ new WeakMap();
		state.buckets.set(inst, bucket);
	}
	return bucket;
}
let handoff;
const open = [];
const memo = {
	alloc(_inst, payload, empty) {
		const bucket = handoff;
		if (!bucket) return empty;
		handoff = void 0;
		const entry = {
			value: empty,
			issues: null
		};
		bucket.set(payload.value, entry);
		open.push(entry);
		return empty;
	},
	guard(inst) {
		var _a;
		(_a = inst._zod).deferred ?? (_a.deferred = []);
		inst._zod.deferred.push(() => {
			const base = inst._zod.parse;
			const wrapped = (payload, ctx) => {
				if (ctx.direction !== "backward" && isBackEdge(ctx, payload.value)) throw new $ZodCyclicError();
				return base(payload, ctx);
			};
			inst._zod.parse = wrapped;
			if (inst._zod.run === base) inst._zod.run = wrapped;
		});
	},
	attach(inst) {
		var _a;
		let isRecursiveInst;
		let rechecked = false;
		let lastCtx;
		let lastBucket;
		(_a = inst._zod).deferred ?? (_a.deferred = []);
		inst._zod.deferred.push(() => {
			const base = inst._zod.parse;
			const wrapped = (payload, ctx) => {
				if (isRecursiveInst === void 0) {
					const walked = isRecursive(inst, /* @__PURE__ */ new Set(), false);
					if (walked === NONE) {
						inst._zod.parse = base;
						if (inst._zod.run === wrapped) inst._zod.run = base;
						return base(payload, ctx);
					}
					if (walked === PROVEN || rechecked) isRecursiveInst = true;
					else rechecked = true;
				}
				const input = payload.value;
				if (!isRef(input)) return base(payload, ctx);
				let state = ctx[STATE];
				if (!state) {
					state = {
						buckets: /* @__PURE__ */ new WeakMap(),
						backEdges: void 0
					};
					ctx[STATE] = state;
				}
				let bucket;
				if (lastCtx === ctx) bucket = lastBucket;
				else {
					bucket = bucketFor(state, inst);
					lastCtx = ctx;
					lastBucket = bucket;
				}
				const hit = bucket.get(input);
				if (hit) {
					payload.value = hit.value;
					if (hit.issues) {
						if (hit.issues.length) payload.issues.push(...cloneIssues(hit.issues));
					} else {
						payload.memo = true;
						state.backEdges ?? (state.backEdges = /* @__PURE__ */ new WeakSet());
						state.backEdges.add(hit.value);
					}
					return payload;
				}
				handoff = bucket;
				const depth = open.length;
				const result = base(payload, ctx);
				handoff = void 0;
				const entry = open.length > depth ? open.pop() : void 0;
				if (result instanceof Promise) return result.then((r) => {
					if (entry) entry.issues = r.issues.length ? cloneIssues(r.issues) : NO_ISSUES;
					return r;
				});
				if (entry) entry.issues = result.issues.length ? cloneIssues(result.issues) : NO_ISSUES;
				return result;
			};
			inst._zod.parse = wrapped;
			if (inst._zod.run === base) inst._zod.run = wrapped;
		});
	}
};
/** The memoizer that gives containers cycle support. `zod` installs it by default; `zod/mini` opts in with `config({ memoizer: memoizer() })`. */
function memoizer() {
	return memo;
}
/** Whether this value is a node a back-edge resolved to before it finished. */
function isBackEdge(ctx, value) {
	const backEdges = ctx[STATE]?.backEdges;
	return backEdges !== void 0 && isRef(value) && backEdges.has(value);
}

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/locales/en.js
const error = () => {
	const Sizable = {
		string: {
			unit: "characters",
			verb: "to have"
		},
		file: {
			unit: "bytes",
			verb: "to have"
		},
		array: {
			unit: "items",
			verb: "to have"
		},
		set: {
			unit: "items",
			verb: "to have"
		},
		map: {
			unit: "entries",
			verb: "to have"
		}
	};
	function getSizing(origin) {
		return Sizable[origin] ?? null;
	}
	const FormatDictionary = {
		regex: "input",
		email: "email address",
		url: "URL",
		emoji: "emoji",
		uuid: "UUID",
		uuidv4: "UUIDv4",
		uuidv6: "UUIDv6",
		nanoid: "nanoid",
		guid: "GUID",
		cuid: "cuid",
		cuid2: "cuid2",
		ulid: "ULID",
		xid: "XID",
		ksuid: "KSUID",
		datetime: "ISO datetime",
		date: "ISO date",
		time: "ISO time",
		duration: "ISO duration",
		ipv4: "IPv4 address",
		ipv6: "IPv6 address",
		mac: "MAC address",
		cidrv4: "IPv4 range",
		cidrv6: "IPv6 range",
		base64: "base64-encoded string",
		base64url: "base64url-encoded string",
		json_string: "JSON string",
		e164: "E.164 number",
		currency_code: "currency code",
		credit_card: "credit card number",
		iban: "IBAN",
		jwt: "JWT",
		template_literal: "input"
	};
	const TypeDictionary = { nan: "NaN" };
	function getTypeName(type, input) {
		if (type === "number" && typeof input === "number" && !Number.isFinite(input)) return String(input);
		return TypeDictionary[type] ?? type;
	}
	return (issue) => {
		switch (issue.code) {
			case "invalid_type": return `Invalid input: expected ${getTypeName(issue.expected)}, received ${getTypeName(parsedType(issue.input), issue.input)}`;
			case "invalid_value":
				if (issue.values.length === 1) return `Invalid input: expected ${stringifyPrimitive(issue.values[0])}`;
				return `Invalid option: expected one of ${joinValues(issue.values, "|")}`;
			case "too_big": {
				const adj = issue.exact ? "exactly " : issue.inclusive ? "<=" : "<";
				const sizing = getSizing(issue.origin);
				if (sizing) return `Too big: expected ${issue.origin ?? "value"} to have ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elements"}`;
				return `Too big: expected ${issue.origin ?? "value"} to be ${adj}${issue.maximum.toString()}`;
			}
			case "too_small": {
				const adj = issue.exact ? "exactly " : issue.inclusive ? ">=" : ">";
				const sizing = getSizing(issue.origin);
				if (sizing) return `Too small: expected ${issue.origin} to have ${adj}${issue.minimum.toString()} ${sizing.unit}`;
				return `Too small: expected ${issue.origin} to be ${adj}${issue.minimum.toString()}`;
			}
			case "invalid_format": {
				const _issue = issue;
				if (_issue.format === "starts_with") return `Invalid string: must start with "${_issue.prefix}"`;
				if (_issue.format === "ends_with") return `Invalid string: must end with "${_issue.suffix}"`;
				if (_issue.format === "includes") return `Invalid string: must include "${_issue.includes}"`;
				if (_issue.format === "regex") return `Invalid string: must match pattern ${_issue.pattern}`;
				return `Invalid ${FormatDictionary[_issue.format] ?? issue.format}`;
			}
			case "not_multiple_of": return `Invalid number: must be a multiple of ${issue.divisor}`;
			case "unrecognized_keys": return `Unrecognized key${issue.keys.length > 1 ? "s" : ""}: ${joinValues(issue.keys, ", ")}`;
			case "invalid_key": return `Invalid key in ${issue.origin}`;
			case "invalid_union":
				if (issue.options && Array.isArray(issue.options) && issue.options.length > 0) return `Invalid discriminator value. Expected ${issue.options.map((o) => `'${o}'`).join(" | ")}`;
				if (issue.inclusive === false) return "Invalid input: more than one option matched";
				return "Invalid input";
			case "invalid_element": return `Invalid value in ${issue.origin}`;
			default: return `Invalid input`;
		}
	};
};
function en_default() {
	return { localeError: error() };
}

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/core/registries.js
var _a;
var $ZodRegistry = class {
	constructor() {
		this._map = /* @__PURE__ */ new WeakMap();
		this._idmap = /* @__PURE__ */ new Map();
	}
	add(schema, ..._meta) {
		const meta = _meta[0];
		this._map.set(schema, meta);
		if (meta && typeof meta === "object" && "id" in meta) this._idmap.set(meta.id, schema);
		return this;
	}
	clear() {
		this._map = /* @__PURE__ */ new WeakMap();
		this._idmap = /* @__PURE__ */ new Map();
		return this;
	}
	remove(schema) {
		const meta = this._map.get(schema);
		if (meta && typeof meta === "object" && "id" in meta) this._idmap.delete(meta.id);
		this._map.delete(schema);
		return this;
	}
	get(schema) {
		const p = schema._zod.parent;
		if (p) {
			const pm = { ...this.get(p) ?? {} };
			delete pm.id;
			const f = {
				...pm,
				...this._map.get(schema)
			};
			return Object.keys(f).length ? f : void 0;
		}
		return this._map.get(schema);
	}
	has(schema) {
		return this._map.has(schema);
	}
};
function registry() {
	return new $ZodRegistry();
}
(_a = globalThis).__zod_globalRegistry ?? (_a.__zod_globalRegistry = registry());
const globalRegistry = globalThis.__zod_globalRegistry;

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/core/api.js
function snapshotChecks(def) {
	if (def.checks) def.checks = [...def.checks];
	return def;
}
// @__NO_SIDE_EFFECTS__
function _string(Class, params) {
	return new Class(snapshotChecks({
		type: "string",
		...normalizeParams(params)
	}));
}
// @__NO_SIDE_EFFECTS__
function _email(Class, params) {
	return new Class({
		type: "string",
		format: "email",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _guid(Class, params) {
	return new Class({
		type: "string",
		format: "guid",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _uuid(Class, params) {
	return new Class({
		type: "string",
		format: "uuid",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _uuidv4(Class, params) {
	return new Class({
		type: "string",
		format: "uuid",
		check: "string_format",
		abort: false,
		version: "v4",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _uuidv6(Class, params) {
	return new Class({
		type: "string",
		format: "uuid",
		check: "string_format",
		abort: false,
		version: "v6",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _uuidv7(Class, params) {
	return new Class({
		type: "string",
		format: "uuid",
		check: "string_format",
		abort: false,
		version: "v7",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _url(Class, params) {
	return new Class({
		type: "string",
		format: "url",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _emoji(Class, params) {
	return new Class({
		type: "string",
		format: "emoji",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _nanoid(Class, params) {
	return new Class({
		type: "string",
		format: "nanoid",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
/**
* @deprecated CUID v1 is deprecated by its authors due to information leakage
* (timestamps embedded in the id). Use {@link _cuid2} instead.
* See https://github.com/paralleldrive/cuid.
*/
// @__NO_SIDE_EFFECTS__
function _cuid(Class, params) {
	return new Class({
		type: "string",
		format: "cuid",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _cuid2(Class, params) {
	return new Class({
		type: "string",
		format: "cuid2",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _ulid(Class, params) {
	return new Class({
		type: "string",
		format: "ulid",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _xid(Class, params) {
	return new Class({
		type: "string",
		format: "xid",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _ksuid(Class, params) {
	return new Class({
		type: "string",
		format: "ksuid",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _ipv4(Class, params) {
	return new Class({
		type: "string",
		format: "ipv4",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _ipv6(Class, params) {
	return new Class({
		type: "string",
		format: "ipv6",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _cidrv4(Class, params) {
	return new Class({
		type: "string",
		format: "cidrv4",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _cidrv6(Class, params) {
	return new Class({
		type: "string",
		format: "cidrv6",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _base64(Class, params) {
	return new Class({
		type: "string",
		format: "base64",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _base64url(Class, params) {
	return new Class({
		type: "string",
		format: "base64url",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _e164(Class, params) {
	return new Class({
		type: "string",
		format: "e164",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _jwt(Class, params) {
	return new Class({
		type: "string",
		format: "jwt",
		check: "string_format",
		abort: false,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _isoDateTime(Class, params) {
	return new Class({
		type: "string",
		format: "datetime",
		check: "string_format",
		offset: false,
		local: false,
		precision: null,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _isoDate(Class, params) {
	return new Class({
		type: "string",
		format: "date",
		check: "string_format",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _isoTime(Class, params) {
	return new Class({
		type: "string",
		format: "time",
		check: "string_format",
		precision: null,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _isoDuration(Class, params) {
	return new Class({
		type: "string",
		format: "duration",
		check: "string_format",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _number(Class, params) {
	return new Class(snapshotChecks({
		type: "number",
		checks: [],
		...normalizeParams(params)
	}));
}
// @__NO_SIDE_EFFECTS__
function _int(Class, params) {
	return new Class({
		type: "number",
		check: "number_format",
		abort: false,
		format: "safeint",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _boolean(Class, params) {
	return new Class({
		type: "boolean",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _unknown(Class) {
	return new Class({ type: "unknown" });
}
// @__NO_SIDE_EFFECTS__
function _never(Class, params) {
	return new Class({
		type: "never",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _lt(value, params) {
	return new $ZodCheckLessThan({
		check: "less_than",
		...normalizeParams(params),
		value,
		inclusive: false
	});
}
// @__NO_SIDE_EFFECTS__
function _lte(value, params) {
	return new $ZodCheckLessThan({
		check: "less_than",
		...normalizeParams(params),
		value,
		inclusive: true
	});
}
// @__NO_SIDE_EFFECTS__
function _gt(value, params) {
	return new $ZodCheckGreaterThan({
		check: "greater_than",
		...normalizeParams(params),
		value,
		inclusive: false
	});
}
// @__NO_SIDE_EFFECTS__
function _gte(value, params) {
	return new $ZodCheckGreaterThan({
		check: "greater_than",
		...normalizeParams(params),
		value,
		inclusive: true
	});
}
// @__NO_SIDE_EFFECTS__
function _multipleOf(value, params) {
	return new $ZodCheckMultipleOf({
		check: "multiple_of",
		...normalizeParams(params),
		value
	});
}
// @__NO_SIDE_EFFECTS__
function _maxLength(maximum, params) {
	return new $ZodCheckMaxLength({
		check: "max_length",
		...normalizeParams(params),
		maximum
	});
}
// @__NO_SIDE_EFFECTS__
function _minLength(minimum, params) {
	return new $ZodCheckMinLength({
		check: "min_length",
		...normalizeParams(params),
		minimum
	});
}
// @__NO_SIDE_EFFECTS__
function _length(length, params) {
	return new $ZodCheckLengthEquals({
		check: "length_equals",
		...normalizeParams(params),
		length
	});
}
// @__NO_SIDE_EFFECTS__
function _regex(pattern, params) {
	return new $ZodCheckRegex({
		check: "string_format",
		format: "regex",
		...normalizeParams(params),
		pattern
	});
}
// @__NO_SIDE_EFFECTS__
function _lowercase(params) {
	return new $ZodCheckLowerCase({
		check: "string_format",
		format: "lowercase",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _uppercase(params) {
	return new $ZodCheckUpperCase({
		check: "string_format",
		format: "uppercase",
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _includes(includes, params) {
	return new $ZodCheckIncludes({
		check: "string_format",
		format: "includes",
		...normalizeParams(params),
		includes
	});
}
// @__NO_SIDE_EFFECTS__
function _startsWith(prefix, params) {
	return new $ZodCheckStartsWith({
		check: "string_format",
		format: "starts_with",
		...normalizeParams(params),
		prefix
	});
}
// @__NO_SIDE_EFFECTS__
function _endsWith(suffix, params) {
	return new $ZodCheckEndsWith({
		check: "string_format",
		format: "ends_with",
		...normalizeParams(params),
		suffix
	});
}
// @__NO_SIDE_EFFECTS__
function _overwrite(tx) {
	return new $ZodCheckOverwrite({
		check: "overwrite",
		tx
	});
}
// @__NO_SIDE_EFFECTS__
function _normalize(form) {
	return /* @__PURE__ */ _overwrite((input) => input.normalize(form));
}
// @__NO_SIDE_EFFECTS__
function _trim() {
	return /* @__PURE__ */ _overwrite((input) => input.trim());
}
// @__NO_SIDE_EFFECTS__
function _toLowerCase() {
	return /* @__PURE__ */ _overwrite((input) => input.toLowerCase());
}
// @__NO_SIDE_EFFECTS__
function _toUpperCase() {
	return /* @__PURE__ */ _overwrite((input) => input.toUpperCase());
}
// @__NO_SIDE_EFFECTS__
function _slugify() {
	return /* @__PURE__ */ _overwrite((input) => slugify(input));
}
// @__NO_SIDE_EFFECTS__
function _array(Class, element, params) {
	return new Class({
		type: "array",
		element,
		...normalizeParams(params)
	});
}
// @__NO_SIDE_EFFECTS__
function _refine(Class, fn, _params) {
	return new Class({
		type: "custom",
		check: "custom",
		fn,
		...normalizeParams(_params)
	});
}
// @__NO_SIDE_EFFECTS__
function _superRefine(fn, params) {
	const ch = /* @__PURE__ */ _check((payload) => {
		payload.addIssue = (issue$2) => {
			if (typeof issue$2 === "string") payload.issues.push(issue(issue$2, payload.value, ch._zod.def));
			else {
				const _issue = issue$2;
				if (_issue.fatal) _issue.continue = false;
				_issue.code ?? (_issue.code = "custom");
				if (!("input" in _issue)) _issue.input = payload.value;
				_issue.inst ?? (_issue.inst = ch);
				_issue.continue ?? (_issue.continue = !ch._zod.def.abort);
				payload.issues.push(issue(_issue));
			}
		};
		return fn(payload.value, payload);
	}, params);
	return ch;
}
// @__NO_SIDE_EFFECTS__
function _check(fn, params) {
	const ch = new $ZodCheck({
		check: "custom",
		...normalizeParams(params)
	});
	ch._zod.check = fn;
	return ch;
}

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/core/to-json-schema.js
function assignProps(target, ...sources) {
	for (const source of sources) for (const key of Reflect.ownKeys(source)) if (Object.prototype.propertyIsEnumerable.call(source, key)) assignProp(target, key, source[key]);
	return target;
}
function initializeContext(params) {
	let target = params?.target ?? "draft-2020-12";
	if (target === "draft-4") target = "draft-04";
	if (target === "draft-7") target = "draft-07";
	return {
		processors: params.processors ?? {},
		metadataRegistry: params?.metadata ?? globalRegistry,
		target,
		unrepresentable: params?.unrepresentable ?? "throw",
		override: params?.override ?? (() => {}),
		io: params?.io ?? "output",
		counter: 0,
		seen: /* @__PURE__ */ new Map(),
		sharedDefsExtractedFor: void 0,
		sharedEmitDoneFor: void 0,
		cycles: params?.cycles ?? "ref",
		reused: params?.reused ?? "inline",
		intersections: [],
		deferred: [],
		external: params?.external ?? void 0
	};
}
/**
* Applies the `unrepresentable` setting at a site that has no JSON Schema equivalent. Throws
* `message` unless the setting (or the handler's return value) says otherwise. Returns `true` if a
* custom JSON Schema was written into `json`, in which case the caller must not write its own.
*/
function handleUnrepresentable(schema, ctx, json, params, message) {
	const result = typeof ctx.unrepresentable === "function" ? ctx.unrepresentable({
		zodSchema: schema,
		path: params.path,
		message
	}) : ctx.unrepresentable;
	if (result === "any") return false;
	if (result === void 0 || result === "throw") throw new Error(message);
	Object.assign(json, result);
	return true;
}
function processSchema(schema, ctx, _params = {
	path: [],
	schemaPath: []
}) {
	var _a;
	const def = schema._zod.def;
	const seen = ctx.seen.get(schema);
	if (seen) {
		seen.count++;
		if (_params.schemaPath.includes(schema)) seen.cycle = _params.path;
		return seen.schema;
	}
	const result = {
		schema: {},
		count: 1,
		cycle: void 0,
		path: _params.path
	};
	ctx.seen.set(schema, result);
	ctx.sharedDefsExtractedFor = void 0;
	ctx.sharedEmitDoneFor = void 0;
	const overrideSchema = schema._zod.toJSONSchema?.();
	if (overrideSchema) result.schema = overrideSchema;
	else {
		const params = {
			..._params,
			schemaPath: [..._params.schemaPath, schema],
			path: _params.path
		};
		if (schema._zod.processJSONSchema) schema._zod.processJSONSchema(ctx, result.schema, params);
		else {
			const _json = result.schema;
			const processor = ctx.processors[def.type];
			if (!processor) throw new Error(`[toJSONSchema]: Non-representable type encountered: ${def.type}`);
			processor(schema, ctx, _json, params);
		}
		const parent = schema._zod.parent;
		if (parent) {
			if (!result.ref) result.ref = parent;
			processSchema(parent, ctx, params);
			ctx.seen.get(parent).isParent = true;
		}
	}
	const meta = ctx.metadataRegistry.get(schema);
	if (meta) assignProps(result.schema, meta);
	if (ctx.io === "input" && isTransforming(schema)) {
		delete result.schema.examples;
		delete result.schema.default;
	}
	if (ctx.io === "input" && "_prefault" in result.schema) (_a = result.schema).default ?? (_a.default = result.schema._prefault);
	delete result.schema._prefault;
	return ctx.seen.get(schema).schema;
}
function encodeJSONPointerSegment(segment) {
	return segment.replace(/~/g, "~0").replace(/\//g, "~1");
}
function extractDefs(ctx, schema) {
	const root = ctx.seen.get(schema);
	if (!root) throw new Error("Unprocessed schema. This is a bug in Zod.");
	if (ctx.external && ctx.sharedDefsExtractedFor === ctx.external) return;
	const idToSchema = /* @__PURE__ */ new Map();
	for (const entry of ctx.seen.entries()) {
		const id = ctx.metadataRegistry.get(entry[0])?.id;
		if (id) {
			const existing = idToSchema.get(id);
			if (existing && existing !== entry[0]) throw new Error(`Duplicate schema id "${id}" detected during JSON Schema conversion. Two different schemas cannot share the same id when converted together.`);
			idToSchema.set(id, entry[0]);
		}
	}
	const makeURI = (entry) => {
		const defsSegment = ctx.target === "draft-2020-12" ? "$defs" : "definitions";
		if (ctx.external) {
			const externalId = ctx.external.registry.get(entry[0])?.id;
			const uriGenerator = ctx.external.uri ?? ((id) => id);
			if (externalId) return { ref: uriGenerator(externalId) };
			const id = entry[1].defId ?? entry[1].schema.id ?? `schema${ctx.counter++}`;
			entry[1].defId = id;
			return {
				defId: id,
				ref: `${uriGenerator("__shared")}#/${defsSegment}/${encodeJSONPointerSegment(id)}`
			};
		}
		const uriPrefix = `#`;
		const defUriPrefix = `${uriPrefix}/${defsSegment}/`;
		if (entry[1] === root && !entry[1].schema.id) return { ref: uriPrefix };
		const defId = entry[1].schema.id ?? `__schema${ctx.counter++}`;
		return {
			defId,
			ref: defUriPrefix + encodeJSONPointerSegment(defId)
		};
	};
	const extractToDef = (entry) => {
		if (entry[1].schema.$ref) return;
		const seen = entry[1];
		const { ref, defId } = makeURI(entry);
		seen.def = { ...seen.schema };
		if (defId) seen.defId = defId;
		const schema = seen.schema;
		for (const key in schema) delete schema[key];
		schema.$ref = ref;
	};
	if (ctx.cycles === "throw") for (const entry of ctx.seen.entries()) {
		const seen = entry[1];
		if (seen.cycle) throw new Error(`Cycle detected: #/${seen.cycle?.join("/")}/<root>

Set the \`cycles\` parameter to \`"ref"\` to resolve cyclical schemas with defs.`);
	}
	for (const entry of ctx.seen.entries()) {
		const seen = entry[1];
		if (schema === entry[0]) {
			extractToDef(entry);
			continue;
		}
		if (ctx.external) {
			const ext = ctx.external.registry.get(entry[0])?.id;
			if (schema !== entry[0] && ext) {
				extractToDef(entry);
				continue;
			}
		}
		if (ctx.metadataRegistry.get(entry[0])?.id) {
			extractToDef(entry);
			continue;
		}
		if (seen.cycle) {
			extractToDef(entry);
			continue;
		}
		if (seen.count > 1) {
			if (ctx.reused === "ref") extractToDef(entry);
		}
	}
	if (ctx.external) ctx.sharedDefsExtractedFor = ctx.external;
}
/** Rewrites `anyOf: [{type: "a"}, {type: "b"}]` to `type: ["a", "b"]`, which every JSON Schema draft treats as equivalent and most consumers render far better for the nullable case. Only branches that are a bare type assertion qualify — anything carrying a constraint, `$ref`, `const` or metadata is left alone. Runs after `flattenRef`, so a branch an override decorated or `$defs` extraction turned into a `$ref` is no longer bare and correctly stays in `anyOf`. `oneOf` is excluded: `integer` and `number` overlap, so "exactly one" and "at least one" are not the same there. OpenAPI 3.0 is excluded: its `type` must be a single string. */
function compactTypeUnion(schema) {
	const options = schema.anyOf;
	if (!Array.isArray(options) || options.length === 0 || schema.type !== void 0) return;
	const types = [];
	for (const option of options) {
		if (!option || typeof option !== "object") return;
		compactTypeUnion(option);
		const keys = Object.keys(option);
		if (keys.length !== 1 || keys[0] !== "type") return;
		const type = option.type;
		for (const member of Array.isArray(type) ? type : [type]) {
			if (typeof member !== "string") return;
			if (!types.includes(member)) types.push(member);
		}
	}
	delete schema.anyOf;
	schema.type = types.length === 1 ? types[0] : types;
}
/** Keywords `foldIntersection` knows how to combine. Anything else — `$ref`, `patternProperties`,
* an annotation like `description` — makes a member unfoldable, so a constraint this does not
* understand leaves the `allOf` alone instead of being silently dropped or misattributed. */
const FOLDABLE_KEYS = /* @__PURE__ */ new Set([
	"type",
	"properties",
	"required",
	"additionalProperties"
]);
const UNION_KEYS = ["oneOf", "anyOf"];
/** A member's constraint on a key it does not declare itself. A `catchall` states one; `false`, an absent `additionalProperties`, and the empty schema a loose object emits state nothing. */
function undeclaredConstraint(member) {
	const extra = member.additionalProperties;
	if (extra === void 0 || extra === false || typeof extra !== "object" || extra === null) return null;
	return Object.keys(extra).length ? extra : null;
}
/** Combines object members into the single object they describe together, or returns `null` if any of them carries a keyword outside {@link FOLDABLE_KEYS}. */
function foldObjects(members) {
	const objects = [];
	for (const member of members) {
		if (typeof member !== "object" || member.type !== "object") return null;
		for (const key in member) if (!FOLDABLE_KEYS.has(key)) return null;
		objects.push(member);
	}
	const properties = {};
	const required = /* @__PURE__ */ new Set();
	for (const object of objects) {
		for (const key in object.properties) {
			if (Object.prototype.hasOwnProperty.call(properties, key)) continue;
			const parts = [];
			for (const other of objects) {
				const part = other.properties?.[key] ?? undeclaredConstraint(other);
				if (part === null || part === void 0) continue;
				if (!parts.some((seen) => JSON.stringify(seen) === JSON.stringify(part))) parts.push(part);
			}
			const merged = parts.length === 1 ? parts[0] : foldObjects(parts) ?? { allOf: parts };
			assignProp(properties, key, merged);
		}
		for (const key of object.required ?? []) required.add(key);
	}
	const folded = {
		type: "object",
		properties
	};
	if (required.size) folded.required = [...required];
	if (objects.every((object) => object.additionalProperties === false)) folded.additionalProperties = false;
	else {
		const constraints = [];
		for (const object of objects) {
			const constraint = undeclaredConstraint(object);
			if (constraint && !constraints.some((seen) => JSON.stringify(seen) === JSON.stringify(constraint))) constraints.push(constraint);
		}
		if (constraints.length === 1) folded.additionalProperties = constraints[0];
		else if (constraints.length > 1) folded.additionalProperties = { allOf: constraints };
	}
	return folded;
}
/** `additionalProperties` in an `allOf` member sees only that member's own `properties`, so two
* closed object members reject each other's keys and the schema validates nothing. Zod's parser
* pools the key sets instead — `handleIntersectionResults` reports a key as unrecognized only when
* *every* side rejects it — so the emitted schema has to pool them too, and folding the members
* into one object is the encoding that says so on every target.
*
* This runs from `finalize`, after `extractDefs`, which is what keeps it clear of the `$ref`
* machinery: a member extracted into `$defs` is already a `$ref` by now and declines to fold, so it
* keeps its reference and its own closedness rather than being inlined as a stale copy. */
function foldIntersection(json) {
	const allOf = json.allOf;
	if (!Array.isArray(allOf) || allOf.length < 2) return;
	for (const key of FOLDABLE_KEYS) if (key in json) return;
	const unions = allOf.filter((m) => UNION_KEYS.some((k) => Array.isArray(m[k])));
	let folded = null;
	if (!unions.length) folded = foldObjects(allOf);
	else {
		const union = unions[0];
		const keyword = UNION_KEYS.find((k) => Array.isArray(union[k]));
		if (Object.keys(union).length !== 1) return;
		const rest = allOf.filter((m) => m !== union);
		const branches = union[keyword].map((branch) => foldObjects([...rest, branch]));
		if (branches.some((b) => !b)) return;
		folded = { [keyword]: branches };
	}
	if (!folded) return;
	delete json.allOf;
	assignProps(json, folded);
}
function finalize(ctx, schema) {
	const root = ctx.seen.get(schema);
	if (!root) throw new Error("Unprocessed schema. This is a bug in Zod.");
	const flattenRef = (zodSchema) => {
		const seen = ctx.seen.get(zodSchema);
		if (seen.ref === null) return;
		const schema = seen.def ?? seen.schema;
		const _cached = { ...schema };
		const ref = seen.ref;
		seen.ref = null;
		if (ref) {
			flattenRef(ref);
			const refSeen = ctx.seen.get(ref);
			const refSchema = refSeen.schema;
			if (refSchema.$ref && (ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0")) {
				schema.allOf = schema.allOf ?? [];
				schema.allOf.push(refSchema);
			} else assignProps(schema, refSchema);
			assignProps(schema, _cached);
			if (zodSchema._zod.parent === ref) for (const key in schema) {
				if (key === "$ref" || key === "allOf") continue;
				if (!(key in _cached)) delete schema[key];
			}
			if (refSchema.$ref && refSeen.def) for (const key in schema) {
				if (key === "$ref" || key === "allOf") continue;
				if (key in refSeen.def && JSON.stringify(schema[key]) === JSON.stringify(refSeen.def[key])) delete schema[key];
			}
		}
		const parent = zodSchema._zod.parent;
		if (parent && parent !== ref) {
			flattenRef(parent);
			const parentSeen = ctx.seen.get(parent);
			if (parentSeen?.schema.$ref) {
				schema.$ref = parentSeen.schema.$ref;
				if (parentSeen.def) for (const key in schema) {
					if (key === "$ref" || key === "allOf") continue;
					if (key in parentSeen.def && JSON.stringify(schema[key]) === JSON.stringify(parentSeen.def[key])) delete schema[key];
				}
			}
		}
		ctx.override({
			zodSchema,
			jsonSchema: schema,
			path: seen.path ?? []
		});
	};
	if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) {
		for (const entry of [...ctx.seen.entries()].reverse()) flattenRef(entry[0]);
		if (ctx.target !== "openapi-3.0") for (const entry of ctx.seen.entries()) compactTypeUnion(entry[1].def ?? entry[1].schema);
		for (const rewrite of ctx.deferred) rewrite();
		if (ctx.intersections.length) {
			const carriers = /* @__PURE__ */ new Map();
			for (const seen of ctx.seen.values()) for (const json of [seen.schema, seen.def]) {
				const allOf = json?.allOf;
				if (!Array.isArray(allOf)) continue;
				const existing = carriers.get(allOf);
				if (existing) existing.push(json);
				else carriers.set(allOf, [json]);
			}
			for (const allOf of ctx.intersections) for (const json of carriers.get(allOf) ?? []) foldIntersection(json);
		}
	}
	const result = {};
	if (ctx.target === "draft-2020-12") result.$schema = "https://json-schema.org/draft/2020-12/schema";
	else if (ctx.target === "draft-07") result.$schema = "http://json-schema.org/draft-07/schema#";
	else if (ctx.target === "draft-04") result.$schema = "http://json-schema.org/draft-04/schema#";
	else if (ctx.target === "openapi-3.0") {}
	if (ctx.external?.uri) {
		const id = ctx.external.registry.get(schema)?.id;
		if (!id) throw new Error("Schema is missing an `id` property");
		result.$id = ctx.external.uri(id);
	}
	assignProps(result, root.defId ? root.schema : root.def ?? root.schema);
	const rootMetaId = ctx.metadataRegistry.get(schema)?.id;
	if (rootMetaId !== void 0 && result.id === rootMetaId) delete result.id;
	const defs = ctx.external?.defs ?? {};
	if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) for (const entry of ctx.seen.entries()) {
		const seen = entry[1];
		if (seen.def && seen.defId) {
			if (seen.def.id === seen.defId) delete seen.def.id;
			assignProp(defs, seen.defId, seen.def);
		}
	}
	if (ctx.external) ctx.sharedEmitDoneFor = ctx.external;
	if (ctx.external) {} else if (Object.keys(defs).length > 0) {
		if (ctx.target === "draft-2020-12") result.$defs = defs;
		else result.definitions = defs;
	}
	try {
		const finalized = JSON.parse(JSON.stringify(result));
		Object.defineProperty(finalized, "~standard", {
			value: {
				...schema["~standard"],
				jsonSchema: {
					input: createStandardJSONSchemaMethod(schema, "input", ctx.processors),
					output: createStandardJSONSchemaMethod(schema, "output", ctx.processors)
				}
			},
			enumerable: false,
			writable: false
		});
		return finalized;
	} catch (_err) {
		throw new Error("Error converting schema to JSON.");
	}
}
function isTransforming(_schema, _ctx) {
	const ctx = _ctx ?? { seen: /* @__PURE__ */ new Set() };
	if (ctx.seen.has(_schema)) return false;
	ctx.seen.add(_schema);
	const def = _schema._zod.def;
	if (def.type === "transform") return true;
	if (def.type === "array") return isTransforming(def.element, ctx);
	if (def.type === "set") return isTransforming(def.valueType, ctx);
	if (def.type === "lazy") return isTransforming(def.getter(), ctx);
	if (def.type === "promise" || def.type === "optional" || def.type === "nonoptional" || def.type === "nullable" || def.type === "readonly" || def.type === "default" || def.type === "prefault" || def.type === "catch") return isTransforming(def.innerType, ctx);
	if (def.type === "intersection") return isTransforming(def.left, ctx) || isTransforming(def.right, ctx);
	if (def.type === "record" || def.type === "map") return isTransforming(def.keyType, ctx) || isTransforming(def.valueType, ctx);
	if (def.type === "pipe") {
		if (_schema._zod.traits.has("$ZodCodec")) return true;
		return isTransforming(def.in, ctx) || isTransforming(def.out, ctx);
	}
	if (def.type === "object") {
		for (const key in def.shape) if (isTransforming(def.shape[key], ctx)) return true;
		return false;
	}
	if (def.type === "union") {
		for (const option of def.options) if (isTransforming(option, ctx)) return true;
		return false;
	}
	if (def.type === "tuple") {
		for (const item of def.items) if (isTransforming(item, ctx)) return true;
		if (def.rest && isTransforming(def.rest, ctx)) return true;
		return false;
	}
	return false;
}
/**
* Creates a toJSONSchema method for a schema instance.
* This encapsulates the logic of initializing context, processing, extracting defs, and finalizing.
*/
const createToJSONSchemaMethod = (schema, processors = {}) => (params) => {
	const ctx = initializeContext({
		...params,
		processors
	});
	processSchema(schema, ctx);
	extractDefs(ctx, schema);
	return finalize(ctx, schema);
};
const createStandardJSONSchemaMethod = (schema, io, processors = {}) => (params) => {
	const { libraryOptions, target } = params ?? {};
	const ctx = initializeContext({
		...libraryOptions ?? {},
		target,
		io,
		processors
	});
	processSchema(schema, ctx);
	extractDefs(ctx, schema);
	return finalize(ctx, schema);
};

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/core/json-schema-processors.js
const narrowMin = (agg, key, value) => {
	if (agg[key] === void 0 || value > agg[key]) agg[key] = value;
};
const narrowMax = (agg, key, value) => {
	if (agg[key] === void 0 || value < agg[key]) agg[key] = value;
};
const narrowBoth = (agg, value) => {
	narrowMin(agg, "minimum", value);
	narrowMax(agg, "maximum", value);
};
const addDivisor = (agg, value) => {
	agg.multipleOf ?? (agg.multipleOf = []);
	if (!agg.multipleOf.includes(value)) agg.multipleOf.push(value);
};
const addPattern = (agg, pattern) => {
	agg.patterns ?? (agg.patterns = /* @__PURE__ */ new Set());
	agg.patterns.add(pattern);
};
const intersectMime = (agg, mime) => {
	agg.mime = agg.mime ? agg.mime.filter((m) => mime.includes(m)) : [...mime];
};
const setFormat = (agg, format) => {
	agg.format = format;
	if (format.includes("int")) agg.isInt = true;
};
const minContributor = (agg, def) => narrowMin(agg, "minimum", def.minimum);
const maxContributor = (agg, def) => narrowMax(agg, "maximum", def.maximum);
const formatContributor = (ranges) => (agg, def) => {
	setFormat(agg, def.format);
	const [minimum, maximum] = ranges[def.format];
	narrowMin(agg, "minimum", minimum);
	narrowMax(agg, "maximum", maximum);
};
const contributors = {
	greater_than: (agg, def) => narrowMin(agg, def.inclusive ? "minimum" : "exclusiveMinimum", def.value),
	less_than: (agg, def) => narrowMax(agg, def.inclusive ? "maximum" : "exclusiveMaximum", def.value),
	multiple_of: (agg, def) => addDivisor(agg, def.value),
	number_format: formatContributor(NUMBER_FORMAT_RANGES),
	bigint_format: formatContributor(BIGINT_FORMAT_RANGES),
	min_length: minContributor,
	max_length: maxContributor,
	length_equals: (agg, def) => narrowBoth(agg, def.length),
	min_size: minContributor,
	max_size: maxContributor,
	size_equals: (agg, def) => narrowBoth(agg, def.size),
	string_format: (agg, def) => {
		setFormat(agg, def.format);
		if (def.pattern) addPattern(agg, def.pattern);
		if (def.format === "base64" || def.format === "base64url") agg.contentEncoding = def.format;
		if (def.local || def.precision === -1) agg.laxFormat = true;
	},
	mime_type: (agg, def) => intersectMime(agg, def.mime)
};
function aggregateChecks(schema) {
	const agg = {};
	const def = schema._zod.def;
	const list = schema._zod.traits.has("$ZodCheck") ? [schema, ...def.checks ?? []] : def.checks ?? [];
	for (const ch of list) contributors[ch._zod.def.check]?.(agg, ch._zod.def);
	const bag = schema._zod.bag;
	if (bag.minimum !== void 0) narrowMin(agg, "minimum", bag.minimum);
	if (bag.exclusiveMinimum !== void 0) narrowMin(agg, "exclusiveMinimum", bag.exclusiveMinimum);
	if (bag.maximum !== void 0) narrowMax(agg, "maximum", bag.maximum);
	if (bag.exclusiveMaximum !== void 0) narrowMax(agg, "exclusiveMaximum", bag.exclusiveMaximum);
	if (bag.multipleOf !== void 0) addDivisor(agg, bag.multipleOf);
	if (bag.format !== void 0) {
		agg.format ?? (agg.format = bag.format);
		if (bag.format.includes("int")) agg.isInt = true;
	}
	if (bag.mime) intersectMime(agg, bag.mime);
	for (const pattern of bag.patterns ?? []) addPattern(agg, pattern);
	return agg;
}
const formatMap = {
	guid: "uuid",
	url: "uri",
	datetime: "date-time",
	json_string: "json-string",
	regex: ""
};
const exactPatterns = /* @__PURE__ */ new Map([[base64Charset, base64], [base64urlCharset, base64url]]);
const exactPattern = (p) => exactPatterns.get(p) ?? p;
const stringProcessor = (schema, ctx, _json, _params) => {
	const json = _json;
	json.type = "string";
	const { minimum, maximum, format, patterns, contentEncoding, laxFormat } = aggregateChecks(schema);
	if (typeof minimum === "number") json.minLength = minimum;
	if (typeof maximum === "number") json.maxLength = maximum;
	if (format) {
		json.format = formatMap[format] ?? format;
		if (json.format === "") delete json.format;
		if (format === "time" || laxFormat) delete json.format;
	}
	if (contentEncoding) json.contentEncoding = contentEncoding;
	if (patterns && patterns.size > 0) {
		const patternList = [...patterns].map(exactPattern);
		if (patternList.length === 1) json.pattern = patternList[0].source;
		else if (patternList.length > 1) json.allOf = [...patternList.map((regex) => ({
			...ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0" ? { type: "string" } : {},
			pattern: regex.source
		}))];
	}
};
const numberProcessor = (schema, ctx, _json, params) => {
	const json = _json;
	const { minimum, maximum, multipleOf, exclusiveMaximum, exclusiveMinimum, isInt } = aggregateChecks(schema);
	json.type = isInt ? "integer" : "number";
	const exMin = typeof exclusiveMinimum === "number" && exclusiveMinimum >= (minimum ?? Number.NEGATIVE_INFINITY);
	const exMax = typeof exclusiveMaximum === "number" && exclusiveMaximum <= (maximum ?? Number.POSITIVE_INFINITY);
	const legacy = ctx.target === "draft-04" || ctx.target === "openapi-3.0";
	if (exMin) {
		if (legacy) {
			json.minimum = exclusiveMinimum;
			json.exclusiveMinimum = true;
		} else json.exclusiveMinimum = exclusiveMinimum;
	} else if (typeof minimum === "number") json.minimum = minimum;
	if (exMax) {
		if (legacy) {
			json.maximum = exclusiveMaximum;
			json.exclusiveMaximum = true;
		} else json.exclusiveMaximum = exclusiveMaximum;
	} else if (typeof maximum === "number") json.maximum = maximum;
	if (multipleOf) {
		const divisors = /* @__PURE__ */ new Set();
		for (const divisor of multipleOf) if (Number.isFinite(divisor) && divisor !== 0) divisors.add(Math.abs(divisor));
		else handleUnrepresentable(schema, ctx, json, params, `A multipleOf divisor of ${divisor} cannot be represented in JSON Schema`);
		const [first, ...rest] = divisors;
		if (first !== void 0) json.multipleOf = first;
		if (rest.length) json.allOf = [...json.allOf ?? [], ...rest.map((m) => ({ multipleOf: m }))];
	}
};
const booleanProcessor = (_schema, _ctx, json, _params) => {
	json.type = "boolean";
};
const neverProcessor = (_schema, _ctx, json, _params) => {
	json.not = {};
};
const unknownProcessor = (_schema, _ctx, _json, _params) => {};
const enumProcessor = (schema, _ctx, json, _params) => {
	const def = schema._zod.def;
	const values = getEnumValues(def.entries);
	if (values.length === 0) {
		json.not = {};
		return;
	}
	if (values.every((v) => typeof v === "number")) json.type = "number";
	if (values.every((v) => typeof v === "string")) json.type = "string";
	json.enum = values;
};
const customProcessor = (schema, ctx, json, params) => {
	handleUnrepresentable(schema, ctx, json, params, "Custom types cannot be represented in JSON Schema");
};
const transformProcessor = (schema, ctx, json, params) => {
	handleUnrepresentable(schema, ctx, json, params, "Transforms cannot be represented in JSON Schema");
};
const arrayProcessor = (schema, ctx, _json, params) => {
	const json = _json;
	const def = schema._zod.def;
	const { minimum, maximum } = aggregateChecks(schema);
	if (typeof minimum === "number") json.minItems = minimum;
	if (typeof maximum === "number") json.maxItems = maximum;
	json.type = "array";
	json.items = processSchema(def.element, ctx, {
		...params,
		path: [...params.path, "items"]
	});
};
function inputOptin(schema) {
	const def = schema._zod.def;
	if (def.type === "pipe" && def.in._zod.traits.has("$ZodTransform")) return inputOptin(def.out);
	if (def.type === "catch") return inputOptin(def.innerType);
	return schema._zod.optin;
}
const objectProcessor = (schema, ctx, _json, params) => {
	const json = _json;
	const def = schema._zod.def;
	const shape = def.shape;
	if (Object.getOwnPropertySymbols(shape).length && handleUnrepresentable(schema, ctx, json, params, "Symbol keys cannot be represented in JSON Schema")) return;
	json.type = "object";
	json.properties = {};
	for (const key in shape) assignProp(json.properties, key, processSchema(shape[key], ctx, {
		...params,
		path: [
			...params.path,
			"properties",
			key
		]
	}));
	const requiredKeys = [];
	for (const key of Object.keys(shape)) {
		const field = def.shape[key];
		if (ctx.io === "input" ? inputOptin(field) === void 0 : field._zod.optout === void 0) requiredKeys.push(key);
	}
	if (requiredKeys.length > 0) json.required = requiredKeys;
	if (def.catchall?._zod.def.type === "never") json.additionalProperties = false;
	else if (!def.catchall) {
		if (ctx.io === "output") json.additionalProperties = false;
	} else if (def.catchall) json.additionalProperties = processSchema(def.catchall, ctx, {
		...params,
		path: [...params.path, "additionalProperties"]
	});
};
const unionProcessor = (schema, ctx, json, params) => {
	const def = schema._zod.def;
	const isExclusive = def.inclusive === false;
	const options = def.options.map((x, i) => processSchema(x, ctx, {
		...params,
		path: [
			...params.path,
			isExclusive ? "oneOf" : "anyOf",
			i
		]
	}));
	if (isExclusive) json.oneOf = options;
	else json.anyOf = options;
};
const intersectionProcessor = (schema, ctx, json, params) => {
	const def = schema._zod.def;
	const a = processSchema(def.left, ctx, {
		...params,
		path: [
			...params.path,
			"allOf",
			0
		]
	});
	const b = processSchema(def.right, ctx, {
		...params,
		path: [
			...params.path,
			"allOf",
			1
		]
	});
	const isSimpleIntersection = (val) => "allOf" in val && Object.keys(val).length === 1;
	const allOf = [...isSimpleIntersection(a) ? a.allOf : [a], ...isSimpleIntersection(b) ? b.allOf : [b]];
	json.allOf = allOf;
	ctx.intersections.push(allOf);
};
const nullableProcessor = (schema, ctx, json, params) => {
	const def = schema._zod.def;
	const inner = processSchema(def.innerType, ctx, params);
	const seen = ctx.seen.get(schema);
	if (ctx.target === "openapi-3.0") {
		seen.ref = def.innerType;
		json.nullable = true;
	} else json.anyOf = [inner, { type: "null" }];
};
const nonoptionalProcessor = (schema, ctx, _json, params) => {
	const def = schema._zod.def;
	processSchema(def.innerType, ctx, params);
	const seen = ctx.seen.get(schema);
	seen.ref = def.innerType;
};
/** Round-trips a default value through JSON so the emitted schema is guaranteed to be valid JSON.
* A BigInt has no reliable encoding, so it goes through `unrepresentable` like any other
* unrepresentable value. Returns a sentinel when the caller must not write a default of its own. */
const UNREPRESENTABLE_DEFAULT = Symbol();
function serializeDefaultValue(value, schema, ctx, json, params) {
	let unrepresentable = false;
	const serialized = JSON.stringify(value, (_, val) => {
		if (typeof val !== "bigint") return val;
		unrepresentable = true;
		return null;
	});
	if (!unrepresentable) return JSON.parse(serialized);
	handleUnrepresentable(schema, ctx, json, params, "BigInt defaults cannot be represented in JSON Schema");
	return UNREPRESENTABLE_DEFAULT;
}
const defaultProcessor = (schema, ctx, json, params) => {
	const def = schema._zod.def;
	processSchema(def.innerType, ctx, params);
	const seen = ctx.seen.get(schema);
	seen.ref = def.innerType;
	const value = serializeDefaultValue(def.defaultValue, schema, ctx, json, params);
	if (value !== UNREPRESENTABLE_DEFAULT) json.default = value;
};
const prefaultProcessor = (schema, ctx, json, params) => {
	const def = schema._zod.def;
	processSchema(def.innerType, ctx, params);
	const seen = ctx.seen.get(schema);
	seen.ref = def.innerType;
	if (ctx.io !== "input") return;
	const value = serializeDefaultValue(def.defaultValue, schema, ctx, json, params);
	if (value !== UNREPRESENTABLE_DEFAULT) json._prefault = value;
};
const catchProcessor = (schema, ctx, json, params) => {
	const def = schema._zod.def;
	processSchema(def.innerType, ctx, params);
	const seen = ctx.seen.get(schema);
	seen.ref = def.innerType;
	let catchValue;
	try {
		catchValue = def.catchValue(void 0);
	} catch {
		handleUnrepresentable(schema, ctx, json, params, "Dynamic catch values are not supported in JSON Schema");
		return;
	}
	json.default = catchValue;
};
const pipeProcessor = (schema, ctx, _json, params) => {
	const def = schema._zod.def;
	const inIsTransform = def.in._zod.traits.has("$ZodTransform");
	const innerType = ctx.io === "input" ? inIsTransform ? def.out : def.in : def.out;
	processSchema(innerType, ctx, params);
	const seen = ctx.seen.get(schema);
	seen.ref = innerType;
};
const readonlyProcessor = (schema, ctx, json, params) => {
	const def = schema._zod.def;
	processSchema(def.innerType, ctx, params);
	const seen = ctx.seen.get(schema);
	seen.ref = def.innerType;
	json.readOnly = true;
};
const optionalProcessor = (schema, ctx, _json, params) => {
	const def = schema._zod.def;
	processSchema(def.innerType, ctx, params);
	const seen = ctx.seen.get(schema);
	seen.ref = def.innerType;
};

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/classic/errors.js
const _installedErrorProtos = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
function _lazyMethod(proto, key, make) {
	Object.defineProperty(proto, key, {
		configurable: true,
		enumerable: false,
		get() {
			const value = make(this);
			Object.defineProperty(this, key, {
				value,
				configurable: true,
				writable: true
			});
			return value;
		},
		set(value) {
			Object.defineProperty(this, key, {
				value,
				configurable: true,
				writable: true
			});
		}
	});
}
const initializer = (inst, issues) => {
	$ZodError.init(inst, issues);
	inst.name = "ZodError";
	const proto = Object.getPrototypeOf(inst);
	if (_installedErrorProtos.has(proto)) return;
	_installedErrorProtos.add(proto);
	_lazyMethod(proto, "format", (self) => (mapper) => formatError(self, mapper));
	_lazyMethod(proto, "flatten", (self) => (mapper) => flattenError(self, mapper));
	_lazyMethod(proto, "addIssue", (self) => (issue) => {
		self.issues.push(issue);
		self.message = JSON.stringify(self.issues, jsonStringifyReplacer, 2);
	});
	_lazyMethod(proto, "addIssues", (self) => (issues) => {
		self.issues.push(...issues);
		self.message = JSON.stringify(self.issues, jsonStringifyReplacer, 2);
	});
	Object.defineProperty(proto, "isEmpty", {
		configurable: true,
		enumerable: false,
		get() {
			return this.issues.length === 0;
		}
	});
};
const ZodRealError = /*@__PURE__*/ $constructor("ZodError", initializer, void 0, { Parent: Error });

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/classic/parse.js
const parse = /* @__PURE__ */ _parse(ZodRealError);
const parseAsync = /* @__PURE__ */ _parseAsync(ZodRealError);
const safeParse = /* @__PURE__ */ _safeParse(ZodRealError);
const safeParseAsync = /* @__PURE__ */ _safeParseAsync(ZodRealError);
const encode = /* @__PURE__ */ _encode(ZodRealError);
const decode = /* @__PURE__ */ _decode(ZodRealError);
const encodeAsync = /* @__PURE__ */ _encodeAsync(ZodRealError);
const decodeAsync = /* @__PURE__ */ _decodeAsync(ZodRealError);
const safeEncode = /* @__PURE__ */ _safeEncode(ZodRealError);
const safeDecode = /* @__PURE__ */ _safeDecode(ZodRealError);
const safeEncodeAsync = /* @__PURE__ */ _safeEncodeAsync(ZodRealError);
const safeDecodeAsync = /* @__PURE__ */ _safeDecodeAsync(ZodRealError);

// ../../../../../usr/lib/deepseek-harness/node_modules/zod/v4/classic/schemas.js
function _ensureDefaultLocale() {
	if (!globalConfig.localeError) config(en_default());
}
function _ensureDefaultMemoizer() {
	if (!globalConfig.memoizer) config({ memoizer: memoizer() });
}
const ZodType = /*@__PURE__*/ $constructor("ZodType", (inst, def) => {
	_ensureDefaultLocale();
	$ZodType.init(inst, def);
	inst.def = def;
	inst.type = def.type;
	return inst;
}, {
	check(...chks) {
		const def = this.def;
		return this.clone(mergeDefs(def, { checks: [...def.checks ?? [], ...chks.map((ch) => typeof ch === "function" ? { _zod: {
			check: ch,
			def: { check: "custom" },
			onattach: []
		} } : ch)] }), { parent: true });
	},
	with(...chks) {
		return this.check(...chks);
	},
	clone(def, params) {
		return clone(this, def, params);
	},
	brand() {
		return this;
	},
	register(reg, meta) {
		reg.add(this, meta);
		return this;
	},
	refine(check, params) {
		return this.check(refine(check, params));
	},
	superRefine(refinement, params) {
		return this.check(superRefine(refinement, params));
	},
	overwrite(fn) {
		return this.check(_overwrite(fn));
	},
	optional() {
		return optional(this);
	},
	exactOptional() {
		return exactOptional(this);
	},
	nullable() {
		return nullable(this);
	},
	nullish() {
		return optional(nullable(this));
	},
	nonoptional(params) {
		return nonoptional(this, params);
	},
	array() {
		return array(this);
	},
	or(arg) {
		return union([this, arg]);
	},
	and(arg) {
		return intersection(this, arg);
	},
	transform(tx) {
		return pipe(this, transform(tx));
	},
	default(d) {
		return _default(this, d);
	},
	prefault(d) {
		return prefault(this, d);
	},
	catch(params) {
		return _catch(this, params);
	},
	pipe(target) {
		return pipe(this, target);
	},
	readonly() {
		return readonly(this);
	},
	describe(description) {
		const cl = this.clone();
		globalRegistry.add(cl, { description });
		return cl;
	},
	meta(...args) {
		if (args.length === 0) return globalRegistry.get(this);
		const cl = this.clone();
		globalRegistry.add(cl, args[0]);
		return cl;
	},
	isOptional() {
		return this.safeParse(void 0).success;
	},
	isNullable() {
		return this.safeParse(null).success;
	},
	apply(fn, ...args) {
		return args.length === 0 ? fn(this) : fn(this, ...args);
	},
	get "~standard"() {
		return hide(this, "~standard", {
			...standardProps(this),
			jsonSchema: {
				input: createStandardJSONSchemaMethod(this, "input"),
				output: createStandardJSONSchemaMethod(this, "output")
			}
		});
	},
	set "~standard"(value) {
		own(this, "~standard", value);
	},
	parse: function _parse(data, params) {
		return parse(this, data, params, { callee: _parse });
	},
	parseAsync: async function _parseAsync(data, params) {
		return await parseAsync(this, data, params, { callee: _parseAsync });
	},
	safeParse(data, params) {
		return safeParse(this, data, params);
	},
	async safeParseAsync(data, params) {
		return safeParseAsync(this, data, params);
	},
	get spa() {
		return this?.safeParseAsync;
	},
	set spa(value) {
		own(this, "spa", value);
	},
	validate(data, params) {
		return validate(this, data, params);
	},
	validateAsync(data, params) {
		return validateAsync$1(this, data, params);
	},
	encode: function _encode(data, params) {
		return encode(this, data, params, { callee: _encode });
	},
	decode: function _decode(data, params) {
		return decode(this, data, params, { callee: _decode });
	},
	encodeAsync: async function _encodeAsync(data, params) {
		return await encodeAsync(this, data, params, { callee: _encodeAsync });
	},
	decodeAsync: async function _decodeAsync(data, params) {
		return await decodeAsync(this, data, params, { callee: _decodeAsync });
	},
	safeEncode(data, params) {
		return safeEncode(this, data, params);
	},
	safeDecode(data, params) {
		return safeDecode(this, data, params);
	},
	async safeEncodeAsync(data, params) {
		return safeEncodeAsync(this, data, params);
	},
	async safeDecodeAsync(data, params) {
		return safeDecodeAsync(this, data, params);
	},
	toJSONSchema(params) {
		return createToJSONSchemaMethod(this, {})(params);
	},
	get description() {
		return globalRegistry.get(this)?.description;
	},
	get _def() {
		return this._zod.def;
	}
});
/** @internal */
const _ZodString = /*@__PURE__*/ $constructor("_ZodString", (inst, def) => {
	$ZodString.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => stringProcessor(inst, ctx, json, params);
}, /*@__PURE__*/ derived({
	format: (inst) => aggregateChecks(inst).format ?? null,
	minLength: (inst) => aggregateChecks(inst).minimum ?? null,
	maxLength: (inst) => aggregateChecks(inst).maximum ?? null
}, {
	regex(...args) {
		return this.check(_regex(...args));
	},
	includes(...args) {
		return this.check(_includes(...args));
	},
	startsWith(...args) {
		return this.check(_startsWith(...args));
	},
	endsWith(...args) {
		return this.check(_endsWith(...args));
	},
	min(...args) {
		return this.check(_minLength(...args));
	},
	max(...args) {
		return this.check(_maxLength(...args));
	},
	length(...args) {
		return this.check(_length(...args));
	},
	nonempty(...args) {
		return this.check(_minLength(1, ...args));
	},
	lowercase(params) {
		return this.check(_lowercase(params));
	},
	uppercase(params) {
		return this.check(_uppercase(params));
	},
	trim() {
		return this.check(_trim());
	},
	normalize(...args) {
		return this.check(_normalize(...args));
	},
	toLowerCase() {
		return this.check(_toLowerCase());
	},
	toUpperCase() {
		return this.check(_toUpperCase());
	},
	slugify() {
		return this.check(_slugify());
	}
}));
const ZodString = /*@__PURE__*/ $constructor("ZodString", (inst, def) => {
	$ZodString.init(inst, def);
	_ZodString.init(inst, def);
}, {
	email(params) {
		return this.check(_email(ZodEmail, params));
	},
	url(params) {
		return this.check(_url(ZodURL, params));
	},
	jwt(params) {
		return this.check(_jwt(ZodJWT, params));
	},
	emoji(params) {
		return this.check(_emoji(ZodEmoji, params));
	},
	guid(params) {
		return this.check(_guid(ZodGUID, params));
	},
	uuid(params) {
		return this.check(_uuid(ZodUUID, params));
	},
	uuidv4(params) {
		return this.check(_uuidv4(ZodUUID, params));
	},
	uuidv6(params) {
		return this.check(_uuidv6(ZodUUID, params));
	},
	uuidv7(params) {
		return this.check(_uuidv7(ZodUUID, params));
	},
	nanoid(params) {
		return this.check(_nanoid(ZodNanoID, params));
	},
	cuid(params) {
		return this.check(_cuid(ZodCUID, params));
	},
	cuid2(params) {
		return this.check(_cuid2(ZodCUID2, params));
	},
	ulid(params) {
		return this.check(_ulid(ZodULID, params));
	},
	base64(params) {
		return this.check(_base64(ZodBase64, params));
	},
	base64url(params) {
		return this.check(_base64url(ZodBase64URL, params));
	},
	xid(params) {
		return this.check(_xid(ZodXID, params));
	},
	ksuid(params) {
		return this.check(_ksuid(ZodKSUID, params));
	},
	ipv4(params) {
		return this.check(_ipv4(ZodIPv4, params));
	},
	ipv6(params) {
		return this.check(_ipv6(ZodIPv6, params));
	},
	cidrv4(params) {
		return this.check(_cidrv4(ZodCIDRv4, params));
	},
	cidrv6(params) {
		return this.check(_cidrv6(ZodCIDRv6, params));
	},
	e164(params) {
		return this.check(_e164(ZodE164, params));
	},
	datetime(params) {
		return this.check(_isoDateTime(ZodISODateTime, params));
	},
	date(params) {
		return this.check(_isoDate(ZodISODate, params));
	},
	time(params) {
		return this.check(_isoTime(ZodISOTime, params));
	},
	duration(params) {
		return this.check(_isoDuration(ZodISODuration, params));
	}
});
function string(params) {
	return _string(ZodString, params);
}
const ZodStringFormat = /*@__PURE__*/ $constructor("ZodStringFormat", (inst, def) => {
	$ZodStringFormat.init(inst, def);
	_ZodString.init(inst, def);
});
const ZodISODateTime = /*@__PURE__*/ $constructor("ZodISODateTime", (inst, def) => {
	$ZodISODateTime.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodISODate = /*@__PURE__*/ $constructor("ZodISODate", (inst, def) => {
	$ZodISODate.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodISOTime = /*@__PURE__*/ $constructor("ZodISOTime", (inst, def) => {
	$ZodISOTime.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodISODuration = /*@__PURE__*/ $constructor("ZodISODuration", (inst, def) => {
	$ZodISODuration.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodEmail = /*@__PURE__*/ $constructor("ZodEmail", (inst, def) => {
	$ZodEmail.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodGUID = /*@__PURE__*/ $constructor("ZodGUID", (inst, def) => {
	$ZodGUID.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodUUID = /*@__PURE__*/ $constructor("ZodUUID", (inst, def) => {
	$ZodUUID.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodURL = /*@__PURE__*/ $constructor("ZodURL", (inst, def) => {
	$ZodURL.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodEmoji = /*@__PURE__*/ $constructor("ZodEmoji", (inst, def) => {
	$ZodEmoji.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodNanoID = /*@__PURE__*/ $constructor("ZodNanoID", (inst, def) => {
	$ZodNanoID.init(inst, def);
	ZodStringFormat.init(inst, def);
});
/**
* @deprecated CUID v1 is deprecated by its authors due to information leakage
* (timestamps embedded in the id). Use {@link ZodCUID2} instead.
* See https://github.com/paralleldrive/cuid.
*/
const ZodCUID = /*@__PURE__*/ $constructor("ZodCUID", (inst, def) => {
	$ZodCUID.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodCUID2 = /*@__PURE__*/ $constructor("ZodCUID2", (inst, def) => {
	$ZodCUID2.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodULID = /*@__PURE__*/ $constructor("ZodULID", (inst, def) => {
	$ZodULID.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodXID = /*@__PURE__*/ $constructor("ZodXID", (inst, def) => {
	$ZodXID.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodKSUID = /*@__PURE__*/ $constructor("ZodKSUID", (inst, def) => {
	$ZodKSUID.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodIPv4 = /*@__PURE__*/ $constructor("ZodIPv4", (inst, def) => {
	$ZodIPv4.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodIPv6 = /*@__PURE__*/ $constructor("ZodIPv6", (inst, def) => {
	$ZodIPv6.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodCIDRv4 = /*@__PURE__*/ $constructor("ZodCIDRv4", (inst, def) => {
	$ZodCIDRv4.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodCIDRv6 = /*@__PURE__*/ $constructor("ZodCIDRv6", (inst, def) => {
	$ZodCIDRv6.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodBase64 = /*@__PURE__*/ $constructor("ZodBase64", (inst, def) => {
	$ZodBase64.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodBase64URL = /*@__PURE__*/ $constructor("ZodBase64URL", (inst, def) => {
	$ZodBase64URL.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodE164 = /*@__PURE__*/ $constructor("ZodE164", (inst, def) => {
	$ZodE164.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodJWT = /*@__PURE__*/ $constructor("ZodJWT", (inst, def) => {
	$ZodJWT.init(inst, def);
	ZodStringFormat.init(inst, def);
});
const ZodNumber = /*@__PURE__*/ $constructor("ZodNumber", (inst, def) => {
	$ZodNumber.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => numberProcessor(inst, ctx, json, params);
	inst.isFinite = true;
}, /*@__PURE__*/ derived({
	minValue: (inst) => {
		const { minimum, exclusiveMinimum } = aggregateChecks(inst);
		return Math.max(minimum ?? Number.NEGATIVE_INFINITY, exclusiveMinimum ?? Number.NEGATIVE_INFINITY);
	},
	maxValue: (inst) => {
		const { maximum, exclusiveMaximum } = aggregateChecks(inst);
		return Math.min(maximum ?? Number.POSITIVE_INFINITY, exclusiveMaximum ?? Number.POSITIVE_INFINITY);
	},
	isInt: (inst) => {
		const { isInt, multipleOf } = aggregateChecks(inst);
		return !!isInt || !!multipleOf?.some(Number.isSafeInteger);
	},
	format: (inst) => aggregateChecks(inst).format ?? null
}, {
	gt(value, params) {
		return this.check(_gt(value, params));
	},
	gte(value, params) {
		return this.check(_gte(value, params));
	},
	min(value, params) {
		return this.check(_gte(value, params));
	},
	lt(value, params) {
		return this.check(_lt(value, params));
	},
	lte(value, params) {
		return this.check(_lte(value, params));
	},
	max(value, params) {
		return this.check(_lte(value, params));
	},
	int(params) {
		return this.check(int(params));
	},
	safe(params) {
		return this.check(int(params));
	},
	positive(params) {
		return this.check(_gt(0, params));
	},
	nonnegative(params) {
		return this.check(_gte(0, params));
	},
	negative(params) {
		return this.check(_lt(0, params));
	},
	nonpositive(params) {
		return this.check(_lte(0, params));
	},
	multipleOf(value, params) {
		return this.check(_multipleOf(value, params));
	},
	step(value, params) {
		return this.check(_multipleOf(value, params));
	},
	finite() {
		return this;
	}
}));
function number(params) {
	return _number(ZodNumber, params);
}
const ZodNumberFormat = /*@__PURE__*/ $constructor("ZodNumberFormat", (inst, def) => {
	$ZodNumberFormat.init(inst, def);
	ZodNumber.init(inst, def);
});
function int(params) {
	return _int(ZodNumberFormat, params);
}
const ZodBoolean = /*@__PURE__*/ $constructor("ZodBoolean", (inst, def) => {
	$ZodBoolean.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => booleanProcessor(inst, ctx, json, params);
});
function boolean(params) {
	return _boolean(ZodBoolean, params);
}
const ZodUnknown = /*@__PURE__*/ $constructor("ZodUnknown", (inst, def) => {
	$ZodUnknown.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => unknownProcessor(inst, ctx, json, params);
});
function unknown() {
	return _unknown(ZodUnknown);
}
const ZodNever = /*@__PURE__*/ $constructor("ZodNever", (inst, def) => {
	$ZodNever.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => neverProcessor(inst, ctx, json, params);
});
function never(params) {
	return _never(ZodNever, params);
}
const ZodArray = /*@__PURE__*/ $constructor("ZodArray", (inst, def) => {
	_ensureDefaultMemoizer();
	$ZodArray.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => arrayProcessor(inst, ctx, json, params);
	inst.element = def.element;
}, {
	min(n, params) {
		return this.check(_minLength(n, params));
	},
	nonempty(params) {
		return this.check(_minLength(1, params));
	},
	max(n, params) {
		return this.check(_maxLength(n, params));
	},
	length(n, params) {
		return this.check(_length(n, params));
	},
	unwrap() {
		return this.element;
	}
});
function array(element, params) {
	return _array(ZodArray, element, params);
}
const ZodObject = /*@__PURE__*/ $constructor("ZodObject", (inst, def) => {
	_ensureDefaultMemoizer();
	$ZodObjectJIT.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => objectProcessor(inst, ctx, json, params);
	installLazyProp(inst, "shape", (self) => self._zod.def.shape, false);
}, {
	keyof() {
		return _enum(Object.keys(this._zod.def.shape));
	},
	catchall(catchall) {
		return this.clone(mergeDefs(this._zod.def, { catchall }));
	},
	passthrough() {
		return this.clone(mergeDefs(this._zod.def, { catchall: unknown() }));
	},
	loose() {
		return this.clone(mergeDefs(this._zod.def, { catchall: unknown() }));
	},
	strict() {
		return this.clone(mergeDefs(this._zod.def, { catchall: never() }));
	},
	strip() {
		return this.clone(mergeDefs(this._zod.def, { catchall: void 0 }));
	},
	extend(incoming) {
		return extend(this, incoming);
	},
	safeExtend(incoming) {
		return safeExtend(this, incoming);
	},
	merge(other) {
		return merge(this, other);
	},
	pick(mask) {
		return pick(this, mask);
	},
	omit(mask) {
		return omit(this, mask);
	},
	partial(...args) {
		return partial(ZodOptional, this, args[0]);
	},
	exactPartial(...args) {
		return partial(ZodExactOptional, this, args[0], "exactPartial");
	},
	required(...args) {
		return required(ZodNonOptional, this, args[0]);
	}
});
function object(shape, params) {
	const def = {
		type: "object",
		shape: shape ?? {},
		...normalizeParams(params)
	};
	return new ZodObject(def);
}
const ZodUnion = /*@__PURE__*/ $constructor("ZodUnion", (inst, def) => {
	$ZodUnion.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => unionProcessor(inst, ctx, json, params);
	inst.options = def.options;
});
function union(options, params) {
	return new ZodUnion({
		type: "union",
		options,
		...normalizeParams(params)
	});
}
const ZodIntersection = /*@__PURE__*/ $constructor("ZodIntersection", (inst, def) => {
	$ZodIntersection.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => intersectionProcessor(inst, ctx, json, params);
});
function intersection(left, right) {
	return new ZodIntersection({
		type: "intersection",
		left,
		right
	});
}
const ZodEnum = /*@__PURE__*/ $constructor("ZodEnum", (inst, def) => {
	$ZodEnum.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => enumProcessor(inst, ctx, json, params);
	inst.enum = def.entries;
	inst.options = [...inst._zod.values];
	const keys = new Set(Object.keys(def.entries));
	inst.extract = (values, params) => {
		const newEntries = {};
		for (const value of values) if (keys.has(value)) newEntries[value] = def.entries[value];
		else throw new Error(`Key ${value} not found in enum`);
		return new ZodEnum({
			...def,
			checks: [],
			...normalizeParams(params),
			entries: newEntries
		});
	};
	inst.exclude = (values, params) => {
		const newEntries = { ...def.entries };
		for (const value of values) if (keys.has(value)) delete newEntries[value];
		else throw new Error(`Key ${value} not found in enum`);
		return new ZodEnum({
			...def,
			checks: [],
			...normalizeParams(params),
			entries: newEntries
		});
	};
});
function _enum(values, params) {
	const entries = Array.isArray(values) ? Object.fromEntries(values.map((v) => [v, v])) : values;
	return new ZodEnum({
		type: "enum",
		entries,
		...normalizeParams(params)
	});
}
const ZodTransform = /*@__PURE__*/ $constructor("ZodTransform", (inst, def) => {
	_ensureDefaultMemoizer();
	$ZodTransform.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => transformProcessor(inst, ctx, json, params);
	inst._zod.parse = (payload, _ctx) => {
		if (_ctx.direction === "backward") throw new $ZodEncodeError(inst.constructor.name);
		payload.addIssue = (issue$1) => {
			if (typeof issue$1 === "string") payload.issues.push(issue(issue$1, payload.value, def));
			else {
				const _issue = issue$1;
				if (_issue.fatal) _issue.continue = false;
				_issue.code ?? (_issue.code = "custom");
				if (!("input" in _issue)) _issue.input = payload.value;
				_issue.inst ?? (_issue.inst = inst);
				payload.issues.push(issue(_issue));
			}
		};
		const output = def.transform(payload.value, payload);
		if (output instanceof Promise) return output.then((output) => {
			payload.value = output;
			return payload;
		});
		payload.value = output;
		return payload;
	};
});
function transform(fn) {
	return new ZodTransform({
		type: "transform",
		transform: fn
	});
}
const ZodOptional = /*@__PURE__*/ $constructor("ZodOptional", (inst, def) => {
	$ZodOptional.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
	inst.unwrap = () => inst._zod.def.innerType;
});
function optional(innerType) {
	return new ZodOptional({
		type: "optional",
		innerType
	});
}
const ZodExactOptional = /*@__PURE__*/ $constructor("ZodExactOptional", (inst, def) => {
	$ZodExactOptional.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
	inst.unwrap = () => inst._zod.def.innerType;
});
function exactOptional(innerType) {
	return new ZodExactOptional({
		type: "optional",
		innerType
	});
}
const ZodNullable = /*@__PURE__*/ $constructor("ZodNullable", (inst, def) => {
	$ZodNullable.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => nullableProcessor(inst, ctx, json, params);
	inst.unwrap = () => inst._zod.def.innerType;
});
function nullable(innerType) {
	return new ZodNullable({
		type: "nullable",
		innerType
	});
}
const ZodDefault = /*@__PURE__*/ $constructor("ZodDefault", (inst, def) => {
	$ZodDefault.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => defaultProcessor(inst, ctx, json, params);
	inst.unwrap = () => inst._zod.def.innerType;
	inst.removeDefault = inst.unwrap;
});
function _default(innerType, defaultValue) {
	return new ZodDefault({
		type: "default",
		innerType,
		get defaultValue() {
			return typeof defaultValue === "function" ? defaultValue() : shallowClone(defaultValue);
		}
	});
}
const ZodPrefault = /*@__PURE__*/ $constructor("ZodPrefault", (inst, def) => {
	$ZodPrefault.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => prefaultProcessor(inst, ctx, json, params);
	inst.unwrap = () => inst._zod.def.innerType;
});
function prefault(innerType, defaultValue) {
	return new ZodPrefault({
		type: "prefault",
		innerType,
		get defaultValue() {
			return typeof defaultValue === "function" ? defaultValue() : shallowClone(defaultValue);
		}
	});
}
const ZodNonOptional = /*@__PURE__*/ $constructor("ZodNonOptional", (inst, def) => {
	$ZodNonOptional.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => nonoptionalProcessor(inst, ctx, json, params);
	inst.unwrap = () => inst._zod.def.innerType;
});
function nonoptional(innerType, params) {
	return new ZodNonOptional({
		type: "nonoptional",
		innerType,
		...normalizeParams(params)
	});
}
const ZodCatch = /*@__PURE__*/ $constructor("ZodCatch", (inst, def) => {
	$ZodCatch.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => catchProcessor(inst, ctx, json, params);
	inst.unwrap = () => inst._zod.def.innerType;
	inst.removeCatch = inst.unwrap;
});
function _catch(innerType, catchValue) {
	return new ZodCatch({
		type: "catch",
		innerType,
		catchValue: typeof catchValue === "function" ? catchValue : constantCatch(catchValue)
	});
}
const ZodPipe = /*@__PURE__*/ $constructor("ZodPipe", (inst, def) => {
	$ZodPipe.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => pipeProcessor(inst, ctx, json, params);
	inst.in = def.in;
	inst.out = def.out;
});
function pipe(in_, out) {
	return new ZodPipe({
		type: "pipe",
		in: in_,
		out
	});
}
const ZodReadonly = /*@__PURE__*/ $constructor("ZodReadonly", (inst, def) => {
	$ZodReadonly.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => readonlyProcessor(inst, ctx, json, params);
	inst.unwrap = () => inst._zod.def.innerType;
});
function readonly(innerType) {
	return new ZodReadonly({
		type: "readonly",
		innerType
	});
}
const ZodCustom = /*@__PURE__*/ $constructor("ZodCustom", (inst, def) => {
	$ZodCustom.init(inst, def);
	ZodType.init(inst, def);
	inst._zod.processJSONSchema = (ctx, json, params) => customProcessor(inst, ctx, json, params);
});
function refine(fn, _params = {}) {
	return _refine(ZodCustom, fn, _params);
}
function superRefine(fn, params) {
	return _superRefine(fn, params);
}

// src/host/domain.ts
/**
* Durable storage domains for the usage ledger and trimmed pricing cache.
*
* `ai_usage` keeps the ledger tables (`buckets`, `cursors`) and, for backward
* compatibility with existing installations, the legacy global pricing slot
* plus an optional `pendingBatch` write-ahead log for ledger batches. Pricing
* lives in the independent `ai_usage_pricing` domain so routine ledger writes
* no longer rewrite the multi-megabyte catalog file.
*/
const modelCostSchema = object({
	input: number(),
	output: number(),
	cacheRead: number().optional(),
	cacheWrite: number().optional(),
	reasoning: number().optional()
}).strict();
const pricingModelEntrySchema = object({
	providerId: string(),
	providerName: string(),
	modelId: string(),
	name: string(),
	family: string().optional(),
	canonicalModelId: string().optional(),
	releaseDate: string().optional(),
	lastUpdated: string().optional(),
	cost: modelCostSchema.optional()
}).strict();
const hourBucketSchema = object({
	hourEpochMs: number().int().nonnegative(),
	provider: string(),
	model: string(),
	workdir: string().optional(),
	inputTokens: number().nonnegative(),
	outputTokens: number().nonnegative(),
	cacheReadTokens: number().nonnegative(),
	cacheWriteTokens: number().nonnegative(),
	reasoningTokens: number().nonnegative(),
	requests: number().nonnegative(),
	updatedAt: number()
}).strict();
const rawTokenUsageSchema = object({
	inputTokens: number().nonnegative().optional(),
	outputTokens: number().nonnegative().optional(),
	cacheReadTokens: number().nonnegative().optional(),
	cacheWriteTokens: number().nonnegative().optional(),
	reasoningTokens: number().nonnegative().optional()
}).strict();
const replacementSlotSchema = object({
	turn: number().int().nonnegative(),
	step: number().int().nonnegative(),
	usage: rawTokenUsageSchema,
	hourEpochMs: number().int().nonnegative(),
	provider: string(),
	model: string(),
	workdir: string().optional(),
	inferred: boolean().optional()
}).strict();
const sessionCursorSchema = object({
	sessionId: string(),
	lastSeq: number().int().min(-1),
	lastProvider: string().optional(),
	lastModel: string().optional(),
	replacement: replacementSlotSchema.optional(),
	replacementTracked: boolean().optional(),
	scannedEventCount: number().int().nonnegative().optional(),
	scannedSizeBytes: number().int().nonnegative().optional(),
	seedFingerprint: string().optional(),
	accountedEventFingerprints: array(string()).optional(),
	inheritedChecked: boolean().optional(),
	isSeeded: boolean().optional(),
	updatedAt: number()
}).strict();
const pendingLedgerBatchSchema = object({
	buckets: array(hourBucketSchema),
	cursors: array(sessionCursorSchema),
	deletedBucketKeys: array(string()).optional()
}).strict();
const pricingCatalogCacheSchema = object({
	etag: string().optional(),
	fetchedAt: number(),
	models: array(pricingModelEntrySchema)
}).strict();
const legacyUsageGlobalSchema = object({
	etag: string().optional(),
	fetchedAt: number(),
	models: array(pricingModelEntrySchema),
	pendingBatch: pendingLedgerBatchSchema.optional(),
	ledgerVersion: number().int().nonnegative().optional()
}).strict();
const bucketsTable = { valueSchema: hourBucketSchema };
const cursorsTable = { valueSchema: sessionCursorSchema };
/** Empty pricing cache: the initial value and the cleared state of the legacy slot. */
const EMPTY_PRICING_CACHE = {
	fetchedAt: 0,
	models: []
};
/**
* Ledger domain declaration (name, version, buckets/cursors tables unchanged).
* Its global slot stays declared for legacy pricing and the batch log.
*/
const aiUsageDomain = {
	name: "ai_usage",
	version: 1,
	tables: {
		buckets: bucketsTable,
		cursors: cursorsTable
	},
	global: {
		schema: legacyUsageGlobalSchema,
		initial: EMPTY_PRICING_CACHE
	}
};
/**
* Independent pricing catalog domain. Only catalog refreshes write this file;
* ledger increments never touch it.
*/
const aiUsagePricingDomain = {
	name: "ai_usage_pricing",
	version: 1,
	tables: {},
	global: {
		schema: pricingCatalogCacheSchema,
		initial: EMPTY_PRICING_CACHE
	}
};
/**
* Serializes every mutation of one `ai_usage` global. Reads go straight to
* the underlying domain handle; writes and read-modify-write updates run in
* submission order, so batch-log updates and legacy pricing clears never
* clobber one another.
*/
var LegacyGlobalPort = class {
	raw;
	chain = Promise.resolve();
	constructor(raw) {
		this.raw = raw;
	}
	get() {
		return this.raw.get();
	}
	set(value) {
		return this.enqueue(() => this.raw.set(value));
	}
	update(transform) {
		return this.enqueue(async () => {
			const current = this.raw.get();
			const next = transform(current);
			if (next !== current) await this.raw.set(next);
		});
	}
	enqueue(task) {
		const run = this.chain.then(task, task);
		this.chain = run.then(() => void 0, () => void 0);
		return run;
	}
};
/** Whether a cache value carries pricing data worth preserving. */
function hasPricingCacheData(cache) {
	return cache.models.length > 0 || cache.fetchedAt > 0 || cache.etag !== void 0;
}
/**
* Strip non-pricing fields (notably `pendingBatch`) and clone pricing data for
* the independent pricing domain.
* @param cache - legacy global or pricing cache value.
* @returns a plain pricing cache with `models` deep-cloned.
*/
function pricingFieldsOf(cache) {
	return {
		...cache.etag === void 0 ? {} : { etag: cache.etag },
		fetchedAt: cache.fetchedAt,
		models: structuredClone(cache.models)
	};
}
/**
* Cleared pricing fields that preserve any pending ledger batch log.
* @param current - current legacy global value.
* @returns empty pricing with the same optional `pendingBatch`.
*/
function clearedLegacyPricing(current) {
	return {
		fetchedAt: 0,
		models: [],
		...current.pendingBatch === void 0 ? {} : { pendingBatch: structuredClone(current.pendingBatch) },
		...current.ledgerVersion === void 0 ? {} : { ledgerVersion: current.ledgerVersion }
	};
}
/**
* Current legacy global with the pending batch log removed, preserving pricing
* fields and the ledger schema marker.
* @param current - current legacy global value.
* @returns a copy without `pendingBatch`.
*/
function clearedLegacyPendingBatch(current) {
	return {
		...current.etag === void 0 ? {} : { etag: current.etag },
		fetchedAt: current.fetchedAt,
		models: current.models,
		...current.ledgerVersion === void 0 ? {} : { ledgerVersion: current.ledgerVersion }
	};
}
/**
* Move the legacy `ai_usage` global pricing cache into `ai_usage_pricing`.
*
* The new domain is written and durably awaited first; the legacy global is
* cleared to {@link EMPTY_PRICING_CACHE} only after that succeeds. A failed
* copy leaves the legacy cache untouched and retryable; a failed clear leaves
* the copy in the new domain, so retrying clears the legacy slot without
* overwriting the new catalog. Only global handles are touched — ledger
* buckets and cursors are never modified or deleted.
* @param legacy - legacy `ai_usage` global handle.
* @param pricing - new `ai_usage_pricing` global handle.
* @returns what happened, and whether another attempt is still needed.
*/
async function migrateLegacyPricing(legacy, pricing) {
	const legacyCache = legacy.get();
	if (!hasPricingCacheData(legacyCache)) return {
		pending: false,
		migrated: false,
		cleared: false
	};
	let migrated = false;
	if (!hasPricingCacheData(pricing.get())) try {
		await pricing.set(pricingFieldsOf(legacyCache));
		migrated = true;
	} catch (error) {
		return {
			pending: true,
			migrated: false,
			cleared: false,
			error
		};
	}
	try {
		if (legacy.update !== void 0) await legacy.update((current) => hasPricingCacheData(current) ? clearedLegacyPricing(current) : current);
		else {
			const current = legacy.get();
			if (hasPricingCacheData(current)) await legacy.set(clearedLegacyPricing(current));
		}
	} catch (error) {
		return {
			pending: true,
			migrated,
			cleared: false,
			error
		};
	}
	return {
		pending: false,
		migrated,
		cleared: true
	};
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
function stripTrailingSeparators(value) {
	let current = value;
	while (current.length > 1 && /[\\/]$/u.test(current) && !isRootPath(current)) current = current.slice(0, -1);
	return current;
}
/**
* Common worktree layouts below a repository root. The marker must start at a
* path-segment boundary and be followed by a non-empty worktree name.
*/
const WORKTREE_PATH = /(^|[\\/])(?:\.agents[\\/]worktrees|\.worktrees|\.git[\\/]worktrees)[\\/][^\\/]+/iu;
function mergeWorktreePath(value) {
	const match = WORKTREE_PATH.exec(value);
	if (match === null) return value;
	const leading = match[1] ?? "";
	const markerStart = match.index + leading.length;
	if (markerStart === 0) return value;
	const prefix = stripTrailingSeparators(value.slice(0, markerStart));
	return prefix === "" ? value : prefix;
}
/**
* Normalize a raw working-directory path for ledger bucketing.
*
* - Missing, blank, or whitespace-only values normalize to `''` (uncategorized).
* - Trailing path separators are removed except for filesystem roots.
* - Worktree paths fold back to the main repository root using path patterns.
*   A `.git` worktree file that matches no pattern is resolved by the Host
*   filesystem resolver before this function sees it.
* @param raw - raw session cwd or workdir value.
* @returns normalized repository path, or `''` when uncategorized.
*/
function normalizeWorkdir(raw) {
	if (typeof raw !== "string") return "";
	const trimmed = raw.trim();
	if (trimmed === "") return "";
	return mergeWorktreePath(stripTrailingSeparators(trimmed));
}

// src/host/ledger.ts
/**
* Append-only usage ledger: UTC-hour buckets plus per-session cursors.
*
* The ledger is the Host's independent record of token consumption. It never
* removes or decrements rows when a session disappears; `(sessionId, seq)`
* idempotency lives in the persisted cursor (`lastSeq`).
*/
const HOUR_MS$2 = 36e5;
/** Provider/model placeholder used when neither the event nor the cursor knows the route. */
const UNKNOWN_PROVIDER = "unknown";
const UNKNOWN_MODEL = "unknown";
/** Current ledger layout version (`2` adds the workdir bucket dimension). */
const LEDGER_SCHEMA_VERSION = 2;
/**
* Deterministic bucket key. Uncategorized buckets keep the legacy
* `${hourEpochMs}|${provider}|${model}` key; categorized buckets append
* `\0${workdir}` so old ledger rows stay readable and overwritable in place.
*/
function hourBucketKey(hourEpochMs, provider, model, workdir) {
	const normalized = normalizeWorkdir(workdir);
	const base = `${hourEpochMs}|${provider}|${model}`;
	return normalized === "" ? base : `${base}\u0000${normalized}`;
}
function cloneBucket(bucket) {
	return { ...bucket };
}
function cloneCursor(cursor) {
	return {
		...cursor,
		...cursor.replacement === void 0 ? {} : { replacement: {
			...cursor.replacement,
			usage: { ...cursor.replacement.usage }
		} },
		...cursor.accountedEventFingerprints === void 0 ? {} : { accountedEventFingerprints: [...cursor.accountedEventFingerprints] }
	};
}
function clonePendingBatch(batch) {
	return {
		buckets: batch.buckets.map(cloneBucket),
		cursors: batch.cursors.map(cloneCursor),
		...batch.deletedBucketKeys === void 0 ? {} : { deletedBucketKeys: [...batch.deletedBucketKeys] }
	};
}
/**
* Recover an unfinished batch from the store's write-ahead log idempotently:
* upsert every absolute row snapshot (buckets, then cursors), then clear the
* log. A failure leaves the log in place so the next call retries from the
* same snapshot; recovery never touches pricing fields.
* @param store - ledger store whose pending log should be applied.
* @returns true when a pending batch was found and recovered.
*/
async function recoverPendingBatch(store) {
	if (typeof store.readPendingBatch !== "function") return false;
	const pending = store.readPendingBatch();
	if (pending === void 0) return false;
	for (const bucket of pending.buckets) await store.putBucket(cloneBucket(bucket));
	for (const cursor of pending.cursors) await store.putCursor(cloneCursor(cursor));
	if (typeof store.deleteBucket === "function") for (const key of pending.deletedBucketKeys ?? []) await store.deleteBucket(key);
	if (typeof store.clearPendingBatch !== "function") throw new Error("ledger store cannot clear a pending batch log");
	await store.clearPendingBatch();
	return true;
}
/**
* Ledger store over the `ai_usage` storage domain. Reads come from the domain's
* authoritative in-memory tables; writes resolve after backend durability.
*/
var StorageDomainLedgerStore = class {
	tables;
	constructor(tables) {
		this.tables = tables;
	}
	async load() {
		const buckets = [];
		for (const [, value] of this.tables.buckets.entries()) buckets.push({ ...value });
		const cursors = [];
		for (const [, value] of this.tables.cursors.entries()) cursors.push(cloneCursor(value));
		return {
			buckets,
			cursors
		};
	}
	async putBucket(bucket) {
		await this.tables.buckets.put(hourBucketKey(bucket.hourEpochMs, bucket.provider, bucket.model, bucket.workdir), bucket);
	}
	async putCursor(cursor) {
		await this.tables.cursors.put(cursor.sessionId, cursor);
	}
	async deleteBucket(key) {
		await this.tables.buckets.delete?.(key);
	}
	getSchemaVersion() {
		return this.tables.global.get().ledgerVersion;
	}
	async setSchemaVersion(version) {
		await this.updateGlobal((current) => ({
			...current,
			ledgerVersion: version
		}));
	}
	readPendingBatch() {
		const pending = this.tables.global.get().pendingBatch;
		return pending === void 0 ? void 0 : clonePendingBatch(pending);
	}
	async putPendingBatch(batch) {
		const snapshot = clonePendingBatch(batch);
		await this.updateGlobal((current) => ({
			...current,
			pendingBatch: snapshot
		}));
	}
	async clearPendingBatch() {
		await this.updateGlobal((current) => {
			if (current.pendingBatch === void 0) return current;
			return clearedLegacyPendingBatch(current);
		});
	}
	async updateGlobal(transform) {
		if (this.tables.global.update !== void 0) {
			await this.tables.global.update(transform);
			return;
		}
		const current = this.tables.global.get();
		const next = transform(current);
		if (next !== current) await this.tables.global.set(next);
	}
};
/** Default delay between background drain retries after a storage failure. */
const DEFAULT_RETRY_DELAY_MS = 1e3;
function cleanLabel(value) {
	if (typeof value !== "string") return void 0;
	const trimmed = value.trim();
	return trimmed === "" ? void 0 : trimmed;
}
function nonNegative(value) {
	if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
	return value;
}
function sanitizedUsage(usage) {
	return {
		inputTokens: nonNegative(usage.inputTokens),
		outputTokens: nonNegative(usage.outputTokens),
		cacheReadTokens: nonNegative(usage.cacheReadTokens),
		cacheWriteTokens: nonNegative(usage.cacheWriteTokens),
		reasoningTokens: nonNegative(usage.reasoningTokens)
	};
}
/**
* Stable short fingerprint of one usage event. Fork-inherited events are
* copied verbatim, so equal fingerprints identify the same event across
* sessions in one tree; branch-local events with different content (even at
* the same seq) stay distinct. Combine with the session's `seedFingerprint`.
* @param input - event identity fields.
* @returns the first 16 hex characters of the SHA-256 digest.
*/
function usageEventFingerprint(input) {
	const usage = sanitizedUsage(input.usage);
	const payload = JSON.stringify([
		Number.isFinite(input.seq) ? input.seq : null,
		Number.isFinite(input.time) ? input.time : null,
		input.type,
		cleanLabel(input.provider) ?? null,
		cleanLabel(input.model) ?? null,
		input.turn ?? null,
		input.step ?? null,
		usage.inputTokens,
		usage.outputTokens,
		usage.cacheReadTokens,
		usage.cacheWriteTokens,
		usage.reasoningTokens,
		input.finish === true
	]);
	return createHash("sha256").update(payload).digest("hex").slice(0, 16);
}
/** `undefined` unless both coordinates are valid non-negative integers. */
function replacementCoords(turn, step) {
	if (typeof turn !== "number" || !Number.isInteger(turn) || turn < 0) return void 0;
	if (typeof step !== "number" || !Number.isInteger(step) || step < 0) return void 0;
	return {
		turn,
		step
	};
}
/** Subtract one recorded settlement from a bucket (replacement semantics). */
function removeUsage(bucket, usage) {
	return {
		...bucket,
		inputTokens: Math.max(0, bucket.inputTokens - nonNegative(usage.inputTokens)),
		outputTokens: Math.max(0, bucket.outputTokens - nonNegative(usage.outputTokens)),
		cacheReadTokens: Math.max(0, bucket.cacheReadTokens - nonNegative(usage.cacheReadTokens)),
		cacheWriteTokens: Math.max(0, bucket.cacheWriteTokens - nonNegative(usage.cacheWriteTokens)),
		reasoningTokens: Math.max(0, bucket.reasoningTokens - nonNegative(usage.reasoningTokens)),
		requests: Math.max(0, bucket.requests - 1)
	};
}
/**
* Whether a bucket can fully contain one settlement's contribution. A bucket
* with a single request must match every token count exactly; with several
* requests it only has to be at least as large as the contribution.
*/
function bucketCanContainUsage(bucket, usage) {
	const expected = sanitizedUsage(usage);
	if (bucket.requests < 1 || bucket.inputTokens < expected.inputTokens || bucket.outputTokens < expected.outputTokens || bucket.cacheReadTokens < expected.cacheReadTokens || bucket.cacheWriteTokens < expected.cacheWriteTokens || bucket.reasoningTokens < expected.reasoningTokens) return false;
	if (bucket.requests !== 1) return true;
	return bucket.inputTokens === expected.inputTokens && bucket.outputTokens === expected.outputTokens && bucket.cacheReadTokens === expected.cacheReadTokens && bucket.cacheWriteTokens === expected.cacheWriteTokens && bucket.reasoningTokens === expected.reasoningTokens;
}
/**
* Whether `previous` may be subtracted from the bucket at `key`.
*
* An inferred slot was rebuilt from history with the current workdir
* resolver, which may no longer resolve the same workdir as when the sample
* was recorded. Require the target bucket to contain the contribution and to
* be the only bucket at that hour and route able to do so; otherwise a
* deleted or unrelated session's bucket could be deducted.
*/
function canSubtractReplacement(buckets, key, previous) {
	const target = buckets.get(key);
	if (target === void 0 || !bucketCanContainUsage(target, previous.usage)) return false;
	if (previous.inferred !== true) return true;
	let candidates = 0;
	for (const bucket of buckets.values()) {
		if (bucket.hourEpochMs !== previous.hourEpochMs || bucket.provider !== previous.provider || bucket.model !== previous.model || !bucketCanContainUsage(bucket, previous.usage)) continue;
		candidates += 1;
		if (candidates > 1) return false;
	}
	return candidates === 1;
}
function scanWatermarkValue(value) {
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return void 0;
	return Math.floor(value);
}
function sameStringArray(left, right) {
	if (left === right) return true;
	if (left === void 0 || right === void 0) return false;
	if (left.length !== right.length) return false;
	for (let index = 0; index < left.length; index += 1) if (left[index] !== right[index]) return false;
	return true;
}
function mergeFingerprints(existing, added) {
	if (existing === void 0 && added === void 0) return void 0;
	const result = [...existing ?? []];
	for (const fingerprint of added ?? []) if (!result.includes(fingerprint)) result.push(fingerprint);
	return result;
}
/**
* In-memory authoritative ledger with a coalescing durable write queue.
*
* Memory is updated synchronously inside {@link recordEvent} so back-to-back
* calls for one session observe each other's cursors; the returned promise
* settles after the dirty state it contributed to has been drained.
*
* Dirty buckets and cursors are coalesced by key and drained serially: one
* drain snapshots the latest dirty values, writes every bucket first and every
* cursor second, and loops if new dirt arrived meanwhile. Storing pricing in a
* separate domain keeps each ledger write small; coalescing keeps bursts of
* events from turning into one whole-file write per event. Failed writes stay
* dirty and are retried, so no accepted event is silently dropped.
*/
var UsageLedger = class UsageLedger {
	store;
	buckets = /* @__PURE__ */ new Map();
	cursors = /* @__PURE__ */ new Map();
	dirtyBuckets = /* @__PURE__ */ new Map();
	dirtyCursors = /* @__PURE__ */ new Map();
	clock;
	onError;
	retryDelayMs;
	backfilling = false;
	workdirBackfillPending = false;
	/** Staging ledger built by a workdir backfill; readable rows stay on `buckets`/`cursors` until commit. */
	backfillBuckets;
	backfillCursors;
	backfillBaseline;
	backfillCursorSnapshot;
	backfillDeducted;
	/** Sessions present in the workdir backfill scan; old cursors for others remain authoritative. */
	backfillListedSessions;
	/** Isolated route/replacement state for older inherited prefix replay per session. */
	prefixReplays = /* @__PURE__ */ new Map();
	previousBucketKeys = /* @__PURE__ */ new Set();
	activeBatch;
	activeDrain;
	retryTimer;
	scheduled = false;
	waiters = [];
	disposed = false;
	lastErrorMessage;
	constructor(store, options = {}) {
		this.store = store;
		this.clock = options.now ?? (() => Date.now());
		this.onError = options.onError;
		this.retryDelayMs = options.retryDelayMs ?? 1e3;
	}
	/**
	* Create a ledger and load its persisted buckets and cursors.
	* @param store - persistence backend.
	* @param options - clock and error sink.
	* @returns a ready ledger.
	*/
	static async create(store, options = {}) {
		const ledger = new UsageLedger(store, options);
		if (options.recoverPendingBatch !== false) await recoverPendingBatch(store);
		await ledger.load();
		if (typeof store.getSchemaVersion === "function" && typeof store.setSchemaVersion === "function") {
			const version = store.getSchemaVersion();
			if (version === void 0 || version < 2) {
				if (ledger.buckets.size === 0) await store.setSchemaVersion(2);
				else ledger.workdirBackfillPending = true;
			}
		}
		return ledger;
	}
	/** Load/reload buckets and cursors from the store, replacing memory. */
	async load() {
		const snapshot = await this.store.load();
		this.backfilling = false;
		this.backfillBuckets = void 0;
		this.backfillCursors = void 0;
		this.backfillBaseline = void 0;
		this.backfillCursorSnapshot = void 0;
		this.backfillDeducted = void 0;
		this.backfillListedSessions = void 0;
		this.prefixReplays.clear();
		this.previousBucketKeys.clear();
		this.dirtyBuckets.clear();
		this.dirtyCursors.clear();
		this.buckets = /* @__PURE__ */ new Map();
		this.cursors = /* @__PURE__ */ new Map();
		for (const bucket of snapshot.buckets) this.buckets.set(hourBucketKey(bucket.hourEpochMs, bucket.provider, bucket.model, bucket.workdir), cloneBucket(bucket));
		for (const cursor of snapshot.cursors) this.cursors.set(cursor.sessionId, cloneCursor(cursor));
	}
	/** Number of hour buckets currently held. */
	get bucketCount() {
		return this.buckets.size;
	}
	/** Last persistence error message, if any. */
	get lastError() {
		return this.lastErrorMessage;
	}
	/** True when a legacy ledger still needs its one-time workdir backfill. */
	get needsWorkdirBackfill() {
		return this.workdirBackfillPending;
	}
	/** True while a backfill scan is accumulating in-memory without persistence. */
	get isBackfilling() {
		return this.backfilling;
	}
	/** Defensive copy of all buckets (used by query and tests). */
	listBuckets() {
		return [...this.buckets.values()].map(cloneBucket);
	}
	/** Copy of one session cursor, if known. */
	getCursor(sessionId) {
		const cursor = this.cursors.get(sessionId);
		return cursor === void 0 ? void 0 : cloneCursor(cursor);
	}
	/** Copy of one bucket by key (workdir omitted/blank selects uncategorized). */
	getBucket(hourEpochMs, provider, model, workdir) {
		const bucket = this.buckets.get(hourBucketKey(hourEpochMs, provider, model, workdir));
		return bucket === void 0 ? void 0 : cloneBucket(bucket);
	}
	/**
	* Start an isolated replay of an older inherited prefix. Its route and
	* replacement slot are transient and never read from or written to the
	* session cursor's newer live context.
	*/
	beginIsolatedPrefixReplay(sessionId) {
		const id = cleanLabel(sessionId);
		if (id !== void 0) this.prefixReplays.set(id, {});
	}
	/** Discard the temporary isolated prefix context after a scan pass. */
	endIsolatedPrefixReplay(sessionId) {
		const id = cleanLabel(sessionId);
		if (id !== void 0) this.prefixReplays.delete(id);
	}
	ensurePrefixReplayState(sessionId) {
		let state = this.prefixReplays.get(sessionId);
		if (state === void 0) {
			state = {};
			this.prefixReplays.set(sessionId, state);
		}
		return state;
	}
	/** Number of dirty bucket/cursor keys waiting for persistence. */
	get pendingWrites() {
		const active = this.activeBatch;
		return (active === void 0 ? 0 : Math.max(1, active.batch.buckets.length - active.bucketIndex + (active.batch.cursors.length - active.cursorIndex))) + this.dirtyBuckets.size + this.dirtyCursors.size;
	}
	/**
	* Record one usage event. Events whose seq was already accounted for are
	* ignored, making history scans and real-time delivery idempotent.
	*
	* Missing provider/model fall back to the session cursor's `lastProvider` /
	* `lastModel`, then to `unknown`. Rows otherwise only accumulate; the sole
	* correcting write replaces the sample of an earlier same-`(turn, step)`
	* settlement, matching token-meter v3.
	* @param event - usage event with session id, seq, time, and route.
	* @returns whether the event was newly recorded, plus the updated rows.
	*/
	recordEvent(event) {
		if (this.disposed) return Promise.reject(/* @__PURE__ */ new Error("usage ledger is disposed"));
		const sessionId = cleanLabel(event.sessionId);
		if (sessionId === void 0) return Promise.resolve({ recorded: false });
		if (!Number.isFinite(event.seq) || event.seq < 0) return Promise.resolve({ recorded: false });
		const buckets = this.backfillBuckets ?? this.buckets;
		const cursors = this.backfillCursors ?? this.cursors;
		const cursor = cursors.get(sessionId);
		const eventProvider = cleanLabel(event.provider);
		const eventModel = cleanLabel(event.model);
		const olderCursor = cursor !== void 0 && event.seq < cursor.lastSeq ? cursor : void 0;
		const isolatedPrefix = event.isolatedPrefix === true && olderCursor !== void 0;
		const prefixState = isolatedPrefix ? this.ensurePrefixReplayState(sessionId) : void 0;
		const provider = eventProvider ?? (prefixState === void 0 ? cursor?.lastProvider : prefixState.provider) ?? "unknown";
		const model = eventModel ?? (prefixState === void 0 ? cursor?.lastModel : prefixState.model) ?? "unknown";
		if (prefixState !== void 0) {
			if (eventProvider !== void 0) prefixState.provider = eventProvider;
			if (eventModel !== void 0) prefixState.model = eventModel;
		}
		const nextProvider = olderCursor === void 0 ? provider : olderCursor.lastProvider;
		const nextModel = olderCursor === void 0 ? model : olderCursor.lastModel;
		const now = this.clock();
		const usage = sanitizedUsage(event.usage ?? {});
		const eventFingerprint = typeof event.eventType === "string" && event.eventType !== "" ? usageEventFingerprint({
			seq: event.seq,
			time: event.time,
			type: event.eventType,
			...event.turn === void 0 ? {} : { turn: event.turn },
			...event.step === void 0 ? {} : { step: event.step },
			usage,
			finish: event.closesReplacement === true,
			...eventProvider === void 0 ? {} : { provider: eventProvider },
			...eventModel === void 0 ? {} : { model: eventModel }
		}) : void 0;
		const seedFingerprint = cleanLabel(event.seedFingerprint) ?? cursor?.seedFingerprint;
		const isSeeded = event.isSeeded ?? cursor?.isSeeded;
		const alreadyAccounted = eventFingerprint !== void 0 && cursor?.accountedEventFingerprints?.includes(eventFingerprint) === true;
		if (cursor !== void 0 && event.seq <= cursor.lastSeq) {
			if (!(event.skipAccounting === true || event.allowBelowLastSeq === true && eventFingerprint !== void 0 && !alreadyAccounted)) return Promise.resolve({ recorded: false });
		}
		if (alreadyAccounted) return Promise.resolve({ recorded: false });
		if (event.skipAccounting === true || seedFingerprint !== void 0 && eventFingerprint !== void 0 && this.isUsageEventAccountedElsewhere(seedFingerprint, eventFingerprint, sessionId, isSeeded)) {
			const replacementTracked = cursor === void 0 || cursor.lastSeq < 0 || cursor.replacementTracked === true;
			const skippedCursor = {
				sessionId,
				lastSeq: Math.max(cursor?.lastSeq ?? -1, event.seq),
				...nextProvider === void 0 ? {} : { lastProvider: nextProvider },
				...nextModel === void 0 ? {} : { lastModel: nextModel },
				...cursor?.replacement === void 0 ? {} : { replacement: cursor.replacement },
				...replacementTracked ? { replacementTracked: true } : {},
				...cursor?.scannedEventCount === void 0 ? {} : { scannedEventCount: cursor.scannedEventCount },
				...cursor?.scannedSizeBytes === void 0 ? {} : { scannedSizeBytes: cursor.scannedSizeBytes },
				...seedFingerprint === void 0 ? {} : { seedFingerprint },
				accountedEventFingerprints: cursor?.accountedEventFingerprints ?? [],
				...cursor?.inheritedChecked === void 0 ? {} : { inheritedChecked: cursor.inheritedChecked },
				...isSeeded === void 0 ? {} : { isSeeded },
				updatedAt: now
			};
			cursors.set(sessionId, skippedCursor);
			const result = {
				recorded: false,
				duplicate: true,
				cursor: cloneCursor(skippedCursor)
			};
			if (this.backfilling) {
				const previousLastSeq = this.backfillCursorSnapshot?.get(sessionId);
				if (previousLastSeq !== void 0 && event.seq <= previousLastSeq) {
					const time = Number.isFinite(event.time) ? event.time : now;
					this.addBackfillDeduction(Math.floor(time / HOUR_MS$2) * HOUR_MS$2, provider, model, usage, now);
				}
			}
			return Promise.resolve(result);
		}
		const workdir = normalizeWorkdir(event.workdir);
		const time = Number.isFinite(event.time) ? event.time : now;
		const hourEpochMs = Math.floor(time / HOUR_MS$2) * HOUR_MS$2;
		const key = hourBucketKey(hourEpochMs, provider, model, workdir);
		const coords = replacementCoords(event.turn, event.step);
		const suppressCursorSlot = olderCursor !== void 0 && !isolatedPrefix;
		const contextReplacement = isolatedPrefix ? prefixState?.replacement : cursor?.replacement;
		const previous = suppressCursorSlot || coords === void 0 ? void 0 : contextReplacement !== void 0 && contextReplacement.turn === coords.turn && contextReplacement.step === coords.step ? contextReplacement : void 0;
		let correctedKey;
		if (previous !== void 0) {
			const previousKey = hourBucketKey(previous.hourEpochMs, previous.provider, previous.model, previous.workdir);
			const previousBucket = buckets.get(previousKey);
			if (previousBucket !== void 0 && canSubtractReplacement(buckets, previousKey, previous)) {
				buckets.set(previousKey, removeUsage(previousBucket, previous.usage));
				correctedKey = previousKey;
			}
		}
		const existing = buckets.get(key);
		const bucket = {
			hourEpochMs,
			provider,
			model,
			...workdir === "" ? {} : { workdir },
			inputTokens: (existing?.inputTokens ?? 0) + usage.inputTokens,
			outputTokens: (existing?.outputTokens ?? 0) + usage.outputTokens,
			cacheReadTokens: (existing?.cacheReadTokens ?? 0) + usage.cacheReadTokens,
			cacheWriteTokens: (existing?.cacheWriteTokens ?? 0) + usage.cacheWriteTokens,
			reasoningTokens: (existing?.reasoningTokens ?? 0) + usage.reasoningTokens,
			requests: (existing?.requests ?? 0) + 1,
			updatedAt: now
		};
		const computedReplacement = coords === void 0 ? contextReplacement : event.closesReplacement === true ? void 0 : {
			turn: coords.turn,
			step: coords.step,
			usage,
			hourEpochMs,
			provider,
			model,
			...workdir === "" ? {} : { workdir }
		};
		if (isolatedPrefix && prefixState !== void 0) prefixState.replacement = computedReplacement;
		const cursorReplacement = olderCursor !== void 0 ? cursor?.replacement : computedReplacement;
		const replacementTracked = olderCursor !== void 0 ? olderCursor.replacementTracked === true : cursor === void 0 || cursor.lastSeq < 0 || cursor.replacementTracked === true;
		let accountedEventFingerprints = cursor?.accountedEventFingerprints;
		if (eventFingerprint !== void 0) {
			if (accountedEventFingerprints === void 0) accountedEventFingerprints = [eventFingerprint];
			else if (!accountedEventFingerprints.includes(eventFingerprint)) accountedEventFingerprints = [...accountedEventFingerprints, eventFingerprint];
		}
		const nextCursor = {
			sessionId,
			lastSeq: Math.max(cursor?.lastSeq ?? -1, event.seq),
			...nextProvider === void 0 ? {} : { lastProvider: nextProvider },
			...nextModel === void 0 ? {} : { lastModel: nextModel },
			...cursorReplacement === void 0 ? {} : { replacement: cursorReplacement },
			...replacementTracked ? { replacementTracked: true } : {},
			...cursor?.scannedEventCount === void 0 ? {} : { scannedEventCount: cursor.scannedEventCount },
			...cursor?.scannedSizeBytes === void 0 ? {} : { scannedSizeBytes: cursor.scannedSizeBytes },
			...seedFingerprint === void 0 ? {} : { seedFingerprint },
			...accountedEventFingerprints === void 0 ? {} : { accountedEventFingerprints },
			...cursor?.inheritedChecked === void 0 ? {} : { inheritedChecked: cursor.inheritedChecked },
			...isSeeded === void 0 ? {} : { isSeeded },
			updatedAt: now
		};
		buckets.set(key, bucket);
		cursors.set(sessionId, nextCursor);
		const result = {
			recorded: true,
			bucketKey: key,
			bucket: cloneBucket(bucket),
			cursor: cloneCursor(nextCursor)
		};
		if (this.backfilling) {
			const previousLastSeq = this.backfillCursorSnapshot?.get(sessionId);
			if (previousLastSeq !== void 0 && event.seq <= previousLastSeq) this.addBackfillDeduction(hourEpochMs, provider, model, usage, now);
			return Promise.resolve(result);
		}
		if (correctedKey !== void 0 && correctedKey !== key) {
			const adjusted = buckets.get(correctedKey);
			if (adjusted !== void 0) this.dirtyBuckets.set(correctedKey, adjusted);
		}
		this.dirtyBuckets.set(key, bucket);
		this.dirtyCursors.set(sessionId, nextCursor);
		const drained = this.waitForDrain();
		this.requestPump();
		return drained.then(() => result);
	}
	/**
	* Close a session's replacement slot when DSH logs `llm/retry-started`.
	* Like token-meter v3, the already-recorded settlement stays in the totals
	* and the next attempt in the step is added instead of replacing it.
	*
	* Events at or behind the session's last accounted seq are ignored so a
	* history rescan cannot clear a newer slot. The retry event does not
	* advance `lastSeq` (only usage settlements do).
	* @param sessionId - session owning the retry event.
	* @param turn - retry turn coordinate.
	* @param step - retry step coordinate.
	* @param seq - retry event seq.
	* @param options - pass `isolatedPrefix` to close only the temporary prefix slot.
	*/
	clearReplacementSlot(sessionId, turn, step, seq, options = {}) {
		if (this.disposed) return Promise.reject(/* @__PURE__ */ new Error("usage ledger is disposed"));
		const id = cleanLabel(sessionId);
		const coords = replacementCoords(turn, step);
		if (id === void 0 || coords === void 0) return Promise.resolve();
		if (!Number.isFinite(seq) || seq < 0) return Promise.resolve();
		if (options.isolatedPrefix === true) {
			const state = this.ensurePrefixReplayState(id);
			const replacement = state.replacement;
			if (replacement !== void 0 && replacement.turn === coords.turn && replacement.step === coords.step) state.replacement = void 0;
			return Promise.resolve();
		}
		const cursors = this.backfillCursors ?? this.cursors;
		const existing = cursors.get(id);
		if (existing === void 0 || seq <= existing.lastSeq) return Promise.resolve();
		const replacement = existing.replacement;
		if (replacement === void 0 || replacement.turn !== coords.turn || replacement.step !== coords.step) return Promise.resolve();
		const { replacement: _closed, ...rest } = existing;
		const cursor = {
			...rest,
			updatedAt: this.clock()
		};
		cursors.set(id, cursor);
		if (this.backfilling) return Promise.resolve();
		this.dirtyCursors.set(id, cursor);
		const drained = this.waitForDrain();
		this.requestPump();
		return drained;
	}
	/**
	* Upgrade a legacy cursor's replacement-slot state from its already
	* accounted history. The caller derives `replacement` by replaying events
	* at or before `lastSeq` without recording them, so no bucket contribution
	* is added or removed here: only the cursor gains the active slot and the
	* `replacementTracked` marker. The stored slot is marked `inferred`, so a
	* later deduction only applies after verifying the target bucket actually
	* holds that contribution.
	*
	* A cursor whose `lastSeq` no longer matches, that is already tracked, or
	* that belongs to a session whose history is being rebuilt is left alone.
	* @param sessionId - session whose legacy cursor is upgraded.
	* @param lastSeq - cursor `lastSeq` the derivation was based on.
	* @param replacement - active slot at `lastSeq`, if any.
	*/
	adoptLegacyReplacementSlot(sessionId, lastSeq, replacement) {
		if (this.disposed) return Promise.reject(/* @__PURE__ */ new Error("usage ledger is disposed"));
		if (this.backfilling) return Promise.resolve();
		const id = cleanLabel(sessionId);
		if (id === void 0 || !Number.isFinite(lastSeq) || lastSeq < 0) return Promise.resolve();
		const existing = this.cursors.get(id);
		if (existing === void 0 || existing.lastSeq !== lastSeq || existing.replacementTracked === true) return Promise.resolve();
		const { replacement: _previous, ...rest } = existing;
		const cursor = {
			...rest,
			...replacement === void 0 ? {} : { replacement: {
				...replacement,
				inferred: true
			} },
			replacementTracked: true,
			updatedAt: this.clock()
		};
		this.cursors.set(id, cursor);
		this.dirtyCursors.set(id, cursor);
		const drained = this.waitForDrain();
		this.requestPump();
		return drained;
	}
	/**
	* Learn a session's route without accounting usage (e.g. an
	* `assistant/message` whose adapter reported no usage).
	* @param sessionId - session whose cursor is updated.
	* @param provider - observed provider id.
	* @param model - observed model id.
	* @param seq - event sequence, when replaying history. A stale event
	*   (`seq <= cursor.lastSeq`) never overwrites an already observed route.
	* @param options - pass `isolatedPrefix` to update only the temporary prefix route.
	*/
	observeRoute(sessionId, provider, model, seq, options = {}) {
		if (this.disposed) return Promise.reject(/* @__PURE__ */ new Error("usage ledger is disposed"));
		const id = cleanLabel(sessionId);
		const nextProvider = cleanLabel(provider);
		const nextModel = cleanLabel(model);
		if (id === void 0 || nextProvider === void 0 && nextModel === void 0) return Promise.resolve();
		if (options.isolatedPrefix === true) {
			const state = this.ensurePrefixReplayState(id);
			if (nextProvider !== void 0) state.provider = nextProvider;
			if (nextModel !== void 0) state.model = nextModel;
			return Promise.resolve();
		}
		const cursors = this.backfillCursors ?? this.cursors;
		const existing = cursors.get(id);
		if (seq !== void 0 && existing !== void 0 && Number.isFinite(seq) && seq <= existing.lastSeq && (existing.lastProvider !== void 0 || existing.lastModel !== void 0)) return Promise.resolve();
		const lastProvider = nextProvider ?? existing?.lastProvider;
		const lastModel = nextModel ?? existing?.lastModel;
		if (existing !== void 0 && existing.lastProvider === lastProvider && existing.lastModel === lastModel) return Promise.resolve();
		const cursor = {
			sessionId: id,
			lastSeq: existing?.lastSeq ?? -1,
			...lastProvider === void 0 ? {} : { lastProvider },
			...lastModel === void 0 ? {} : { lastModel },
			...existing?.replacement === void 0 ? {} : { replacement: existing.replacement },
			...existing?.replacementTracked === void 0 ? {} : { replacementTracked: existing.replacementTracked },
			...existing?.scannedEventCount === void 0 ? {} : { scannedEventCount: existing.scannedEventCount },
			...existing?.scannedSizeBytes === void 0 ? {} : { scannedSizeBytes: existing.scannedSizeBytes },
			...existing?.seedFingerprint === void 0 ? {} : { seedFingerprint: existing.seedFingerprint },
			...existing?.accountedEventFingerprints === void 0 ? {} : { accountedEventFingerprints: [...existing.accountedEventFingerprints] },
			...existing?.inheritedChecked === void 0 ? {} : { inheritedChecked: existing.inheritedChecked },
			...existing?.isSeeded === void 0 ? {} : { isSeeded: existing.isSeeded },
			updatedAt: this.clock()
		};
		cursors.set(id, cursor);
		if (this.backfilling) return Promise.resolve();
		this.dirtyCursors.set(id, cursor);
		const drained = this.waitForDrain();
		this.requestPump();
		return drained;
	}
	/**
	* Record the persisted-artifact watermark of a fully scanned session. The
	* cursor is created (with `lastSeq: -1`) when the session has no usage
	* events yet, so unchanged sessions can be skipped on the next startup, and
	* the watermark rides the same coalescing batch/WAL path as ledger writes.
	* @param sessionId - session whose cursor is updated.
	* @param watermark - persisted event count and/or byte size observed by the scan.
	*/
	markSessionScanned(sessionId, watermark) {
		if (this.disposed) return Promise.reject(/* @__PURE__ */ new Error("usage ledger is disposed"));
		const id = cleanLabel(sessionId);
		if (id === void 0) return Promise.resolve();
		const eventCount = scanWatermarkValue(watermark.eventCount);
		const sizeBytes = scanWatermarkValue(watermark.sizeBytes);
		if (eventCount === void 0 && sizeBytes === void 0) return Promise.resolve();
		const cursors = this.backfillCursors ?? this.cursors;
		const existing = cursors.get(id);
		const cursor = {
			sessionId: id,
			lastSeq: existing?.lastSeq ?? -1,
			...existing?.lastProvider === void 0 ? {} : { lastProvider: existing.lastProvider },
			...existing?.lastModel === void 0 ? {} : { lastModel: existing.lastModel },
			...existing?.replacement === void 0 ? {} : { replacement: existing.replacement },
			...existing?.replacementTracked === void 0 ? {} : { replacementTracked: existing.replacementTracked },
			...eventCount === void 0 ? {} : { scannedEventCount: eventCount },
			...sizeBytes === void 0 ? {} : { scannedSizeBytes: sizeBytes },
			...existing?.seedFingerprint === void 0 ? {} : { seedFingerprint: existing.seedFingerprint },
			...existing?.accountedEventFingerprints === void 0 ? {} : { accountedEventFingerprints: [...existing.accountedEventFingerprints] },
			...existing?.inheritedChecked === void 0 ? {} : { inheritedChecked: existing.inheritedChecked },
			...existing?.isSeeded === void 0 ? {} : { isSeeded: existing.isSeeded },
			updatedAt: this.clock()
		};
		if (existing !== void 0 && existing.lastSeq === cursor.lastSeq && existing.lastProvider === cursor.lastProvider && existing.lastModel === cursor.lastModel && existing.scannedEventCount === cursor.scannedEventCount && existing.scannedSizeBytes === cursor.scannedSizeBytes && existing.seedFingerprint === cursor.seedFingerprint && sameStringArray(existing.accountedEventFingerprints, cursor.accountedEventFingerprints) && existing.inheritedChecked === cursor.inheritedChecked && existing.isSeeded === cursor.isSeeded) return Promise.resolve();
		cursors.set(id, cursor);
		if (this.backfilling) return Promise.resolve();
		this.dirtyCursors.set(id, cursor);
		const drained = this.waitForDrain();
		this.requestPump();
		return drained;
	}
	/**
	* Whether another session in the same fork tree has already accounted one
	* usage event. During a workdir backfill, old cursors for sessions absent
	* from the rebuild list (deleted sessions) remain authoritative; cursors of
	* sessions being rebuilt are ignored in favor of the staging state.
	* @param seedFingerprint - `seq=0` fingerprint of the shared fork tree.
	* @param eventFingerprint - event fingerprint to look up.
	* @param excludeSessionId - session whose own cursor must not count.
	* @param currentIsSeeded - whether the asking session is a fork child.
	*/
	isUsageEventAccountedElsewhere(seedFingerprint, eventFingerprint, excludeSessionId, currentIsSeeded) {
		const active = this.backfillCursors ?? this.cursors;
		for (const cursor of active.values()) {
			if (cursor.sessionId === excludeSessionId) continue;
			if (cursor.seedFingerprint !== seedFingerprint) continue;
			if (currentIsSeeded !== true && cursor.isSeeded !== true) continue;
			if (cursor.accountedEventFingerprints?.includes(eventFingerprint) === true) return true;
		}
		if (this.backfilling) for (const cursor of this.cursors.values()) {
			if (cursor.sessionId === excludeSessionId) continue;
			if (this.backfillListedSessions?.has(cursor.sessionId) === true) continue;
			if (cursor.seedFingerprint !== seedFingerprint) continue;
			if (currentIsSeeded !== true && cursor.isSeeded !== true) continue;
			if (cursor.accountedEventFingerprints?.includes(eventFingerprint) === true) return true;
		}
		return false;
	}
	/**
	* Cursor of a session excluded from the current workdir rebuild (for example
	* a deleted parent). Used for legacy implicit coverage when that old cursor
	* predates per-event fingerprints.
	* @param sessionId - old session id to look up.
	* @returns the retained old cursor, or `undefined` during a rebuild of that session.
	*/
	backfillRetainedCursor(sessionId) {
		if (!this.backfilling) return void 0;
		const id = cleanLabel(sessionId);
		if (id === void 0) return void 0;
		if (this.backfillListedSessions?.has(id) === true) return void 0;
		const cursor = this.cursors.get(id);
		return cursor === void 0 ? void 0 : cloneCursor(cursor);
	}
	/**
	* Record fork-identity metadata after a complete history scan: the `seq=0`
	* tree fingerprint, fingerprints accounted by this session, and the
	* inherited-prefix check marker. Only an existing active cursor is updated,
	* preserving the pre-fork behavior of not materializing empty sessions.
	* @param sessionId - scanned session whose cursor is updated.
	* @param metadata - identity fields observed by the scan.
	*/
	noteSessionIdentity(sessionId, metadata) {
		if (this.disposed) return Promise.reject(/* @__PURE__ */ new Error("usage ledger is disposed"));
		const id = cleanLabel(sessionId);
		if (id === void 0) return Promise.resolve();
		const cursors = this.backfillCursors ?? this.cursors;
		const existing = cursors.get(id);
		if (existing === void 0) return Promise.resolve();
		const seedFingerprint = metadata.seedFingerprint ?? existing.seedFingerprint;
		const accountedEventFingerprints = mergeFingerprints(existing.accountedEventFingerprints, metadata.accountedEventFingerprints);
		const inheritedChecked = metadata.inheritedChecked ?? existing.inheritedChecked;
		const isSeeded = metadata.isSeeded ?? existing.isSeeded;
		if (existing.seedFingerprint === seedFingerprint && sameStringArray(existing.accountedEventFingerprints, accountedEventFingerprints) && existing.inheritedChecked === inheritedChecked && existing.isSeeded === isSeeded) return Promise.resolve();
		const cursor = {
			...existing,
			...seedFingerprint === void 0 ? {} : { seedFingerprint },
			...accountedEventFingerprints === void 0 ? {} : { accountedEventFingerprints },
			...inheritedChecked === void 0 ? {} : { inheritedChecked },
			...isSeeded === void 0 ? {} : { isSeeded },
			updatedAt: this.clock()
		};
		cursors.set(id, cursor);
		if (this.backfilling) return Promise.resolve();
		this.dirtyCursors.set(id, cursor);
		const drained = this.waitForDrain();
		this.requestPump();
		return drained;
	}
	/**
	* Accumulate one already-accounted event's contribution for the backfill
	* deduction (keyed without workdir, matching the legacy baseline layout).
	*/
	addBackfillDeduction(hourEpochMs, provider, model, usage, now) {
		if (this.backfillDeducted === void 0) this.backfillDeducted = /* @__PURE__ */ new Map();
		const baseKey = hourBucketKey(hourEpochMs, provider, model);
		const existing = this.backfillDeducted.get(baseKey);
		this.backfillDeducted.set(baseKey, {
			hourEpochMs,
			provider,
			model,
			inputTokens: (existing?.inputTokens ?? 0) + nonNegative(usage.inputTokens),
			outputTokens: (existing?.outputTokens ?? 0) + nonNegative(usage.outputTokens),
			cacheReadTokens: (existing?.cacheReadTokens ?? 0) + nonNegative(usage.cacheReadTokens),
			cacheWriteTokens: (existing?.cacheWriteTokens ?? 0) + nonNegative(usage.cacheWriteTokens),
			reasoningTokens: (existing?.reasoningTokens ?? 0) + nonNegative(usage.reasoningTokens),
			requests: (existing?.requests ?? 0) + 1,
			updatedAt: now
		});
	}
	/**
	* Begin the one-time workdir backfill: snapshot the current aggregated
	* buckets as the historical baseline, then start a fresh staging ledger for
	* the full session rescan to rebuild with workdir attribution. The formal
	* in-memory buckets and cursors stay readable while the scan runs, and no
	* durable write happens until {@link commitWorkdirBackfill} succeeds, so an
	* aborted or crashed backfill leaves the old ledger untouched.
	* @param listedSessionIds - ids present in the rebuild scan. Old cursors of
	*   sessions outside this set (e.g. deleted parents) remain authoritative for
	*   event deduplication; cursors of listed sessions are replaced by staging.
	*/
	async startWorkdirBackfill(listedSessionIds) {
		if (this.backfilling) return;
		await this.drainToEmpty();
		if (this.supportsBatchLog()) {
			if (await recoverPendingBatch(this.store)) await this.load();
		}
		const baseline = /* @__PURE__ */ new Map();
		for (const bucket of this.buckets.values()) {
			const key = hourBucketKey(bucket.hourEpochMs, bucket.provider, bucket.model);
			const current = baseline.get(key);
			if (current === void 0) {
				baseline.set(key, {
					hourEpochMs: bucket.hourEpochMs,
					provider: bucket.provider,
					model: bucket.model,
					inputTokens: bucket.inputTokens,
					outputTokens: bucket.outputTokens,
					cacheReadTokens: bucket.cacheReadTokens,
					cacheWriteTokens: bucket.cacheWriteTokens,
					reasoningTokens: bucket.reasoningTokens,
					requests: bucket.requests,
					updatedAt: bucket.updatedAt
				});
				continue;
			}
			current.inputTokens += bucket.inputTokens;
			current.outputTokens += bucket.outputTokens;
			current.cacheReadTokens += bucket.cacheReadTokens;
			current.cacheWriteTokens += bucket.cacheWriteTokens;
			current.reasoningTokens += bucket.reasoningTokens;
			current.requests += bucket.requests;
			if (bucket.updatedAt > current.updatedAt) current.updatedAt = bucket.updatedAt;
		}
		this.previousBucketKeys = new Set(this.buckets.keys());
		this.backfillBaseline = baseline;
		const cursorSnapshot = /* @__PURE__ */ new Map();
		for (const cursor of this.cursors.values()) cursorSnapshot.set(cursor.sessionId, cursor.lastSeq);
		this.backfillCursorSnapshot = cursorSnapshot;
		this.backfillDeducted = /* @__PURE__ */ new Map();
		this.backfillListedSessions = listedSessionIds === void 0 ? void 0 : new Set(listedSessionIds);
		this.backfillBuckets = /* @__PURE__ */ new Map();
		this.backfillCursors = /* @__PURE__ */ new Map();
		this.dirtyBuckets.clear();
		this.dirtyCursors.clear();
		this.backfilling = true;
	}
	/**
	* Discard an incomplete backfill staging ledger. The formal in-memory
	* buckets/cursors were never replaced, so reads keep returning the old
	* ledger; a durable pending batch left by a failed commit is recovered at
	* the start of the next backfill attempt.
	*/
	async abortWorkdirBackfill() {
		if (!this.backfilling) return;
		this.backfilling = false;
		this.backfillBuckets = void 0;
		this.backfillCursors = void 0;
		this.backfillBaseline = void 0;
		this.backfillCursorSnapshot = void 0;
		this.backfillDeducted = void 0;
		this.backfillListedSessions = void 0;
		this.previousBucketKeys.clear();
	}
	/**
	* Finish a backfill: historical usage not covered by any existing session is
	* preserved as the uncategorized (`''`) residual, then every rebuilt bucket
	* and cursor is persisted, stale workdir rows are removed, and the ledger
	* layout marker is written last. The commit is idempotent: a crash before
	* the marker is stamped is detected on restart and recomputed from whatever
	* rows reached storage.
	*/
	async commitWorkdirBackfill() {
		if (!this.backfilling) throw new Error("no workdir backfill in progress");
		const baseline = this.backfillBaseline ?? /* @__PURE__ */ new Map();
		const deducted = this.backfillDeducted ?? /* @__PURE__ */ new Map();
		const rebuiltBuckets = new Map(this.backfillBuckets ?? []);
		const rebuiltCursors = new Map(this.backfillCursors ?? []);
		for (const [baseKey, old] of baseline) {
			const accounted = deducted.get(baseKey);
			const residual = {
				hourEpochMs: old.hourEpochMs,
				provider: old.provider,
				model: old.model,
				inputTokens: Math.max(0, old.inputTokens - (accounted?.inputTokens ?? 0)),
				outputTokens: Math.max(0, old.outputTokens - (accounted?.outputTokens ?? 0)),
				cacheReadTokens: Math.max(0, old.cacheReadTokens - (accounted?.cacheReadTokens ?? 0)),
				cacheWriteTokens: Math.max(0, old.cacheWriteTokens - (accounted?.cacheWriteTokens ?? 0)),
				reasoningTokens: Math.max(0, old.reasoningTokens - (accounted?.reasoningTokens ?? 0)),
				requests: Math.max(0, old.requests - (accounted?.requests ?? 0)),
				updatedAt: old.updatedAt
			};
			if (residual.inputTokens === 0 && residual.outputTokens === 0 && residual.cacheReadTokens === 0 && residual.cacheWriteTokens === 0 && residual.reasoningTokens === 0 && residual.requests === 0) continue;
			const uncategorizedKey = hourBucketKey(old.hourEpochMs, old.provider, old.model);
			const existing = rebuiltBuckets.get(uncategorizedKey);
			const merged = existing === void 0 ? residual : {
				hourEpochMs: old.hourEpochMs,
				provider: old.provider,
				model: old.model,
				inputTokens: existing.inputTokens + residual.inputTokens,
				outputTokens: existing.outputTokens + residual.outputTokens,
				cacheReadTokens: existing.cacheReadTokens + residual.cacheReadTokens,
				cacheWriteTokens: existing.cacheWriteTokens + residual.cacheWriteTokens,
				reasoningTokens: existing.reasoningTokens + residual.reasoningTokens,
				requests: existing.requests + residual.requests,
				updatedAt: Math.max(existing.updatedAt, residual.updatedAt)
			};
			rebuiltBuckets.set(uncategorizedKey, merged);
		}
		const finalBuckets = [...rebuiltBuckets.entries()];
		const finalCursors = [...rebuiltCursors.entries()];
		const finalKeys = new Set(finalBuckets.map(([key]) => key));
		const staleKeys = [...this.previousBucketKeys].filter((key) => !finalKeys.has(key));
		if (this.supportsBatchLog()) await this.store.putPendingBatch?.({
			buckets: finalBuckets.map(([, bucket]) => cloneBucket(bucket)),
			cursors: finalCursors.map(([, cursor]) => cloneCursor(cursor)),
			...staleKeys.length === 0 ? {} : { deletedBucketKeys: staleKeys }
		});
		for (const [, bucket] of finalBuckets) await this.store.putBucket(cloneBucket(bucket));
		for (const [, cursor] of finalCursors) await this.store.putCursor(cloneCursor(cursor));
		if (typeof this.store.deleteBucket === "function") for (const key of staleKeys) await this.store.deleteBucket(key);
		if (this.supportsBatchLog()) await this.store.clearPendingBatch?.();
		if (typeof this.store.setSchemaVersion === "function") await this.store.setSchemaVersion(2);
		this.buckets = rebuiltBuckets;
		this.cursors = rebuiltCursors;
		this.backfilling = false;
		this.backfillBuckets = void 0;
		this.backfillCursors = void 0;
		this.backfillBaseline = void 0;
		this.backfillCursorSnapshot = void 0;
		this.backfillDeducted = void 0;
		this.backfillListedSessions = void 0;
		this.previousBucketKeys.clear();
		this.workdirBackfillPending = false;
		this.lastErrorMessage = void 0;
	}
	/**
	* Force an immediate drain of every pending and in-flight write.
	* @returns resolution once all tail batches are durable; rejects if a write
	*   fails (the failed and unwritten dirty keys stay queued for retry).
	*/
	async flush() {
		await this.drainToEmpty();
	}
	/**
	* Stop background retries and drain the tail batch before storage closes.
	* Idempotent; rejects if the final drain fails (dirty state stays in memory).
	*/
	async dispose() {
		this.disposed = true;
		this.prefixReplays.clear();
		this.scheduled = false;
		if (this.retryTimer !== void 0) {
			clearTimeout(this.retryTimer);
			this.retryTimer = void 0;
		}
		await this.drainToEmpty();
	}
	waitForDrain() {
		return new Promise((resolve, reject) => {
			this.waiters.push({
				resolve,
				reject
			});
		});
	}
	resolveWaiters() {
		if (this.waiters.length === 0) return;
		const waiters = this.waiters;
		this.waiters = [];
		for (const waiter of waiters) waiter.resolve();
	}
	rejectWaiters(error) {
		if (this.waiters.length === 0) return;
		const waiters = this.waiters;
		this.waiters = [];
		for (const waiter of waiters) waiter.reject(error);
	}
	/** Schedule the background drain in a microtask (no debounce timer). */
	requestPump() {
		if (this.disposed || this.activeDrain !== void 0 || this.scheduled || this.retryTimer !== void 0) return;
		this.scheduled = true;
		queueMicrotask(() => {
			if (!this.scheduled) return;
			this.scheduled = false;
			if (this.disposed || this.activeDrain !== void 0 || this.retryTimer !== void 0) return;
			if (!this.hasWork()) return;
			this.drainNow().catch(() => void 0);
		});
	}
	armRetry() {
		if (this.disposed || this.retryTimer !== void 0) return;
		this.retryTimer = setTimeout(() => {
			this.retryTimer = void 0;
			if (this.disposed || this.activeDrain !== void 0 || this.scheduled) return;
			if (!this.hasWork()) return;
			this.drainNow().catch(() => void 0);
		}, this.retryDelayMs);
		this.retryTimer.unref?.();
	}
	drainNow() {
		if (this.activeDrain !== void 0) return this.activeDrain;
		const run = this.pumpLoop().then(() => {
			this.lastErrorMessage = void 0;
		}, (error) => {
			this.lastErrorMessage = error instanceof Error ? error.message : String(error);
			this.onError?.(error);
			this.rejectWaiters(error);
			if (!this.disposed) this.armRetry();
			throw error;
		}).finally(() => {
			this.activeDrain = void 0;
			if (!this.disposed && this.retryTimer === void 0 && this.hasWork()) this.requestPump();
		});
		this.activeDrain = run;
		return run;
	}
	hasWork() {
		return this.activeBatch !== void 0 || this.dirtyBuckets.size > 0 || this.dirtyCursors.size > 0;
	}
	supportsBatchLog() {
		return typeof this.store.readPendingBatch === "function" && typeof this.store.putPendingBatch === "function" && typeof this.store.clearPendingBatch === "function";
	}
	async pumpLoop() {
		while (this.hasWork()) {
			if (this.activeBatch !== void 0) {
				await this.completeActiveBatch();
				continue;
			}
			const buckets = [...this.dirtyBuckets.entries()];
			const cursors = [...this.dirtyCursors.entries()];
			this.dirtyBuckets.clear();
			this.dirtyCursors.clear();
			const batch = {
				buckets: buckets.map(([, bucket]) => bucket),
				cursors: cursors.map(([, cursor]) => cursor)
			};
			if (this.supportsBatchLog() && this.store.putPendingBatch !== void 0) try {
				await this.store.putPendingBatch(batch);
			} catch (error) {
				for (const [key, bucket] of buckets) if (!this.dirtyBuckets.has(key)) this.dirtyBuckets.set(key, bucket);
				for (const [key, cursor] of cursors) if (!this.dirtyCursors.has(key)) this.dirtyCursors.set(key, cursor);
				throw error;
			}
			this.activeBatch = {
				batch,
				bucketIndex: 0,
				cursorIndex: 0
			};
		}
		this.resolveWaiters();
	}
	/**
	* Finish the active batch without touching its durable log: resume at the
	* failed row, buckets before cursors, then clear the log. New dirty events
	* stay queued until this completes, so a retry never overwrites the log.
	*/
	async completeActiveBatch() {
		const active = this.activeBatch;
		if (active === void 0) return;
		const { batch } = active;
		while (active.bucketIndex < batch.buckets.length) {
			const bucket = batch.buckets[active.bucketIndex];
			await this.store.putBucket(bucket);
			active.bucketIndex += 1;
		}
		while (active.cursorIndex < batch.cursors.length) {
			const cursor = batch.cursors[active.cursorIndex];
			await this.store.putCursor(cursor);
			active.cursorIndex += 1;
		}
		if (this.supportsBatchLog() && this.store.clearPendingBatch !== void 0) await this.store.clearPendingBatch();
		this.activeBatch = void 0;
	}
	async drainToEmpty() {
		if (this.retryTimer !== void 0) {
			clearTimeout(this.retryTimer);
			this.retryTimer = void 0;
		}
		for (;;) {
			if (this.activeDrain !== void 0) {
				await this.activeDrain;
				continue;
			}
			if (!this.hasWork()) {
				this.resolveWaiters();
				return;
			}
			await this.drainNow();
		}
	}
};

// src/host/workdir.ts
/**
* Host-side workdir resolution.
*
* Applies the pure {@link normalizeWorkdir} rules first, then resolves Git
* worktree checkouts whose `.git` is a file (`gitdir: .../.git/worktrees/...`)
* to the main repository root. Only pointers ending in the linked-worktree
* layout `.git/worktrees/<name>` are folded; submodule pointers such as
* `.git/modules/<name>` keep the original workdir. Positive results are cached
* in memory, negative results expire after a short TTL, and every filesystem
* failure falls back to the path-based normalized value.
*/
/** How long a non-worktree/read-failure result is cached before re-probing. */
const DEFAULT_NEGATIVE_CACHE_TTL_MS = 6e4;
function defaultStat(target) {
	try {
		const stats = fs.statSync(target);
		if (stats.isFile()) return "file";
		if (stats.isDirectory()) return "directory";
		return "missing";
	} catch {
		return "missing";
	}
}
function defaultReadFile(target) {
	try {
		return fs.readFileSync(target, "utf8");
	} catch {
		return;
	}
}
/**
* Parse the `.git` file of a linked worktree.
* @param content - file text, e.g. `gitdir: /repo/.git/worktrees/feat`.
* @returns the raw gitdir target, or undefined when the content is not a pointer.
*/
function parseGitdirPointer(content) {
	const line = content.split(/\r?\n/u).map((value) => value.trim()).find((value) => value !== "");
	if (line === void 0 || !line.startsWith("gitdir:")) return void 0;
	const target = line.slice(7).trim();
	return target === "" ? void 0 : target;
}
/**
* Extract the main repository root from a linked-worktree gitdir path.
*
* A `.git` file pointer is trusted only when the resolved target ends with
* the linked-worktree layout `.git/worktrees/<name>` (either separator). A
* Git submodule pointer like `/repo/.git/modules/lib` returns `undefined`.
* @param gitdir - resolved gitdir path from a `.git` file.
* @returns the main repository root prefix, or undefined when not a linked worktree.
*/
function worktreeMainRootFromGitdir(gitdir) {
	const trimmed = gitdir.replace(/[\\/]+$/u, "");
	if (trimmed === "") return void 0;
	const match = /^(.*[\\/])\.git[\\/]worktrees[\\/][^\\/]+$/u.exec(trimmed);
	if (match === null) return void 0;
	const root = normalizeWorkdir(match[1]);
	return root === "" ? void 0 : root;
}
/**
* Create a cached workdir resolver. The returned function accepts a raw cwd
* and always returns a normalized string (never throws).
* @param deps - optional filesystem/cache seams for tests.
* @returns resolver function.
*/
function createWorkdirResolver(deps = {}) {
	const cache = deps.cache ?? /* @__PURE__ */ new Map();
	const stat = deps.stat ?? defaultStat;
	const readFile = deps.readFile ?? defaultReadFile;
	const joinPath = deps.joinPath ?? path.join;
	const resolvePath = deps.resolvePath ?? path.resolve;
	const now = deps.now ?? (() => Date.now());
	const configuredTtl = deps.negativeCacheTtlMs;
	const negativeCacheTtlMs = typeof configuredTtl === "number" && Number.isFinite(configuredTtl) && configuredTtl >= 0 ? configuredTtl : DEFAULT_NEGATIVE_CACHE_TTL_MS;
	const negativeExpiry = /* @__PURE__ */ new Map();
	return (raw) => {
		const normalized = normalizeWorkdir(raw);
		if (normalized === "") return "";
		const cached = cache.get(normalized);
		if (cached !== void 0) {
			const expiry = negativeExpiry.get(normalized);
			if (expiry === void 0 || now() < expiry) return cached;
			cache.delete(normalized);
			negativeExpiry.delete(normalized);
		}
		let result = normalized;
		try {
			if (stat(normalized) === "directory" && stat(joinPath(normalized, ".git")) === "file") {
				const content = readFile(joinPath(normalized, ".git"));
				const pointer = content === void 0 ? void 0 : parseGitdirPointer(content);
				if (pointer !== void 0) {
					const root = worktreeMainRootFromGitdir(resolvePath(normalized, pointer));
					if (root !== void 0) {
						const main = normalizeWorkdir(root);
						if (main !== "" && main !== normalized) result = main;
					}
				}
			}
		} catch {
			result = normalized;
		}
		cache.set(normalized, result);
		if (result !== normalized) {
			negativeExpiry.delete(normalized);
			negativeExpiry.delete(result);
			cache.set(result, result);
		} else negativeExpiry.set(normalized, now() + negativeCacheTtlMs);
		return result;
	};
}
/** Default process-wide resolver with an in-memory cache. */
const resolveWorkdir = createWorkdirResolver();

// src/host/indexer.ts
/**
* Session usage extraction and indexing: cold history scan plus live
* `session/event` increments feeding the independent ledger.
*/
function isRecord$2(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
/** Read the header fields the indexer uses without trusting the caller's type shape. */
function readSessionHeaderView(header) {
	if (!isRecord$2(header)) return {};
	const view = {};
	if (typeof header.cwd === "string") view.cwd = header.cwd;
	if (typeof header.isSeeded === "boolean") view.isSeeded = header.isSeeded;
	if (typeof header.parentSession === "string" && header.parentSession.trim() !== "") view.parentSession = header.parentSession;
	return view;
}
/** Deterministic JSON for fingerprinting event payloads (object keys sorted). */
function canonicalJson(value) {
	if (Array.isArray(value)) return value.map((item) => canonicalJson(item) ?? null);
	if (!isRecord$2(value)) {
		if (typeof value === "number" && !Number.isFinite(value)) return String(value);
		if (typeof value === "bigint") return value.toString();
		return value;
	}
	const result = {};
	for (const key of Object.keys(value).sort()) {
		const item = value[key];
		if (item === void 0) continue;
		result[key] = canonicalJson(item);
	}
	return result;
}
/**
* Stable short fingerprint of a session's `seq=0` event.
* Fork children inherit the same prefix slice, so equal fingerprints identify
* sessions in one fork tree even when `parentSession` is absent (ordinary forks).
* @param events - session events; only the `seq=0` event participates.
* @returns the first 16 hex characters of the SHA-256 digest, or `undefined`
*   when the session has no `seq=0` event or that event is not serializable.
*/
function seedFingerprintFromEvents(events) {
	const first = events.find((event) => event.seq === 0);
	if (first === void 0) return void 0;
	let content;
	try {
		content = JSON.stringify(canonicalJson(first.data)) ?? "null";
	} catch {
		return;
	}
	const payload = `${first.time}\n${first.type}\n${content}`;
	return createHash("sha256").update(payload).digest("hex").slice(0, 16);
}
/**
* Event-identity fingerprint for one usage-bearing session event, matching the
* identity `UsageLedger.recordEvent` computes from the same fields.
* @param event - session event to identify.
* @returns the fingerprint, or `undefined` for non-usage events.
*/
function eventUsageFingerprint(event) {
	if (!Number.isFinite(event.seq)) return void 0;
	const extracted = extractUsageFromSessionEvent(event);
	if (extracted === void 0 || extracted.kind === "retry" || extracted.usage === void 0) return void 0;
	return usageEventFingerprint({
		seq: event.seq,
		time: event.time,
		type: event.type,
		...extracted.turn === void 0 ? {} : { turn: extracted.turn },
		...extracted.step === void 0 ? {} : { step: extracted.step },
		usage: extracted.usage,
		finish: extracted.closesReplacement === true,
		...extracted.provider === void 0 ? {} : { provider: extracted.provider },
		...extracted.model === void 0 ? {} : { model: extracted.model }
	});
}
function readFiniteNonNegative(value) {
	return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : void 0;
}
function readCoordinate(value) {
	return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : void 0;
}
function readUsage(raw) {
	if (!isRecord$2(raw)) return void 0;
	const usage = {};
	let any = false;
	for (const [target, source] of [
		["inputTokens", "inputTokens"],
		["outputTokens", "outputTokens"],
		["cacheReadTokens", "cacheReadTokens"],
		["cacheWriteTokens", "cacheWriteTokens"],
		["reasoningTokens", "reasoningTokens"]
	]) {
		const value = readFiniteNonNegative(raw[source]);
		if (value !== void 0) {
			usage[target] = value;
			any = true;
		}
	}
	return any ? usage : void 0;
}
function readScanNumber(value) {
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return void 0;
	return Math.floor(value);
}
function isSessionNotFoundError(error) {
	if (typeof error !== "object" || error === null) return false;
	return error.code === "SESSION_QUERY_SESSION_NOT_FOUND";
}
function cursorMatchesMeta(cursor, meta) {
	if (cursor === void 0 || meta === void 0) return false;
	if (meta.eventCount !== void 0) return cursor.scannedEventCount === meta.eventCount;
	if (meta.sizeBytes !== void 0) return cursor.scannedSizeBytes === meta.sizeBytes;
	return false;
}
/**
* Find the last `{ type: 'usage' }` stream chunk's usage.
* @param stream - `event.data.stream` (compact `AssistantStreamRecord[]`).
* @returns the last reported usage, if any.
*/
function lastStreamUsage(stream) {
	if (!Array.isArray(stream)) return void 0;
	for (let index = stream.length - 1; index >= 0; index -= 1) {
		const record = stream[index];
		if (!isRecord$2(record) || record.type !== "chunk") continue;
		const chunk = record.chunk;
		if (!isRecord$2(chunk) || chunk.type !== "usage") continue;
		const usage = readUsage(chunk.usage);
		if (usage !== void 0) return usage;
	}
}
/**
* Whether an embedded Assistant stream reached a `finish` chunk.
* @param stream - `event.data.stream` (compact `AssistantStreamRecord[]`).
* @returns true when any `finish` chunk is present.
*/
function streamHasFinish(stream) {
	if (!Array.isArray(stream)) return false;
	for (let index = stream.length - 1; index >= 0; index -= 1) {
		const record = stream[index];
		if (!isRecord$2(record) || record.type !== "chunk") continue;
		const chunk = record.chunk;
		if (isRecord$2(chunk) && chunk.type === "finish") return true;
	}
	return false;
}
function readTurnStep(data) {
	const turn = readCoordinate(data.turn);
	const step = readCoordinate(data.step);
	return {
		...turn === void 0 ? {} : { turn },
		...step === void 0 ? {} : { step }
	};
}
/**
* Extract usage and provider/model from an `assistant/message` or
* `assistant/attempt` event, or retry coordinates from `llm/retry-started`.
*
* - `assistant/message`: usage prefers `data.usage`, else the last usage chunk
*   in `data.stream`; route comes from `data.message.source.{provider,model}`.
* - `assistant/attempt`: usage comes from the last usage chunk in
*   `data.stream`; route is left to the session cursor. An attempt whose
*   stream contains a `finish` chunk reports `closesReplacement: true`.
* - `llm/retry-started`: `{ kind: 'retry', turn, step }` with no usage.
* @param event - session event to inspect.
* @returns extracted usage/route, or `undefined` for unrelated events.
*/
function extractUsageFromSessionEvent(event) {
	if (event === null || typeof event !== "object") return void 0;
	if (event.type === "llm/retry-started") {
		const coords = readTurnStep(isRecord$2(event.data) ? event.data : {});
		if (coords.turn === void 0 || coords.step === void 0) return void 0;
		return {
			kind: "retry",
			turn: coords.turn,
			step: coords.step
		};
	}
	if (event.type !== "assistant/message" && event.type !== "assistant/attempt") return void 0;
	const data = isRecord$2(event.data) ? event.data : {};
	const coords = readTurnStep(data);
	if (event.type === "assistant/message") {
		const usage = readUsage(data.usage) ?? lastStreamUsage(data.stream);
		const message = isRecord$2(data.message) ? data.message : void 0;
		const source = message !== void 0 && isRecord$2(message.source) ? message.source : void 0;
		const providerRaw = source !== void 0 && typeof source.provider === "string" ? source.provider.trim() : "";
		const modelRaw = source !== void 0 && typeof source.model === "string" ? source.model.trim() : "";
		const extracted = {
			kind: "message",
			...coords
		};
		if (usage !== void 0) extracted.usage = usage;
		if (providerRaw !== "") extracted.provider = providerRaw;
		if (modelRaw !== "") extracted.model = modelRaw;
		return extracted;
	}
	const usage = lastStreamUsage(data.stream);
	if (usage === void 0) return void 0;
	return {
		kind: "attempt",
		usage,
		...coords,
		...streamHasFinish(data.stream) ? { closesReplacement: true } : {}
	};
}
function fullUsage(usage) {
	return {
		inputTokens: usage.inputTokens ?? 0,
		outputTokens: usage.outputTokens ?? 0,
		cacheReadTokens: usage.cacheReadTokens ?? 0,
		cacheWriteTokens: usage.cacheWriteTokens ?? 0,
		reasoningTokens: usage.reasoningTokens ?? 0
	};
}
/**
* Rebuild only the active replacement slot at `lastSeq` for a legacy cursor
* by replaying its already-accounted events. Nothing is recorded into a
* bucket, so events at or before `lastSeq` are never counted a second time.
* @param events - session history sorted by `seq`.
* @param lastSeq - highest accounted seq on the legacy cursor.
* @param workdir - normalized session workdir recorded on the slot.
* @param skippedInheritedSeqs - inherited events already accounted by another
*   session; they provide route context but never enter this session's slot.
* @returns the active slot at `lastSeq`, or `undefined` when closed/absent.
*/
function deriveLegacyReplacementSlot(events, lastSeq, workdir, skippedInheritedSeqs) {
	let provider;
	let model;
	let replacement;
	for (const event of events) {
		if (!Number.isFinite(event.seq) || event.seq > lastSeq) continue;
		const extracted = extractUsageFromSessionEvent(event);
		if (extracted === void 0) continue;
		const skipSlot = skippedInheritedSeqs?.has(event.seq) === true;
		if (extracted.kind === "retry") {
			if (!skipSlot && replacement !== void 0 && extracted.turn === replacement.turn && extracted.step === replacement.step) replacement = void 0;
			continue;
		}
		if (extracted.provider !== void 0) provider = extracted.provider;
		if (extracted.model !== void 0) model = extracted.model;
		if (skipSlot) continue;
		if (extracted.usage === void 0) continue;
		if (extracted.turn === void 0 || extracted.step === void 0) continue;
		if (extracted.closesReplacement === true) {
			replacement = void 0;
			continue;
		}
		if (!Number.isFinite(event.time)) continue;
		replacement = {
			turn: extracted.turn,
			step: extracted.step,
			usage: fullUsage(extracted.usage),
			hourEpochMs: Math.floor(event.time / HOUR_MS$2) * HOUR_MS$2,
			provider: extracted.provider ?? provider ?? "unknown",
			model: extracted.model ?? model ?? "unknown",
			...workdir === "" ? {} : { workdir }
		};
	}
	return replacement;
}
function needsLegacyReplacementRebuild(cursor) {
	return cursor !== void 0 && cursor.lastSeq >= 0 && cursor.replacementTracked !== true;
}
/** Default bound on live events buffered while the cold scan is incomplete. */
const DEFAULT_MAX_BUFFERED_EVENTS = 1e4;
/** Default debounce before syncing a live session's watermark via `stat`. */
const DEFAULT_WATERMARK_SYNC_DELAY_MS = 2e3;
/** Maximum full-history rereads attempted for overflowed sessions per scan. */
const MAX_OVERFLOW_RESCAN_PASSES = 3;
/**
* Feeds the ledger from session history and live `session/event` deliveries.
*
* Events delivered while the cold scan is running are buffered and processed
* after the scan, so a live event with a higher seq can never advance the
* cursor past unread history.
*/
var UsageIndexer = class {
	ledger;
	onError;
	maxBufferedEvents;
	watermarkSyncDelayMs;
	abortController = new AbortController();
	buffer = [];
	failedSessionIds = /* @__PURE__ */ new Set();
	/**
	* Sessions whose buffered live events were dropped, mapped to the highest
	* dropped event `seq`. Live accounting stays paused until a reread covers it.
	*/
	overflowedSessions = /* @__PURE__ */ new Map();
	/** Monotonic drop counter per overflowed session, used to detect drops during a reread. */
	overflowGenerations = /* @__PURE__ */ new Map();
	watermarkTimers = /* @__PURE__ */ new Map();
	latestWatermarkRequest = /* @__PURE__ */ new Map();
	sessionWorkdirs = /* @__PURE__ */ new Map();
	/** `seq=0` tree fingerprint per session, learned from scans or live seq 0. */
	sessionSeedFingerprints = /* @__PURE__ */ new Map();
	/** Session header's fork-lineage flag, learned from scans or live events. */
	sessionSeededFlags = /* @__PURE__ */ new Map();
	resolveWorkdir;
	persistence;
	watermarkEpoch = 0;
	watermarkRequestSeq = 0;
	listFailed = false;
	scanning = false;
	scanCompleted = false;
	scannedSessions = 0;
	lastEventAtValue = null;
	stopped = false;
	constructor(options) {
		this.ledger = options.ledger;
		this.onError = options.onError;
		const configured = options.maxBufferedEvents;
		this.maxBufferedEvents = typeof configured === "number" && Number.isFinite(configured) && configured >= 0 ? Math.floor(configured) : DEFAULT_MAX_BUFFERED_EVENTS;
		const configuredDelay = options.watermarkSyncDelayMs;
		this.watermarkSyncDelayMs = typeof configuredDelay === "number" && Number.isFinite(configuredDelay) && configuredDelay >= 0 ? Math.floor(configuredDelay) : DEFAULT_WATERMARK_SYNC_DELAY_MS;
		this.persistence = options.persistence;
		this.resolveWorkdir = options.resolveWorkdir ?? resolveWorkdir;
	}
	/** Update the optional session-persistence source used for live `stat` syncs. */
	setPersistence(persistence) {
		this.persistence = persistence;
		this.invalidateWatermarks();
	}
	/** Current indexer status for the `indexer.status` RPC. */
	get status() {
		return {
			ready: this.scanCompleted && !this.stopped,
			scannedSessions: this.scannedSessions,
			bucketCount: this.ledger.bucketCount,
			lastEventAt: this.lastEventAtValue
		};
	}
	/** Current indexer status; alias of {@link status} for callers. */
	getStatus() {
		return this.status;
	}
	/** Stop accepting new work and abort the in-flight history scan. */
	stop() {
		this.stopped = true;
		this.abortController.abort();
		this.invalidateWatermarks();
		for (const timer of this.watermarkTimers.values()) clearTimeout(timer);
		this.watermarkTimers.clear();
	}
	/**
	* Handle one live `session/event`.
	* @param session - owning session.
	* @param event - appended session event.
	*/
	onSessionEvent(session, event) {
		if (this.stopped) return;
		this.rememberSessionWorkdir(session);
		if (event.seq === 0) {
			const seedFingerprint = seedFingerprintFromEvents([event]);
			if (seedFingerprint !== void 0) this.sessionSeedFingerprints.set(session.id, seedFingerprint);
		}
		if (typeof session.header?.isSeeded === "boolean") this.sessionSeededFlags.set(session.id, session.header.isSeeded);
		if (this.scanning || this.listFailed || this.failedSessionIds.has(session.id) || this.overflowedSessions.has(session.id) || this.ledger.needsWorkdirBackfill) {
			this.bufferEvent(session.id, event);
			return;
		}
		this.dispatch(session.id, event);
		if (this.scanCompleted) this.scheduleWatermarkSync(session.id);
	}
	bufferEvent(sessionId, event) {
		if (this.maxBufferedEvents <= 0) {
			this.markSessionOverflow(sessionId, event.seq);
			return;
		}
		while (this.buffer.length >= this.maxBufferedEvents) {
			const dropped = this.buffer.shift();
			if (dropped !== void 0) this.markSessionOverflow(dropped.sessionId, dropped.event.seq);
		}
		this.buffer.push({
			sessionId,
			event
		});
	}
	markSessionOverflow(sessionId, droppedSeq) {
		const prev = this.overflowedSessions.get(sessionId);
		const nextMax = Number.isFinite(droppedSeq) ? prev === void 0 ? droppedSeq : Math.max(prev, droppedSeq) : prev ?? -Infinity;
		this.overflowedSessions.set(sessionId, nextMax);
		this.overflowGenerations.set(sessionId, (this.overflowGenerations.get(sessionId) ?? 0) + 1);
	}
	/**
	* Cold-scan every persisted/live session once, skipping events already
	* accounted for via ledger cursors.
	* @param source - session query service (`listSessions` / `readSession`).
	* @param persistence - optional session-persistence service; when available,
	*   unchanged non-live sessions are skipped using their persisted watermark.
	* @param options - pass `forceRescan: true` to re-run after a completed scan.
	*/
	async scanHistory(source, persistence, options = {}) {
		if (persistence !== void 0) this.setPersistence(persistence);
		if (this.scanning || this.stopped) return;
		if (this.scanCompleted && options.forceRescan !== true) return;
		if (options.forceRescan === true) this.scanCompleted = false;
		this.scanning = true;
		this.invalidateWatermarks();
		const activePersistence = persistence ?? this.persistence;
		const pendingWatermarks = [];
		const workdirBackfill = this.ledger.needsWorkdirBackfill;
		let backfillStarted = false;
		let backfillFailed = false;
		let backfillCommitted = false;
		try {
			let records = [];
			try {
				records = await source.listSessions(this.abortController.signal);
				this.listFailed = false;
			} catch (error) {
				if (!this.abortController.signal.aborted) {
					this.listFailed = true;
					this.onError?.(error);
				}
			}
			if (!this.listFailed && !this.abortController.signal.aborted) {
				if (workdirBackfill) try {
					await this.ledger.startWorkdirBackfill(new Set(records.map((record) => record.header.id)));
					backfillStarted = true;
				} catch (error) {
					backfillFailed = true;
					this.onError?.(error);
				}
				if (!backfillFailed) {
					const persistedMeta = await this.listPersistedMeta(activePersistence);
					const listedSessionIds = /* @__PURE__ */ new Set();
					const hasSeededRecords = records.some((record) => readSessionHeaderView(record.header).isSeeded === true);
					const orderedRecords = [...records].sort((left, right) => Number(readSessionHeaderView(left.header).isSeeded === true) - Number(readSessionHeaderView(right.header).isSeeded === true));
					for (const record of orderedRecords) {
						if (this.abortController.signal.aborted) break;
						const sessionId = record.header.id;
						listedSessionIds.add(sessionId);
						this.scannedSessions += 1;
						const meta = persistedMeta.get(sessionId);
						const cursor = this.ledger.getCursor(sessionId);
						const headerCwd = this.cwdFromHeader(record.header);
						this.sessionWorkdirs.set(sessionId, this.resolveWorkdir(headerCwd));
						if (!workdirBackfill && !this.failedSessionIds.has(sessionId) && !record.live && record.persisted !== false && cursorMatchesMeta(cursor, meta) && !needsLegacyReplacementRebuild(cursor) && (!hasSeededRecords || cursor?.accountedEventFingerprints !== void 0) && (readSessionHeaderView(record.header).isSeeded !== true || cursor?.inheritedChecked === true)) continue;
						try {
							await this.readAndRecordHistory(source, sessionId, headerCwd, record.header);
							if (this.abortController.signal.aborted) break;
							this.failedSessionIds.delete(sessionId);
							if (meta !== void 0 && !this.overflowedSessions.has(sessionId)) pendingWatermarks.push(this.ledger.markSessionScanned(sessionId, meta).catch((error) => {
								if (!this.abortController.signal.aborted) this.onError?.(error);
							}));
						} catch (error) {
							if (!this.abortController.signal.aborted) {
								this.failedSessionIds.add(sessionId);
								this.onError?.(error);
							}
						}
					}
					if (!this.abortController.signal.aborted) await this.rescanOverflowedSessions(source);
					if (!this.abortController.signal.aborted) this.pruneMissingSessions(listedSessionIds);
					await Promise.all(pendingWatermarks);
					if (backfillStarted && !this.abortController.signal.aborted && !this.listFailed && this.failedSessionIds.size === 0 && this.overflowedSessions.size === 0) try {
						await this.ledger.commitWorkdirBackfill();
						backfillCommitted = true;
					} catch (error) {
						backfillFailed = true;
						this.onError?.(error);
					}
				}
			}
		} finally {
			if (backfillStarted && this.ledger.isBackfilling) try {
				await this.ledger.abortWorkdirBackfill();
			} catch (error) {
				if (!this.abortController.signal.aborted) this.onError?.(error);
			}
			const backfillHold = backfillStarted ? !backfillCommitted : this.ledger.needsWorkdirBackfill;
			if (!this.abortController.signal.aborted && !this.listFailed && !backfillFailed && !backfillHold) this.drainBuffer();
			this.scanning = false;
			this.invalidateWatermarks();
			this.scanCompleted = !this.abortController.signal.aborted && !this.listFailed && !backfillFailed && this.failedSessionIds.size === 0 && this.overflowedSessions.size === 0 && !this.ledger.needsWorkdirBackfill;
		}
	}
	async readAndRecordHistory(source, sessionId, headerCwd, listedHeader) {
		const snapshot = await source.readSession(sessionId);
		if (this.abortController.signal.aborted) return void 0;
		const snapshotHeader = readSessionHeaderView(snapshot.session);
		if (headerCwd === void 0) {
			if (snapshotHeader.cwd !== void 0) this.sessionWorkdirs.set(sessionId, this.resolveWorkdir(snapshotHeader.cwd));
		}
		const listedView = readSessionHeaderView(listedHeader);
		const parentSession = snapshotHeader.parentSession ?? listedView.parentSession;
		const events = [...snapshot.events].sort((left, right) => left.seq - right.seq);
		const seedFingerprint = seedFingerprintFromEvents(events);
		if (seedFingerprint !== void 0) this.sessionSeedFingerprints.set(sessionId, seedFingerprint);
		const inheritedEventCount = readScanNumber(snapshot.inheritedEventCount) ?? 0;
		const isSeeded = snapshotHeader.isSeeded ?? listedView.isSeeded ?? inheritedEventCount > 0;
		this.sessionSeededFlags.set(sessionId, isSeeded);
		const recordedCursor = this.ledger.getCursor(sessionId);
		const inheritedCheckNeeded = inheritedEventCount > 0 && recordedCursor?.inheritedChecked !== true;
		const isolatedPrefixLimit = inheritedCheckNeeded && recordedCursor !== void 0 ? Math.min(inheritedEventCount, Math.max(0, recordedCursor.lastSeq)) : 0;
		let legacyCoveredThrough = 0;
		if (inheritedEventCount > 0 && parentSession !== void 0 && parentSession !== sessionId) {
			const parentCursor = this.ledger.isBackfilling ? this.ledger.backfillRetainedCursor(parentSession) : this.ledger.getCursor(parentSession);
			if (parentCursor !== void 0 && parentCursor.accountedEventFingerprints === void 0) legacyCoveredThrough = Math.min(inheritedEventCount, parentCursor.lastSeq + 1);
		}
		const coveredInheritedSeqs = /* @__PURE__ */ new Set();
		if (inheritedEventCount > 0) for (const event of events) {
			if (!Number.isFinite(event.seq) || event.seq >= inheritedEventCount) continue;
			if (event.seq < legacyCoveredThrough) {
				coveredInheritedSeqs.add(event.seq);
				continue;
			}
			if (seedFingerprint === void 0) continue;
			const eventFingerprint = eventUsageFingerprint(event);
			if (eventFingerprint !== void 0 && this.ledger.isUsageEventAccountedElsewhere(seedFingerprint, eventFingerprint, sessionId, isSeeded)) coveredInheritedSeqs.add(event.seq);
		}
		let legacyEventFingerprints;
		if (recordedCursor !== void 0 && recordedCursor.accountedEventFingerprints === void 0 && recordedCursor.lastSeq >= 0 && !this.ledger.isBackfilling && !this.ledger.needsWorkdirBackfill) {
			legacyEventFingerprints = [];
			for (const event of events) {
				if (!Number.isFinite(event.seq) || event.seq > recordedCursor.lastSeq) continue;
				const eventFingerprint = eventUsageFingerprint(event);
				if (eventFingerprint !== void 0 && !legacyEventFingerprints.includes(eventFingerprint)) legacyEventFingerprints.push(eventFingerprint);
			}
		}
		if (legacyEventFingerprints !== void 0) this.ledger.noteSessionIdentity(sessionId, {
			...seedFingerprint === void 0 ? {} : { seedFingerprint },
			accountedEventFingerprints: legacyEventFingerprints
		}).catch((error) => {
			if (!this.abortController.signal.aborted) this.onError?.(error);
		});
		if (recordedCursor !== void 0 && needsLegacyReplacementRebuild(recordedCursor) && !this.ledger.isBackfilling && !this.ledger.needsWorkdirBackfill) {
			const workdir = this.sessionWorkdirs.get(sessionId) ?? "";
			const replacement = deriveLegacyReplacementSlot(events, recordedCursor.lastSeq, workdir, coveredInheritedSeqs);
			this.ledger.adoptLegacyReplacementSlot(sessionId, recordedCursor.lastSeq, replacement).catch((error) => {
				if (!this.abortController.signal.aborted) this.onError?.(error);
			});
		}
		let maxReadSeq;
		const hasIsolatedPrefix = isolatedPrefixLimit > 0;
		if (hasIsolatedPrefix) this.ledger.beginIsolatedPrefixReplay(sessionId);
		try {
			for (const event of events) {
				if (this.abortController.signal.aborted) break;
				if (Number.isFinite(event.seq)) maxReadSeq = maxReadSeq === void 0 ? event.seq : Math.max(maxReadSeq, event.seq);
				const isolatedPrefix = Number.isFinite(event.seq) && event.seq < isolatedPrefixLimit;
				if (Number.isFinite(event.seq) && event.seq < legacyCoveredThrough) {
					this.dispatch(sessionId, event, {
						skipAccounting: true,
						...isolatedPrefix ? { isolatedPrefix: true } : {}
					});
					continue;
				}
				if (inheritedCheckNeeded && Number.isFinite(event.seq) && event.seq < inheritedEventCount) {
					this.dispatch(sessionId, event, {
						allowBelowLastSeq: true,
						...isolatedPrefix ? { isolatedPrefix: true } : {}
					});
					continue;
				}
				this.dispatch(sessionId, event);
			}
		} finally {
			if (hasIsolatedPrefix) this.ledger.endIsolatedPrefixReplay(sessionId);
		}
		if (!this.abortController.signal.aborted) this.ledger.noteSessionIdentity(sessionId, {
			...seedFingerprint === void 0 ? {} : { seedFingerprint },
			accountedEventFingerprints: legacyEventFingerprints ?? [],
			inheritedChecked: true,
			isSeeded
		}).catch((error) => {
			if (!this.abortController.signal.aborted) this.onError?.(error);
		});
		return maxReadSeq;
	}
	/**
	* Reread and account the full persisted history of every overflowed session.
	* A session leaves the overflow map only after a complete reread that both
	* covers its highest dropped `seq` and saw no newer drop, or when the history
	* source explicitly confirms the session no longer exists.
	*/
	async rescanOverflowedSessions(source) {
		for (let pass = 0; pass < MAX_OVERFLOW_RESCAN_PASSES; pass += 1) {
			if (this.overflowedSessions.size === 0 || this.abortController.signal.aborted) return;
			for (const sessionId of [...this.overflowedSessions.keys()]) {
				if (this.abortController.signal.aborted) return;
				if (this.failedSessionIds.has(sessionId)) continue;
				const droppedMaxSeq = this.overflowedSessions.get(sessionId);
				if (droppedMaxSeq === void 0) continue;
				const generation = this.overflowGenerations.get(sessionId) ?? 0;
				try {
					const maxReadSeq = await this.readAndRecordHistory(source, sessionId, void 0);
					if (this.abortController.signal.aborted) return;
					if ((this.overflowGenerations.get(sessionId) ?? 0) === generation && (maxReadSeq !== void 0 ? maxReadSeq >= droppedMaxSeq : droppedMaxSeq === -Infinity)) {
						this.overflowedSessions.delete(sessionId);
						this.overflowGenerations.delete(sessionId);
						this.failedSessionIds.delete(sessionId);
					}
				} catch (error) {
					if (!this.abortController.signal.aborted) {
						if (isSessionNotFoundError(error) && (this.overflowGenerations.get(sessionId) ?? 0) === generation) {
							this.overflowedSessions.delete(sessionId);
							this.overflowGenerations.delete(sessionId);
							this.failedSessionIds.delete(sessionId);
						} else {
							this.failedSessionIds.add(sessionId);
							this.onError?.(error);
						}
					}
				}
			}
			if (![...this.overflowedSessions.keys()].some((sessionId) => !this.failedSessionIds.has(sessionId))) return;
		}
	}
	pruneMissingSessions(listedSessionIds) {
		for (const failedId of [...this.failedSessionIds]) if (!listedSessionIds.has(failedId)) this.failedSessionIds.delete(failedId);
	}
	drainBuffer() {
		if (this.stopped) return;
		const batch = this.buffer.splice(0, this.buffer.length);
		const preserved = [];
		for (let index = 0; index < batch.length; index += 1) {
			const item = batch[index];
			if (this.stopped) {
				preserved.push(...batch.slice(index));
				break;
			}
			if (this.failedSessionIds.has(item.sessionId) || this.overflowedSessions.has(item.sessionId)) {
				preserved.push(item);
				continue;
			}
			this.dispatch(item.sessionId, item.event);
		}
		if (preserved.length > 0) this.buffer.unshift(...preserved);
	}
	cwdFromHeader(header) {
		if (typeof header !== "object" || header === null) return void 0;
		const cwd = header.cwd;
		return typeof cwd === "string" ? cwd : void 0;
	}
	rememberSessionWorkdir(session) {
		const cwd = this.cwdFromHeader(session.header);
		if (cwd === void 0) return;
		this.sessionWorkdirs.set(session.id, this.resolveWorkdir(cwd));
	}
	async listPersistedMeta(persistence) {
		const metas = /* @__PURE__ */ new Map();
		if (persistence === void 0 || typeof persistence.list !== "function") return metas;
		try {
			const snapshots = await persistence.list({ signal: this.abortController.signal });
			for (const snapshot of snapshots ?? []) {
				const id = snapshot?.header?.id;
				if (typeof id !== "string" || id === "") continue;
				const eventCount = readScanNumber(snapshot.eventCount);
				const sizeBytes = readScanNumber(snapshot.sizeBytes);
				metas.set(id, {
					...eventCount === void 0 ? {} : { eventCount },
					...sizeBytes === void 0 ? {} : { sizeBytes }
				});
			}
		} catch (error) {
			if (!this.abortController.signal.aborted) this.onError?.(error);
			return /* @__PURE__ */ new Map();
		}
		return metas;
	}
	scheduleWatermarkSync(sessionId) {
		const existing = this.watermarkTimers.get(sessionId);
		if (existing !== void 0) clearTimeout(existing);
		const timer = setTimeout(() => {
			this.watermarkTimers.delete(sessionId);
			this.syncWatermark(sessionId).catch(() => void 0);
		}, this.watermarkSyncDelayMs);
		timer.unref?.();
		this.watermarkTimers.set(sessionId, timer);
	}
	invalidateWatermarks() {
		this.watermarkEpoch += 1;
		this.latestWatermarkRequest.clear();
	}
	canSyncWatermark(sessionId) {
		return !this.stopped && !this.scanning && !this.listFailed && !this.failedSessionIds.has(sessionId) && !this.overflowedSessions.has(sessionId);
	}
	async syncWatermark(sessionId) {
		if (!this.canSyncWatermark(sessionId)) return;
		const persistence = this.persistence;
		if (persistence === void 0 || typeof persistence.stat !== "function") return;
		const epoch = this.watermarkEpoch;
		const requestId = ++this.watermarkRequestSeq;
		this.latestWatermarkRequest.set(sessionId, requestId);
		const isLatest = () => this.latestWatermarkRequest.get(sessionId) === requestId;
		let snapshot;
		try {
			snapshot = await persistence.stat(sessionId, { signal: this.abortController.signal });
		} catch {
			if (isLatest()) this.latestWatermarkRequest.delete(sessionId);
			return;
		}
		if (!isLatest()) return;
		if (epoch !== this.watermarkEpoch || !this.canSyncWatermark(sessionId)) {
			this.latestWatermarkRequest.delete(sessionId);
			return;
		}
		this.latestWatermarkRequest.delete(sessionId);
		if (snapshot === void 0 || snapshot === null) return;
		const eventCount = readScanNumber(snapshot.eventCount);
		const sizeBytes = readScanNumber(snapshot.sizeBytes);
		if (eventCount === void 0 && sizeBytes === void 0) return;
		try {
			await this.ledger.markSessionScanned(sessionId, {
				...eventCount === void 0 ? {} : { eventCount },
				...sizeBytes === void 0 ? {} : { sizeBytes }
			});
		} catch (error) {
			if (!this.stopped && !this.abortController.signal.aborted) this.onError?.(error);
		}
	}
	dispatch(sessionId, event, options = {}) {
		if (this.stopped) return;
		const extracted = extractUsageFromSessionEvent(event);
		if (extracted === void 0) return;
		if (extracted.kind === "retry") {
			if (options.skipAccounting === true) return;
			if (extracted.turn !== void 0 && extracted.step !== void 0) this.ledger.clearReplacementSlot(sessionId, extracted.turn, extracted.step, event.seq, options.isolatedPrefix === true ? { isolatedPrefix: true } : {}).catch((error) => this.onError?.(error));
			return;
		}
		if (extracted.usage !== void 0) {
			if (Number.isFinite(event.time) && (this.lastEventAtValue === null || event.time > this.lastEventAtValue)) this.lastEventAtValue = event.time;
			const workdir = this.sessionWorkdirs.get(sessionId) ?? "";
			const seedFingerprint = this.sessionSeedFingerprints.get(sessionId);
			const isSeeded = this.sessionSeededFlags.get(sessionId);
			this.ledger.recordEvent({
				sessionId,
				seq: event.seq,
				time: event.time,
				...extracted.provider === void 0 ? {} : { provider: extracted.provider },
				...extracted.model === void 0 ? {} : { model: extracted.model },
				...extracted.turn === void 0 ? {} : { turn: extracted.turn },
				...extracted.step === void 0 ? {} : { step: extracted.step },
				...extracted.closesReplacement === true ? { closesReplacement: true } : {},
				...workdir === "" ? {} : { workdir },
				eventType: event.type,
				...seedFingerprint === void 0 ? {} : { seedFingerprint },
				...isSeeded === void 0 ? {} : { isSeeded },
				...options.allowBelowLastSeq === true ? { allowBelowLastSeq: true } : {},
				...options.skipAccounting === true ? { skipAccounting: true } : {},
				...options.isolatedPrefix === true ? { isolatedPrefix: true } : {},
				usage: extracted.usage
			}).catch((error) => this.onError?.(error));
			return;
		}
		if (extracted.provider !== void 0 || extracted.model !== void 0) this.ledger.observeRoute(sessionId, extracted.provider, extracted.model, event.seq, options.isolatedPrefix === true ? { isolatedPrefix: true } : {}).catch((error) => this.onError?.(error));
	}
};

// src/host/matcher.ts
/** DSH/aggregator provider ids mapped to models.dev provider ids. */
const PROVIDER_ALIASES = Object.freeze({
	gemini: "google",
	bedrock: "amazon-bedrock",
	vertex: "google-vertex",
	zhipu: "zhipuai",
	moonshot: "moonshotai",
	qwen: "alibaba",
	dashscope: "alibaba",
	together: "togetherai"
});
const REGION_PREFIXES = [
	"us.",
	"eu.",
	"in.",
	"global."
];
const VENDOR_DOT_PREFIXES = [
	"anthropic.",
	"meta.",
	"amazon.",
	"google.",
	"cohere.",
	"mistral.",
	"ai21.",
	"stability.",
	"deepseek.",
	"openai.",
	"qwen."
];
const SUFFIX_PATTERNS = [
	/@default$/,
	/@\d{8}$/,
	/:\d+$/,
	/:latest$/,
	/-latest$/,
	/-\d{4}-\d{2}-\d{2}$/,
	/-\d{8}$/
];
/** Providers whose first-party list price is preferred for reference matches. */
const OFFICIAL_PROVIDER_PRIORITY = [
	"openai",
	"anthropic",
	"google",
	"deepseek",
	"amazon-bedrock",
	"google-vertex",
	"alibaba",
	"moonshotai",
	"zhipuai",
	"xai",
	"mistral"
];
const MIN_COVERAGE = .75;
const MIN_DICE = .6;
/**
* Normalize a provider id through the alias table.
* @param raw - provider id observed in a session or catalog.
* @returns lower-case canonical provider id.
*/
function normalizeProviderId(raw) {
	const provider = typeof raw === "string" ? raw.trim().toLowerCase() : "";
	if (provider === "") return "";
	return PROVIDER_ALIASES[provider] ?? provider;
}
/**
* Normalize a model id for L2/L3 matching.
*
* Strips, repeatedly: vendor `/` prefix, region prefixes (`us.`, `eu.`, `in.`,
* `global.`), vendor dot prefixes (`anthropic.`, `meta.`, `amazon.`, ...), and
* trailing variant markers (`@default`, `@YYYYMMDD`, `:0`, `:latest`,
* `-latest`, `-YYYY-MM-DD`, `-YYYYMMDD`).
* @param raw - model id observed in a session or catalog.
* @returns lower-case normalized model id.
*/
function normalizeModelId(raw) {
	let model = typeof raw === "string" ? raw.trim().toLowerCase() : "";
	if (model === "") return "";
	const slash = model.lastIndexOf("/");
	if (slash >= 0 && slash < model.length - 1) model = model.slice(slash + 1);
	let changed = true;
	while (changed) {
		changed = false;
		for (const prefix of REGION_PREFIXES) if (model.length > prefix.length && model.startsWith(prefix)) {
			model = model.slice(prefix.length);
			changed = true;
		}
	}
	changed = true;
	while (changed) {
		changed = false;
		for (const prefix of VENDOR_DOT_PREFIXES) if (model.length > prefix.length && model.startsWith(prefix)) {
			model = model.slice(prefix.length);
			changed = true;
		}
	}
	changed = true;
	while (changed) {
		changed = false;
		for (const pattern of SUFFIX_PATTERNS) {
			const next = model.replace(pattern, "");
			if (next !== model && next.length > 0) {
				model = next;
				changed = true;
			}
		}
	}
	return model;
}
/**
* Clean standard model name of a catalog entry, for aligning the same public
* model across providers: the entry's `canonicalModelId` when supplied
* (otherwise its `modelId`), reduced to the segment after the last `/`.
* @param entry - matched catalog entry, or `undefined` when unmatched.
* @returns clean model name, or `undefined` when none is available.
*/
function canonicalModelNameOf(entry) {
	if (entry === void 0) return void 0;
	const source = entry.canonicalModelId ?? entry.modelId;
	if (typeof source !== "string") return void 0;
	const trimmed = source.trim();
	if (trimmed === "") return void 0;
	const slash = trimmed.lastIndexOf("/");
	const name = (slash >= 0 ? trimmed.slice(slash + 1) : trimmed).trim();
	return name === "" ? void 0 : name;
}
/**
* Split a normalized model id into matching tokens, dropping pure date-like
* numbers (`20250514`, `0324`, ...).
*/
function analyzeTokens(normalized) {
	const tokens = /* @__PURE__ */ new Set();
	for (const token of normalized.split(/[^a-z0-9]+/u)) {
		if (token === "") continue;
		if (/^\d{4,}$/u.test(token)) continue;
		tokens.add(token);
	}
	return {
		tokens,
		versions: [...tokens].filter((token) => /^\d+$/u.test(token) || /^\d+[a-z]+$/u.test(token) || /^[a-z]+\d+$/u.test(token)).filter((token) => !/^v\d+$/u.test(token)).sort().join(",")
	};
}
function pushTo(map, key, value) {
	const existing = map.get(key);
	if (existing === void 0) map.set(key, [value]);
	else existing.push(value);
}
function officialRankOf(providerId) {
	const index = OFFICIAL_PROVIDER_PRIORITY.indexOf(normalizeProviderId(providerId));
	return index < 0 ? OFFICIAL_PROVIDER_PRIORITY.length : index;
}
/**
* Stateful index over one pricing catalog. Callers rebuild it when the catalog
* changes; instances are immutable afterwards.
*/
var ModelMatcher = class {
	entries;
	exactIndex = /* @__PURE__ */ new Map();
	normalizedIndex = /* @__PURE__ */ new Map();
	canonicalIndex = /* @__PURE__ */ new Map();
	/**
	* @param models - trimmed catalog entries from the active pricing cache.
	*/
	constructor(models) {
		const indexed = [];
		for (const entry of models) {
			const modelNorm = normalizeModelId(entry.modelId);
			const canonicalNorm = entry.canonicalModelId === void 0 ? void 0 : normalizeModelId(entry.canonicalModelId);
			const analysis = analyzeTokens(canonicalNorm === void 0 || canonicalNorm === modelNorm ? modelNorm : `${modelNorm} ${canonicalNorm}`);
			const item = {
				entry,
				providerIdLower: entry.providerId.toLowerCase(),
				modelIdLower: entry.modelId.toLowerCase(),
				providerNorm: normalizeProviderId(entry.providerId),
				modelNorm,
				tokens: analysis.tokens,
				versions: analysis.versions,
				tokenCount: analysis.tokens.size,
				officialRank: officialRankOf(entry.providerId)
			};
			indexed.push(item);
			pushTo(this.exactIndex, `${item.providerIdLower}\u0000${item.modelIdLower}`, item);
			pushTo(this.normalizedIndex, `${item.providerNorm}\u0000${modelNorm}`, item);
			pushTo(this.canonicalIndex, modelNorm, item);
			if (canonicalNorm !== void 0 && canonicalNorm !== modelNorm) pushTo(this.canonicalIndex, canonicalNorm, item);
		}
		this.entries = indexed;
	}
	/** Number of catalog entries indexed. */
	get size() {
		return this.entries.length;
	}
	/**
	* Match one `(provider, model)` pair.
	* @param provider - provider id as recorded by DSH.
	* @param model - model id as recorded by DSH.
	* @returns the match level, matched entry, and whether it is a reference price.
	*/
	match(provider, model) {
		const providerRaw = typeof provider === "string" ? provider.trim() : "";
		const modelRaw = typeof model === "string" ? model.trim() : "";
		if (providerRaw === "" || modelRaw === "") return {
			matchType: "unmatched",
			isReferencePrice: false
		};
		const providerNorm = normalizeProviderId(providerRaw);
		const modelNorm = normalizeModelId(modelRaw);
		if (modelNorm === "") return {
			matchType: "unmatched",
			isReferencePrice: false
		};
		const exact = this.pickBest(this.exactIndex.get(`${providerRaw.toLowerCase()}\u0000${modelRaw.toLowerCase()}`), providerNorm);
		if (exact !== void 0) return {
			matchType: "exact",
			entry: exact.entry,
			isReferencePrice: false
		};
		const normalized = this.pickBest(this.normalizedIndex.get(`${providerNorm}\u0000${modelNorm}`), providerNorm);
		if (normalized !== void 0) return {
			matchType: "normalized",
			entry: normalized.entry,
			isReferencePrice: false
		};
		const canonical = this.pickBest(this.canonicalIndex.get(modelNorm), providerNorm);
		if (canonical !== void 0) return {
			matchType: "canonical",
			entry: canonical.entry,
			isReferencePrice: true
		};
		const scored = this.matchByKeywords(providerNorm, modelNorm);
		if (scored !== void 0) return {
			matchType: "keyword",
			entry: scored.entry,
			isReferencePrice: true
		};
		return {
			matchType: "unmatched",
			isReferencePrice: false
		};
	}
	/**
	* Pick the best entry from one same-key bucket: same provider first, then
	* official-provider priority, priced entries, then stable catalog order.
	*/
	pickBest(candidates, providerNorm) {
		if (candidates === void 0 || candidates.length === 0) return void 0;
		let best = candidates[0];
		for (let i = 1; i < candidates.length; i += 1) {
			const candidate = candidates[i];
			if (this.compareCandidates(candidate, best, providerNorm) < 0) best = candidate;
		}
		return best;
	}
	compareCandidates(left, right, providerNorm) {
		const leftSame = left.providerNorm === providerNorm ? 0 : 1;
		const rightSame = right.providerNorm === providerNorm ? 0 : 1;
		if (leftSame !== rightSame) return leftSame - rightSame;
		if (left.officialRank !== right.officialRank) return left.officialRank - right.officialRank;
		const leftPriced = left.entry.cost === void 0 ? 1 : 0;
		const rightPriced = right.entry.cost === void 0 ? 1 : 0;
		if (leftPriced !== rightPriced) return leftPriced - rightPriced;
		const leftProvider = left.entry.providerId;
		const rightProvider = right.entry.providerId;
		if (leftProvider !== rightProvider) return leftProvider < rightProvider ? -1 : 1;
		const leftModel = left.entry.modelId;
		const rightModel = right.entry.modelId;
		if (leftModel !== rightModel) return leftModel < rightModel ? -1 : 1;
		return 0;
	}
	matchByKeywords(providerNorm, modelNorm) {
		const query = analyzeTokens(modelNorm);
		if (query.tokens.size === 0) return void 0;
		let best;
		let bestScore = -Infinity;
		for (const candidate of this.entries) {
			if (candidate.versions !== query.versions) continue;
			let shared = 0;
			let sharedFamily = false;
			for (const token of query.tokens) {
				if (!candidate.tokens.has(token)) continue;
				shared += 1;
				if (/[a-z]/u.test(token) && token.length >= 2) sharedFamily = true;
			}
			if (!sharedFamily || shared === 0) continue;
			const coverage = shared / query.tokens.size;
			if (coverage < MIN_COVERAGE) continue;
			const dice = 2 * shared / (query.tokens.size + candidate.tokenCount);
			if (dice < MIN_DICE) continue;
			const sameProvider = candidate.providerNorm === providerNorm ? .05 : 0;
			const score = dice * .7 + coverage * .3 + sameProvider;
			if (best === void 0 || score > bestScore + 1e-12 || Math.abs(score - bestScore) <= 1e-12 && this.isBetterTieBreak(candidate, best, providerNorm)) {
				best = candidate;
				bestScore = score;
			}
		}
		return best;
	}
	isBetterTieBreak(candidate, current, providerNorm) {
		const candidateSame = candidate.providerNorm === providerNorm ? 0 : 1;
		const currentSame = current.providerNorm === providerNorm ? 0 : 1;
		if (candidateSame !== currentSame) return candidateSame < currentSame;
		if (candidate.officialRank !== current.officialRank) return candidate.officialRank < current.officialRank;
		const candidatePriced = candidate.entry.cost === void 0 ? 1 : 0;
		const currentPriced = current.entry.cost === void 0 ? 1 : 0;
		if (candidatePriced !== currentPriced) return candidatePriced < currentPriced;
		if (candidate.tokenCount !== current.tokenCount) return candidate.tokenCount < current.tokenCount;
		if (candidate.entry.providerId !== current.entry.providerId) return candidate.entry.providerId < current.entry.providerId;
		return candidate.entry.modelId < current.entry.modelId;
	}
};

// src/host/pricing.ts
const MODELS_DEV_API_URL = "https://models.dev/api.json";
/** Default cache freshness window (24 hours). */
const DEFAULT_PRICING_TTL_MS = 864e5;
/** Default network timeout for one catalog fetch. */
const DEFAULT_FETCH_TIMEOUT_MS = 3e4;
/** Default `pricing.list` page size. */
const DEFAULT_PRICING_LIST_LIMIT = 100;
/** Upper bound on `pricing.list` page size. */
const MAX_PRICING_LIST_LIMIT = 500;
/** Window for the full `pricing.list` search and the empty-ledger fallback. */
const RECENT_MODEL_WINDOW_MS = 31536e6;
function isRecord$1(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function finiteNonNegative(value) {
	return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : void 0;
}
function optionalString(value) {
	return typeof value === "string" && value !== "" ? value : void 0;
}
/**
* Parse a `cost` object, preserving explicit zero prices.
* @param raw - raw `model.cost`.
* @returns normalized cost, or `undefined` when the price is unknown/incomplete.
*/
function parseCost(raw) {
	if (!isRecord$1(raw)) return void 0;
	const input = finiteNonNegative(raw.input);
	const output = finiteNonNegative(raw.output);
	if (input === void 0 || output === void 0) return void 0;
	const cost = {
		input,
		output
	};
	const cacheRead = finiteNonNegative(raw.cache_read);
	if (cacheRead !== void 0) cost.cacheRead = cacheRead;
	const cacheWrite = finiteNonNegative(raw.cache_write);
	if (cacheWrite !== void 0) cost.cacheWrite = cacheWrite;
	const reasoning = finiteNonNegative(raw.reasoning);
	if (reasoning !== void 0) cost.reasoning = reasoning;
	return cost;
}
/**
* Trim the raw `models.dev/api.json` payload to pricing entries.
*
* Every provider/model pair becomes one entry. An absent or incomplete `cost`
* remains `undefined` (unknown price), distinct from an explicit zero price.
* @param raw - decoded JSON payload `{ [providerId]: { name, models } }`.
* @returns trimmed entries in payload order.
* @throws TypeError when the payload root is not an object.
*/
function parseModelsDevPayload(raw) {
	if (!isRecord$1(raw)) throw new TypeError("models.dev payload must be a JSON object keyed by provider id");
	const entries = [];
	for (const [providerId, providerRaw] of Object.entries(raw)) {
		if (!isRecord$1(providerRaw)) continue;
		const models = providerRaw.models;
		if (!isRecord$1(models)) continue;
		const providerName = optionalString(providerRaw.name) ?? providerId;
		for (const [modelId, modelRaw] of Object.entries(models)) {
			if (!isRecord$1(modelRaw)) continue;
			const entry = {
				providerId,
				providerName,
				modelId,
				name: optionalString(modelRaw.name) ?? modelId
			};
			const family = optionalString(modelRaw.family);
			if (family !== void 0) entry.family = family;
			const canonicalModelId = optionalString(modelRaw.canonical_model_id);
			if (canonicalModelId !== void 0) entry.canonicalModelId = canonicalModelId;
			const releaseDate = optionalString(modelRaw.release_date);
			if (releaseDate !== void 0) entry.releaseDate = releaseDate;
			const lastUpdated = optionalString(modelRaw.last_updated);
			if (lastUpdated !== void 0) entry.lastUpdated = lastUpdated;
			const cost = parseCost(modelRaw.cost);
			if (cost !== void 0) entry.cost = cost;
			entries.push(entry);
		}
	}
	return entries;
}
function isValidCache(value) {
	return isRecord$1(value) && typeof value.fetchedAt === "number" && Number.isFinite(value.fetchedAt) && Array.isArray(value.models) && (value.etag === void 0 || typeof value.etag === "string");
}
/**
* In-memory + persisted models.dev catalog with conditional ETag refresh.
*
* A failed refresh (network error, non-2xx, malformed payload) never clears the
* previous cache; callers keep matching against the last known prices.
*/
var PricingCatalog = class {
	storage;
	fetchImpl;
	clock;
	ttlMs;
	apiUrl;
	timeoutMs;
	onError;
	cache;
	refreshing;
	lastErrorMessage;
	constructor(options = {}) {
		this.storage = options.storage;
		this.fetchImpl = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
		this.clock = options.now ?? (() => Date.now());
		this.ttlMs = options.ttlMs ?? 864e5;
		this.apiUrl = options.apiUrl ?? "https://models.dev/api.json";
		this.timeoutMs = options.timeoutMs ?? 3e4;
		this.onError = options.onError;
	}
	/** Last refresh error message, cleared on success. */
	get lastError() {
		return this.lastErrorMessage;
	}
	/**
	* Load the persisted cache into memory.
	* @returns the loaded cache, or `undefined` when absent/invalid.
	*/
	async loadCache() {
		if (this.storage === void 0) return this.cache;
		try {
			const loaded = await this.storage.load();
			if (isValidCache(loaded)) this.cache = loaded;
		} catch (error) {
			this.recordError(error);
		}
		return this.cache;
	}
	/**
	* Persist one cache value and make it current in memory.
	* @param cache - catalog snapshot to save.
	*/
	async saveCache(cache) {
		this.cache = cache;
		if (this.storage !== void 0) await this.storage.save(cache);
	}
	/** Current in-memory cache snapshot, if any. */
	getCache() {
		return this.cache;
	}
	/** Entries of the current cache (empty before the first successful load/fetch). */
	getEntries() {
		return this.cache?.models ?? [];
	}
	/** Catalog freshness metadata for query results. */
	getMeta() {
		if (this.cache === void 0) return {
			fetchedAt: null,
			modelCount: 0
		};
		return {
			fetchedAt: this.cache.fetchedAt,
			modelCount: this.cache.models.length
		};
	}
	/** Whether the cache exists, is non-empty, and is within its TTL. */
	isFresh() {
		if (this.cache === void 0 || this.cache.models.length === 0) return false;
		return this.clock() - this.cache.fetchedAt < this.ttlMs;
	}
	/**
	* Refresh the catalog when stale (or when `force` is true).
	*
	* Conditional refresh sends `If-None-Match` when an ETag is cached; a `304`
	* only bumps `fetchedAt`. Failures keep the previous cache and report
	* `ok: false` with the previous catalog's counts.
	* @param force - ignore TTL freshness (still uses conditional ETag).
	* @param signal - optional cancellation; an already-aborted signal skips
	*   the fetch, and an abort during fetch/json skips cache persistence.
	* @returns refresh outcomes for the RPC layer.
	*/
	refresh(force = false, signal) {
		if (signal?.aborted) return Promise.resolve({
			ok: false,
			modelCount: this.cache?.models.length ?? 0,
			fetchedAt: this.cache?.fetchedAt ?? 0,
			fromCache: this.cache !== void 0
		});
		if (!force && this.isFresh()) {
			const cache = this.cache;
			return Promise.resolve({
				ok: true,
				modelCount: cache.models.length,
				fetchedAt: cache.fetchedAt,
				fromCache: true
			});
		}
		if (this.refreshing !== void 0) return this.refreshing;
		let run;
		run = this.doRefresh(signal).finally(() => {
			if (this.refreshing === run) this.refreshing = void 0;
		});
		this.refreshing = run;
		return run;
	}
	async doRefresh(signal) {
		const previous = this.cache;
		const headers = { accept: "application/json" };
		if (previous?.etag !== void 0) headers["if-none-match"] = previous.etag;
		try {
			const timeoutSignal = AbortSignal.timeout(this.timeoutMs);
			const requestSignal = signal === void 0 ? timeoutSignal : AbortSignal.any([signal, timeoutSignal]);
			const response = await this.fetchImpl(this.apiUrl, {
				method: "GET",
				headers,
				signal: requestSignal
			});
			if (signal?.aborted) throw abortError();
			if (response.status === 304) {
				if (previous === void 0 || previous.models.length === 0) throw new Error("models.dev returned 304 without a cached catalog");
				if (signal?.aborted) throw abortError();
				const fetchedAt = this.clock();
				const updated = {
					...previous,
					fetchedAt
				};
				this.cache = updated;
				this.lastErrorMessage = void 0;
				await this.persist(updated);
				if (signal?.aborted) throw abortError();
				return {
					ok: true,
					modelCount: updated.models.length,
					fetchedAt,
					fromCache: true
				};
			}
			if (!response.ok) throw new Error(`models.dev request failed with HTTP ${response.status}`);
			const payload = await response.json();
			if (signal?.aborted) throw abortError();
			const models = parseModelsDevPayload(payload);
			if (models.length === 0) throw new Error("models.dev payload contained no models");
			const fetchedAt = this.clock();
			const etag = typeof response.headers?.get === "function" ? response.headers.get("etag") : null;
			const next = {
				...etag === null || etag === void 0 || etag === "" ? {} : { etag },
				fetchedAt,
				models
			};
			this.cache = next;
			this.lastErrorMessage = void 0;
			await this.persist(next);
			if (signal?.aborted) throw abortError();
			return {
				ok: true,
				modelCount: models.length,
				fetchedAt,
				fromCache: false
			};
		} catch (error) {
			if (signal?.aborted) return {
				ok: false,
				modelCount: previous?.models.length ?? 0,
				fetchedAt: previous?.fetchedAt ?? 0,
				fromCache: previous !== void 0
			};
			this.recordError(error);
			return {
				ok: false,
				modelCount: previous?.models.length ?? 0,
				fetchedAt: previous?.fetchedAt ?? 0,
				fromCache: previous !== void 0
			};
		}
	}
	async persist(cache) {
		if (this.storage === void 0) return;
		try {
			await this.storage.save(cache);
		} catch (error) {
			this.recordError(error);
		}
	}
	recordError(error) {
		this.lastErrorMessage = error instanceof Error ? error.message : String(error);
		this.onError?.(error);
	}
};
function abortError() {
	const error = /* @__PURE__ */ new Error("pricing refresh aborted");
	error.name = "AbortError";
	return error;
}
function parseDateMs(value) {
	if (value === void 0) return void 0;
	const parsed = Date.parse(value);
	return Number.isFinite(parsed) ? parsed : void 0;
}
/** Newest known timestamp of an entry (`last_updated` or `release_date`). */
function modelTimestampMs(entry) {
	const release = parseDateMs(entry.releaseDate);
	const updated = parseDateMs(entry.lastUpdated);
	if (release === void 0) return updated;
	if (updated === void 0) return release;
	return Math.max(release, updated);
}
function clampListLimit(limit) {
	if (limit === void 0 || !Number.isFinite(limit)) return 100;
	return Math.min(500, Math.max(1, Math.trunc(limit)));
}
function compareCatalogItems(left, right) {
	if (left.provider !== right.provider) return left.provider < right.provider ? -1 : 1;
	if (left.model !== right.model) return left.model < right.model ? -1 : 1;
	return 0;
}
function toCatalogItem(entry) {
	const cost = entry.cost;
	return {
		provider: entry.providerId,
		model: entry.modelId,
		input: cost?.input ?? null,
		output: cost?.output ?? null,
		cacheRead: cost?.cacheRead ?? null,
		cacheWrite: cost?.cacheWrite ?? null
	};
}
/**
* Query the trimmed pricing catalog for the `pricing.list` RPC.
*
* With a non-empty query, entries are searched across the full recent catalog:
* models with a `release_date` / `last_updated` within the last 365 days.
* Legacy caches without any date metadata are searched unfiltered so an old
* cache stays usable until the next refresh.
*
* With an empty query and ledger usage, only catalog entries matched by the
* ledger's `(provider, model)` pairs are returned. With an empty query and an
* empty ledger, the recent catalog itself is returned (first `limit` entries).
* @param entries - current catalog entries.
* @param updatedAt - catalog fetch timestamp, or null when uncached.
* @param params - optional case-insensitive query and page size.
* @param options - clock and ledger usage.
* @returns sorted, filtered, and truncated catalog items plus counts.
*/
function queryPricingList(entries, updatedAt, params = {}, options = {}) {
	const now = options.now ?? Date.now();
	const usedModels = options.usedModels ?? [];
	const needle = (params.query ?? "").trim().toLowerCase();
	const limit = clampListLimit(params.limit);
	const cutoff = now - RECENT_MODEL_WINDOW_MS;
	const hasAnyDates = entries.some((entry) => modelTimestampMs(entry) !== void 0);
	const isRecent = (entry) => {
		if (!hasAnyDates) return true;
		const timestamp = modelTimestampMs(entry);
		return timestamp === void 0 || timestamp >= cutoff;
	};
	const matchesQuery = (entry) => {
		if (needle === "") return true;
		const provider = entry.providerId;
		const model = entry.modelId;
		const haystack = `${provider}/${model}`.toLowerCase();
		const providerMatches = provider.toLowerCase().includes(needle);
		const modelMatches = model.toLowerCase().includes(needle);
		return providerMatches || modelMatches || haystack.includes(needle);
	};
	const matched = [];
	if (needle !== "") {
		for (const entry of entries) if (isRecent(entry) && matchesQuery(entry)) matched.push(toCatalogItem(entry));
	} else if (usedModels.length > 0) {
		const matcher = new ModelMatcher(entries);
		const seen = /* @__PURE__ */ new Set();
		for (const used of usedModels) {
			const entry = matcher.match(used.provider, used.model).entry;
			if (entry === void 0) continue;
			const key = `${entry.providerId}\u0000${entry.modelId}`;
			if (seen.has(key)) continue;
			seen.add(key);
			matched.push(toCatalogItem(entry));
		}
	} else for (const entry of entries) if (isRecent(entry)) matched.push(toCatalogItem(entry));
	matched.sort(compareCatalogItems);
	return {
		updatedAt,
		total: entries.length,
		matched: matched.length,
		items: matched.slice(0, limit)
	};
}

// src/host/calculator.ts
const MILLION = 1e6;
/**
* Coerce one count to a finite non-negative number.
* @param value - count read from a bucket.
* @returns a safe count.
*/
function safeCount(value) {
	if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
	return value;
}
/**
* Shared pricing implementation behind both public calculators.
*
* Rules (docs/DESIGN.md §4.2):
* - no match or an entry without `cost` yields `0` with `unmatched` / `no-price`;
* - `cost.input === 0 && cost.output === 0` yields `free`;
* - cache read/write missing their own price fall back to the input price;
* - reasoning tokens are billed at `cost.reasoning` when present, otherwise
*   folded into the normal output price.
* @param counts - token counts to price.
* @param match - match result from the current pricing catalog.
* @returns total cost, status, and per-category USD cost parts.
*/
function computeTokenCost(counts, match) {
	const zeroParts = () => ({
		input: 0,
		output: 0,
		cacheRead: 0,
		cacheWrite: 0
	});
	if (match === null || match === void 0 || match.matchType === "unmatched" || match.entry === void 0) return {
		costUsd: 0,
		pricingStatus: "unmatched",
		costParts: zeroParts()
	};
	const cost = match.entry.cost;
	if (cost === void 0) return {
		costUsd: 0,
		pricingStatus: "no-price",
		costParts: zeroParts()
	};
	const costInput = safeCount(cost.input);
	const costOutput = safeCount(cost.output);
	const costCacheRead = safeCount(cost.cacheRead ?? costInput);
	const costCacheWrite = safeCount(cost.cacheWrite ?? costInput);
	const costReasoning = cost.reasoning === void 0 ? void 0 : safeCount(cost.reasoning);
	const inputTokens = safeCount(counts.inputTokens);
	const outputTokens = safeCount(counts.outputTokens);
	const cacheReadTokens = safeCount(counts.cacheReadTokens);
	const cacheWriteTokens = safeCount(counts.cacheWriteTokens);
	const reasoningTokens = safeCount(counts.reasoningTokens);
	const inputCost = inputTokens * costInput / MILLION;
	const cacheReadCost = cacheReadTokens * costCacheRead / MILLION;
	const cacheWriteCost = cacheWriteTokens * costCacheWrite / MILLION;
	let outputCost;
	if (costReasoning !== void 0 && reasoningTokens > 0) outputCost = (Math.max(0, outputTokens - reasoningTokens) * costOutput + reasoningTokens * costReasoning) / MILLION;
	else outputCost = outputTokens * costOutput / MILLION;
	return {
		costUsd: inputCost + cacheReadCost + cacheWriteCost + outputCost,
		pricingStatus: costInput === 0 && costOutput === 0 && costCacheRead === 0 && costCacheWrite === 0 && (costReasoning === void 0 || costReasoning === 0) ? "free" : match.isReferencePrice || match.matchType === "canonical" || match.matchType === "keyword" ? "reference" : "matched",
		costParts: {
			input: inputCost,
			output: outputCost,
			cacheRead: cacheReadCost,
			cacheWrite: cacheWriteCost
		}
	};
}
/**
* Same cost calculation as {@link calculateTokenCost}, additionally exposing
* the USD parts that sum to the total. `output` includes reasoning billing.
* @param counts - token counts to price.
* @param match - match result from the current pricing catalog.
* @returns total cost, status, and USD cost parts.
*/
function calculateTokenCostBreakdown(counts, match) {
	return computeTokenCost(counts, match);
}

// src/host/range.ts
const MINUTE_MS = 6e4;
const HOUR_MS$1 = 36e5;
const DAY_MS = 864e5;
/**
* Align an instant to the start of its local period for a fixed UTC offset.
* @param epochMs - UTC instant in milliseconds.
* @param offsetMs - offset east of UTC in milliseconds.
* @param periodMs - period length (hour or day).
* @returns the period start as a UTC epoch millisecond value.
*/
function alignToLocalPeriod(epochMs, offsetMs, periodMs) {
	return Math.floor((epochMs + offsetMs) / periodMs) * periodMs - offsetMs;
}
/** Floor an instant to the start of its UTC hour bucket. */
function floorUtcHour(epochMs) {
	return Math.floor(epochMs / HOUR_MS$1) * HOUR_MS$1;
}
/**
* Default granularity for a preset: hourly for the last day, daily otherwise.
* @param range - selected preset, if any.
* @returns granularity used when the caller did not specify one.
*/
function defaultGranularityFor(range) {
	return range === "24h" ? "hour" : "day";
}
function isFiniteNumber(value) {
	return typeof value === "number" && Number.isFinite(value);
}
function resolveAllHistory(buckets, nowMs, offsetMs) {
	let earliest;
	let latest;
	for (const bucket of buckets) {
		if (!isFiniteNumber(bucket.hourEpochMs)) continue;
		const hour = floorUtcHour(bucket.hourEpochMs);
		if (earliest === void 0 || hour < earliest) earliest = hour;
		if (latest === void 0 || hour > latest) latest = hour;
	}
	if (earliest === void 0) return {
		startMs: alignToLocalPeriod(nowMs, offsetMs, DAY_MS),
		endMs: nowMs
	};
	return {
		startMs: earliest,
		endMs: latest !== void 0 && latest > nowMs ? latest : nowMs
	};
}
/**
* Resolve the effective query range and granularity for one `usage.query`.
* Throws `RangeError` when the parameters cannot define a valid range.
* @param params - raw query parameters.
* @param buckets - current ledger buckets (used only by the `all` preset).
* @param nowMs - reference instant for preset ranges.
* @returns concrete inclusive bounds and the granularity to use.
*/
function resolveUsageRange(params, buckets, nowMs = Date.now()) {
	if (!isFiniteNumber(params.tzOffsetMinutes) || Math.abs(params.tzOffsetMinutes) > 840) throw new RangeError("usage.query tzOffsetMinutes must be a finite offset within ±14 hours");
	if (!isFiniteNumber(nowMs)) throw new RangeError("usage.query nowMs must be a finite number");
	const granularity = params.granularity ?? defaultGranularityFor(params.range);
	if (granularity !== "hour" && granularity !== "day") throw new RangeError(`usage.query granularity must be 'hour' or 'day'`);
	const offsetMs = params.tzOffsetMinutes * MINUTE_MS;
	const range = params.range;
	if (range === "all") return {
		...resolveAllHistory(buckets, nowMs, offsetMs),
		granularity
	};
	const startMs = params.startMs;
	const endMs = params.endMs;
	if (!isFiniteNumber(startMs) || !isFiniteNumber(endMs)) {
		if (range === "custom") throw new RangeError("usage.query custom range requires finite startMs and endMs");
		throw new RangeError("usage.query requires finite startMs and endMs");
	}
	if (endMs < startMs) throw new RangeError("usage.query requires endMs >= startMs");
	return {
		startMs,
		endMs,
		granularity
	};
}

// src/host/query.ts
const HOUR_MS = 36e5;
/** Upper bound on emitted series points (guards huge RPC ranges). */
const MAX_SERIES_POINTS = 2e4;
function periodMsOf(granularity) {
	return granularity === "hour" ? HOUR_MS : DAY_MS;
}
function emptyCounts() {
	return {
		inputTokens: 0,
		outputTokens: 0,
		cacheReadTokens: 0,
		cacheWriteTokens: 0,
		reasoningTokens: 0,
		requests: 0
	};
}
function totalTokensOf(counts) {
	return counts.inputTokens + counts.outputTokens + counts.cacheReadTokens + counts.cacheWriteTokens;
}
/**
* Placeholder `unknown/unknown` buckets with no tokens (including reasoning)
* carry no filter information and are excluded from filter options.
*/
function isZeroUnknownBucket(bucket) {
	return bucket.provider === "unknown" && bucket.model === "unknown" && bucket.inputTokens + bucket.outputTokens + bucket.reasoningTokens + bucket.cacheReadTokens + bucket.cacheWriteTokens === 0;
}
function addCounts(target, source) {
	target.inputTokens += source.inputTokens;
	target.outputTokens += source.outputTokens;
	target.cacheReadTokens += source.cacheReadTokens;
	target.cacheWriteTokens += source.cacheWriteTokens;
	target.reasoningTokens += source.reasoningTokens;
	target.requests += source.requests;
}
function matchKey(provider, model) {
	return `${provider}\u0000${model}`;
}
/** Last-use timestamp of one bucket: `updatedAt`, falling back to the hour start. */
function bucketUsedAt(bucket) {
	return typeof bucket.updatedAt === "number" && Number.isFinite(bucket.updatedAt) ? bucket.updatedAt : bucket.hourEpochMs;
}
function matchedOf(entry) {
	if (entry === void 0) return {};
	return {
		matchedProviderId: entry.providerId,
		matchedModelId: entry.modelId
	};
}
/** Normalize a catalog price the same way the calculator sanitizes counts. */
function priceAmount(value) {
	return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}
/**
* Standard unit pricing of a matched entry, omitted for unmatched entries and
* entries without a cost quote (mirrors the pricing status rules).
*/
function unitPricingOf(entry) {
	const cost = entry?.cost;
	if (cost === void 0) return {};
	return { unitPricing: {
		input: priceAmount(cost.input),
		output: priceAmount(cost.output),
		...cost.cacheRead === void 0 ? {} : { cacheRead: priceAmount(cost.cacheRead) },
		...cost.cacheWrite === void 0 ? {} : { cacheWrite: priceAmount(cost.cacheWrite) }
	} };
}
function compareAggregatedRows(left, right) {
	if (left.costUsd !== right.costUsd) return right.costUsd - left.costUsd;
	if (left.totalTokens !== right.totalTokens) return right.totalTokens - left.totalTokens;
	if (left.provider !== right.provider) return left.provider < right.provider ? -1 : 1;
	return left.model < right.model ? -1 : left.model > right.model ? 1 : 0;
}
/** Whether a bucket contributes anything worth listing as a point source. */
function hasSourceContribution(bucket, costUsd) {
	return bucket.requests > 0 || bucket.inputTokens !== 0 || bucket.outputTokens !== 0 || bucket.cacheReadTokens !== 0 || bucket.cacheWriteTokens !== 0 || bucket.reasoningTokens !== 0 || costUsd !== 0;
}
/**
* Aggregate buckets into summary totals, a zero-filled time series, and a
* provider/model breakdown.
*
* Granularity only controls display grouping and never changes which buckets
* are selected: the range is the closed UTC-hour interval
* `[floorHour(startMs), floorHour(endMs)]`, so switching between hourly and
* daily views keeps totals and breakdown rows identical. Selected buckets are
* then grouped by the local hour/day aligned to the client's fixed UTC offset
* (UTC+8 = `tzOffsetMinutes: 480`), and every period from the first to the last
* selected bucket is emitted, including empty ones with zero tokens and cost.
* @param buckets - hour buckets from the ledger (unfiltered).
* @param matcher - current pricing matcher.
* @param pricingMeta - catalog freshness metadata copied into the result.
* @param params - range/preset, granularity, timezone offset, and provider/model filters.
* @param nowMs - reference instant used to resolve preset ranges (defaults to `Date.now()`).
* @returns summary, series, breakdown, available filters, and pricing metadata.
*/
function queryUsage(buckets, matcher, pricingMeta, params, nowMs = Date.now()) {
	const { startMs, endMs, granularity } = resolveUsageRange(params, buckets, nowMs);
	const offsetMs = params.tzOffsetMinutes * MINUTE_MS;
	const periodMs = periodMsOf(granularity);
	const rangeStartHour = floorUtcHour(startMs);
	const rangeEndHour = floorUtcHour(endMs);
	const startPeriod = alignToLocalPeriod(rangeStartHour, offsetMs, periodMs);
	const endPeriod = alignToLocalPeriod(rangeEndHour, offsetMs, periodMs);
	const periodCount = Math.floor((endPeriod - startPeriod) / periodMs) + 1;
	if (periodCount > 2e4) throw new RangeError(`usage.query range spans ${periodCount} periods; narrow the range or use a coarser granularity`);
	const providerFilter = params.provider === "" ? void 0 : params.provider;
	const modelFilter = params.model === "" ? void 0 : params.model;
	const workdirFilter = params.workdir === void 0 ? void 0 : params.workdir === "__uncategorized__" ? "" : normalizeWorkdir(params.workdir);
	const providerSet = /* @__PURE__ */ new Set();
	const modelSet = /* @__PURE__ */ new Set();
	const modelsByProvider = /* @__PURE__ */ new Map();
	const workdirSet = /* @__PURE__ */ new Set();
	const rangeBuckets = [];
	for (const bucket of buckets) {
		if (bucket.hourEpochMs < rangeStartHour || bucket.hourEpochMs > rangeEndHour) continue;
		const period = alignToLocalPeriod(bucket.hourEpochMs, offsetMs, periodMs);
		const workdir = normalizeWorkdir(bucket.workdir);
		rangeBuckets.push({
			bucket,
			period,
			workdir
		});
		if (isZeroUnknownBucket(bucket)) continue;
		providerSet.add(bucket.provider);
		modelSet.add(bucket.model);
		workdirSet.add(workdir);
		let models = modelsByProvider.get(bucket.provider);
		if (models === void 0) {
			models = /* @__PURE__ */ new Set();
			modelsByProvider.set(bucket.provider, models);
		}
		models.add(bucket.model);
	}
	const filters = {
		providers: [...providerSet].sort(),
		models: [...modelSet].sort(),
		modelsByProvider: Object.fromEntries([...modelsByProvider.entries()].sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0).map(([provider, models]) => [provider, [...models].sort()])),
		workdirs: [...workdirSet].sort((left, right) => {
			if (left === right) return 0;
			if (left === "") return 1;
			if (right === "") return -1;
			return left < right ? -1 : 1;
		})
	};
	const series = [];
	for (let index = 0; index < periodCount; index += 1) series.push({
		bucketMs: startPeriod + index * periodMs,
		...emptyCounts(),
		totalTokens: 0,
		costUsd: 0,
		sources: []
	});
	const breakdown = /* @__PURE__ */ new Map();
	const sourceMaps = /* @__PURE__ */ new Map();
	const summaryCounts = emptyCounts();
	let summaryCost = 0;
	const summaryCostParts = {
		input: 0,
		output: 0,
		cacheRead: 0,
		cacheWrite: 0
	};
	const matchCache = /* @__PURE__ */ new Map();
	for (const { bucket, period, workdir } of rangeBuckets) {
		if (providerFilter !== void 0 && bucket.provider !== providerFilter) continue;
		if (modelFilter !== void 0 && bucket.model !== modelFilter) continue;
		if (workdirFilter !== void 0 && workdir !== workdirFilter) continue;
		const key = matchKey(bucket.provider, bucket.model);
		let match = matchCache.get(key);
		if (match === void 0) {
			match = matcher.match(bucket.provider, bucket.model);
			matchCache.set(key, match);
		}
		const { costUsd, pricingStatus, costParts } = calculateTokenCostBreakdown(bucket, match);
		const seriesIndex = Math.floor((period - startPeriod) / periodMs);
		const point = series[seriesIndex];
		addCounts(point, bucket);
		point.costUsd += costUsd;
		if (hasSourceContribution(bucket, costUsd)) {
			let sources = sourceMaps.get(seriesIndex);
			if (sources === void 0) {
				sources = /* @__PURE__ */ new Map();
				sourceMaps.set(seriesIndex, sources);
			}
			let source = sources.get(key);
			if (source === void 0) {
				const canonicalModel = canonicalModelNameOf(match.entry);
				source = {
					provider: bucket.provider,
					model: bucket.model,
					...canonicalModel === void 0 ? {} : { canonicalModel },
					...emptyCounts(),
					costUsd: 0,
					pricingStatus
				};
				sources.set(key, source);
			}
			addCounts(source, bucket);
			source.costUsd += costUsd;
		}
		let row = breakdown.get(key);
		if (row === void 0) {
			const canonicalModel = canonicalModelNameOf(match.entry);
			row = {
				provider: bucket.provider,
				model: bucket.model,
				lastUsedAt: bucketUsedAt(bucket),
				...canonicalModel === void 0 ? {} : { canonicalModel },
				...emptyCounts(),
				costUsd: 0,
				costParts: {
					input: 0,
					output: 0,
					cacheRead: 0,
					cacheWrite: 0
				},
				matchType: match.matchType,
				pricingStatus,
				isReferencePrice: match.isReferencePrice,
				...matchedOf(match.entry),
				...unitPricingOf(match.entry)
			};
			breakdown.set(key, row);
		}
		const usedAt = bucketUsedAt(bucket);
		if (usedAt > row.lastUsedAt) row.lastUsedAt = usedAt;
		addCounts(row, bucket);
		row.costUsd += costUsd;
		row.costParts.input += costParts.input;
		row.costParts.output += costParts.output;
		row.costParts.cacheRead += costParts.cacheRead;
		row.costParts.cacheWrite += costParts.cacheWrite;
		addCounts(summaryCounts, bucket);
		summaryCost += costUsd;
		summaryCostParts.input += costParts.input;
		summaryCostParts.output += costParts.output;
		summaryCostParts.cacheRead += costParts.cacheRead;
		summaryCostParts.cacheWrite += costParts.cacheWrite;
	}
	for (let index = 0; index < series.length; index += 1) {
		const point = series[index];
		point.totalTokens = totalTokensOf(point);
		const sources = sourceMaps.get(index);
		if (sources === void 0) {
			point.sources = [];
			continue;
		}
		point.sources = [...sources.values()].map((source) => ({
			...source,
			totalTokens: totalTokensOf(source)
		})).sort(compareAggregatedRows);
	}
	const breakdownRows = [...breakdown.values()].map((row) => ({
		...row,
		totalTokens: totalTokensOf(row)
	})).sort(compareAggregatedRows);
	const promptTokens = summaryCounts.inputTokens + summaryCounts.cacheReadTokens + summaryCounts.cacheWriteTokens;
	return {
		summary: {
			...summaryCounts,
			totalTokens: totalTokensOf(summaryCounts),
			costUsd: summaryCost,
			cacheHitRate: promptTokens > 0 ? summaryCounts.cacheReadTokens / promptTokens : 0,
			costParts: summaryCostParts
		},
		series,
		breakdown: breakdownRows,
		filters,
		pricingMeta: {
			fetchedAt: pricingMeta.fetchedAt,
			modelCount: pricingMeta.modelCount
		}
	};
}

// src/host/index.ts
/** Plugin identity used in diagnostics. */
const name = "ai-usage";
/**
* Required Host services: durable storage and the session query corpus.
* `sessionPersistence` is optional and read with `ctx.get` at scan time:
* Cordis 4.2.1 `inject` has no optional-entry form (its object form maps a
* service name to intercept config), so declaring it there would make it a
* hard dependency.
*/
const inject = ["storageDomain", "sessionQuery"];
/**
* Standard-schema config validator (no runtime dependency). Rejects unknown
* keys so a mistyped `config` entry in `cordis.patch.yml` fails loudly.
*/
const Config = { "~standard": {
	version: 1,
	vendor: "moving-hawk",
	validate(value) {
		if (value === void 0) return { value: {} };
		if (typeof value !== "object" || value === null || Array.isArray(value)) return { issues: [{
			message: "ai-usage config must be an object",
			path: []
		}] };
		const keys = Object.keys(value);
		if (keys.length > 0) return { issues: keys.map((key) => ({
			message: `unknown ai-usage config key "${key}"`,
			path: [key]
		})) };
		return { value: {} };
	}
} };
/** Default initial delay before retrying an incomplete cold history scan. */
const DEFAULT_SCAN_RETRY_INITIAL_DELAY_MS = 2e3;
/** Default upper bound for cold-scan retry backoff. */
const DEFAULT_SCAN_RETRY_MAX_DELAY_MS = 6e4;
function readRetryDelay(value, fallback) {
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return fallback;
	return Math.floor(value);
}
/**
* Create a cancellable exponential-backoff timer used to retry an incomplete
* cold history scan. Kept as a small pure helper so tests can exercise custom
* delays without changing production defaults.
*/
function createScanRetryScheduler(task, options = {}) {
	const initialDelayMs = readRetryDelay(options.initialDelayMs, DEFAULT_SCAN_RETRY_INITIAL_DELAY_MS);
	const maxDelayMs = Math.max(initialDelayMs, readRetryDelay(options.maxDelayMs, DEFAULT_SCAN_RETRY_MAX_DELAY_MS));
	let delayMs = initialDelayMs;
	let timer;
	return {
		schedule() {
			if (timer !== void 0) return;
			const waitMs = delayMs;
			delayMs = Math.min(delayMs * 2, maxDelayMs);
			timer = setTimeout(() => {
				timer = void 0;
				task();
			}, waitMs);
			timer.unref?.();
		},
		cancel() {
			if (timer === void 0) return;
			clearTimeout(timer);
			timer = void 0;
		},
		reset() {
			if (timer !== void 0) {
				clearTimeout(timer);
				timer = void 0;
			}
			delayMs = initialDelayMs;
		}
	};
}
/**
* Build the Host plugin with custom cold-scan retry backoff. Exported for
* tests and diagnostics; `apply` uses the production defaults.
*/
function createHostPlugin(options = {}) {
	return {
		name,
		inject,
		Config,
		apply: (ctx, config = {}) => applyWithRetry(ctx, config, options)
	};
}
function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
const CORDIS_ORIGINAL = Symbol.for("cordis.original");
/**
* Unwrap Cordis traceable service proxies to the original service object so
* identity comparisons stay stable across separate reads. The proxy is still
* used for `list` / `stat` calls.
*/
function persistenceIdentity(value) {
	if (value === void 0) return void 0;
	let current = value;
	for (let depth = 0; depth < 8; depth += 1) {
		if (current === null || typeof current !== "object" && typeof current !== "function") return current;
		let next;
		try {
			next = current[CORDIS_ORIGINAL];
		} catch {
			return current;
		}
		if (next === void 0 || next === current) return current;
		current = next;
	}
	return current;
}
const USAGE_QUERY_RANGES = [
	"24h",
	"7d",
	"30d",
	"custom",
	"all"
];
/**
* Validate and normalize one `usage.query` RPC payload.
* Exported for host unit tests.
*/
function parseUsageQueryParams(payload) {
	if (!isRecord(payload)) throw new Error("usage.query expects an object payload");
	const { startMs, endMs, granularity, tzOffsetMinutes, provider, model, workdir, range } = payload;
	if (range !== void 0 && (typeof range !== "string" || !USAGE_QUERY_RANGES.includes(range))) throw new Error("usage.query range must be '24h', '7d', '30d', 'custom', or 'all'");
	if (typeof tzOffsetMinutes !== "number" || !Number.isFinite(tzOffsetMinutes)) throw new Error("usage.query tzOffsetMinutes must be a finite number");
	if (provider !== void 0 && typeof provider !== "string") throw new Error("usage.query provider must be a string");
	if (model !== void 0 && typeof model !== "string") throw new Error("usage.query model must be a string");
	if (workdir !== void 0 && typeof workdir !== "string") throw new Error("usage.query workdir must be a string");
	const filterFields = {
		...provider === void 0 || provider === "" ? {} : { provider },
		...model === void 0 || model === "" ? {} : { model },
		...workdir === void 0 ? {} : { workdir: workdir === "__uncategorized__" ? "" : normalizeWorkdir(workdir) }
	};
	if (range === "all") {
		if (startMs !== void 0 && (typeof startMs !== "number" || !Number.isFinite(startMs))) throw new Error("usage.query startMs must be a finite number");
		if (endMs !== void 0 && (typeof endMs !== "number" || !Number.isFinite(endMs))) throw new Error("usage.query endMs must be a finite number");
		if (granularity !== void 0 && granularity !== "hour" && granularity !== "day") throw new Error("usage.query granularity must be 'hour' or 'day'");
		return {
			range: "all",
			...startMs === void 0 ? {} : { startMs },
			...endMs === void 0 ? {} : { endMs },
			...granularity === void 0 ? {} : { granularity },
			tzOffsetMinutes,
			...filterFields
		};
	}
	if (typeof startMs !== "number" || !Number.isFinite(startMs)) throw new Error("usage.query startMs must be a finite number");
	if (typeof endMs !== "number" || !Number.isFinite(endMs)) throw new Error("usage.query endMs must be a finite number");
	if (granularity !== "hour" && granularity !== "day") throw new Error("usage.query granularity must be 'hour' or 'day'");
	return {
		startMs,
		endMs,
		granularity,
		tzOffsetMinutes,
		...range === void 0 ? {} : { range },
		...filterFields
	};
}
/**
* Validate and normalize one `pricing.list` RPC payload.
* Exported for host unit tests.
*/
function parsePricingListParams(payload) {
	if (payload === void 0 || payload === null) return {};
	if (!isRecord(payload)) throw new Error("pricing.list expects an object payload");
	const { query, limit } = payload;
	if (query !== void 0 && typeof query !== "string") throw new Error("pricing.list query must be a string");
	if (limit !== void 0 && (typeof limit !== "number" || !Number.isFinite(limit))) throw new Error("pricing.list limit must be a finite number");
	return {
		...query === void 0 ? {} : { query },
		...limit === void 0 ? {} : { limit }
	};
}
/** Distinct `(provider, model)` pairs recorded in the ledger, preserving order. */
function collectUsedModels(buckets) {
	const seen = /* @__PURE__ */ new Set();
	const used = [];
	for (const bucket of buckets) {
		const key = `${bucket.provider}\u0000${bucket.model}`;
		if (seen.has(key)) continue;
		seen.add(key);
		used.push({
			provider: bucket.provider,
			model: bucket.model
		});
	}
	return used;
}
function failure(code, message) {
	return {
		ok: false,
		error: {
			code,
			message,
			details: {}
		}
	};
}
/** Upper bound on waiting for an aborted pricing refresh while shutting down. */
const SHUTDOWN_REFRESH_WAIT_MS = 250;
/**
* Wait for a promise to settle, but never longer than `timeoutMs`. Rejections
* are observed so an abandoned refresh cannot become an unhandled rejection.
*/
async function settleWithin(promise, timeoutMs) {
	let timer;
	try {
		await Promise.race([promise.then(() => void 0, () => void 0), new Promise((resolve) => {
			timer = setTimeout(resolve, timeoutMs);
		})]);
	} finally {
		if (timer !== void 0) clearTimeout(timer);
	}
}
/**
* Mount the AI usage Host plugin.
* @param ctx - plugin context.
* @param config - validated empty configuration.
*/
async function apply(ctx, config = {}) {
	return applyWithRetry(ctx, config, {});
}
async function applyWithRetry(ctx, _config, retryOptions) {
	const legacyDomain = await ctx.storageDomain.open(aiUsageDomain);
	let pricingDomain;
	try {
		pricingDomain = await ctx.storageDomain.open(aiUsagePricingDomain);
	} catch (error) {
		await legacyDomain.close().catch(() => void 0);
		throw error;
	}
	let ledger;
	let indexer;
	let timer;
	let scan;
	let scanRetry;
	let currentPersistence;
	let currentPersistenceId;
	let scannedPersistenceId;
	let scanInFlight = false;
	let scanHasRun = false;
	let pendingRescan = false;
	let bindingCounter = 0;
	let activeBindingToken = 0;
	let migrationPending = true;
	let migrationAttempt;
	let closing = false;
	const refreshAbort = new AbortController();
	let refreshInFlight;
	ctx.effect(() => async () => {
		closing = true;
		pendingRescan = false;
		refreshAbort.abort();
		scanRetry?.cancel();
		indexer?.stop();
		if (timer !== void 0) clearInterval(timer);
		if (scan !== void 0) try {
			await scan;
		} catch (error) {
			ctx.logger.warn(`ai-usage: history scan ended with an error: ${String(error)}`);
		}
		if (refreshInFlight !== void 0) await settleWithin(refreshInFlight, SHUTDOWN_REFRESH_WAIT_MS);
		if (migrationAttempt !== void 0) try {
			await migrationAttempt;
		} catch (error) {
			ctx.logger.warn(`ai-usage: settling the pricing migration before close failed: ${String(error)}`);
		}
		try {
			await ledger?.dispose();
		} finally {
			try {
				await legacyDomain.close();
			} finally {
				await pricingDomain.close();
			}
		}
	}, "ai-usage: storage");
	const reportError = (error) => {
		ctx.logger.warn(`ai-usage: ${error instanceof Error ? error.message : String(error)}`);
	};
	const legacyGlobal = new LegacyGlobalPort(legacyDomain.global);
	const ledgerStore = new StorageDomainLedgerStore({
		buckets: legacyDomain.table("buckets"),
		cursors: legacyDomain.table("cursors"),
		global: legacyGlobal
	});
	await recoverPendingBatch(ledgerStore);
	const attemptLegacyMigration = () => {
		if (migrationAttempt !== void 0) return migrationAttempt;
		migrationAttempt = (async () => {
			try {
				const result = await migrateLegacyPricing(legacyGlobal, pricingDomain.global);
				migrationPending = result.pending;
				if (result.error !== void 0) reportError(result.error);
			} catch (error) {
				migrationPending = true;
				reportError(error);
			}
		})().finally(() => {
			migrationAttempt = void 0;
		});
		return migrationAttempt;
	};
	await attemptLegacyMigration();
	ledger = await UsageLedger.create(ledgerStore, {
		onError: reportError,
		recoverPendingBatch: false
	});
	const activeLedger = ledger;
	const catalog = new PricingCatalog({
		storage: {
			load() {
				const current = pricingDomain.global.get();
				if (hasPricingCacheData(current)) return pricingFieldsOf(current);
				if (migrationPending) {
					const legacy = legacyGlobal.get();
					if (hasPricingCacheData(legacy)) return pricingFieldsOf(legacy);
				}
			},
			async save(cache) {
				if (closing) throw new Error("ai-usage: pricing storage is closed");
				await pricingDomain.global.set(cache);
				if (migrationPending && !closing) await attemptLegacyMigration();
			}
		},
		onError: reportError
	});
	await catalog.loadCache();
	let matcher = new ModelMatcher(catalog.getEntries());
	const rebuildMatcher = () => {
		matcher = new ModelMatcher(catalog.getEntries());
	};
	const refreshCatalog = async (force) => {
		if (closing) throw new Error("ai-usage is shutting down");
		if (migrationPending) await attemptLegacyMigration();
		if (closing) throw new Error("ai-usage is shutting down");
		const run = catalog.refresh(force, refreshAbort.signal);
		refreshInFlight = run;
		try {
			const result = await run;
			if (result.ok && !closing) rebuildMatcher();
			return result;
		} finally {
			if (refreshInFlight === run) refreshInFlight = void 0;
		}
	};
	indexer = new UsageIndexer({
		ledger: activeLedger,
		onError: reportError,
		...retryOptions.watermarkSyncDelayMs === void 0 ? {} : { watermarkSyncDelayMs: retryOptions.watermarkSyncDelayMs }
	});
	const activeIndexer = indexer;
	ctx.on("session/event", (session, event) => {
		activeIndexer.onSessionEvent(session, event);
	});
	const handler = async (method, payload, signal, peer) => {
		if (peer.principal.kind !== "owner") return failure("ai-usage/forbidden", "AI usage requests require owner access.");
		try {
			signal.throwIfAborted();
			switch (method) {
				case RPC_METHODS.usageQuery: {
					const params = parseUsageQueryParams(payload);
					return {
						ok: true,
						value: queryUsage(activeLedger.listBuckets(), matcher, catalog.getMeta(), params)
					};
				}
				case RPC_METHODS.pricingRefresh: {
					const force = isRecord(payload) && payload.force === true;
					return {
						ok: true,
						value: await refreshCatalog(force)
					};
				}
				case RPC_METHODS.pricingList: {
					const params = parsePricingListParams(payload);
					const meta = catalog.getMeta();
					const usedModels = collectUsedModels(activeLedger.listBuckets());
					return {
						ok: true,
						value: queryPricingList(catalog.getEntries(), meta.fetchedAt, params, { usedModels })
					};
				}
				case RPC_METHODS.indexerStatus: return {
					ok: true,
					value: activeIndexer.status
				};
				default: return failure("ai-usage/unknown-method", `Unknown AI usage method: ${method}`);
			}
		} catch (error) {
			if (signal.aborted) throw error;
			return failure("ai-usage/request-failed", error instanceof Error ? error.message : String(error));
		}
	};
	ctx.inject(["connection"], (scope) => {
		scope.effect(() => scope.connection.rpc.handle(RPC_CHANNEL, handler), "ai-usage: rpc");
	});
	const readPersistence = (from = ctx) => {
		try {
			const get = from.get;
			if (typeof get !== "function") return void 0;
			return get.call(from, "sessionPersistence");
		} catch {
			return;
		}
	};
	const updatePersistence = (next) => {
		currentPersistence = next;
		currentPersistenceId = persistenceIdentity(next);
		activeIndexer.setPersistence(next);
	};
	const requestRescan = () => {
		if (closing) return;
		if (scanInFlight) {
			pendingRescan = true;
			return;
		}
		runScan(true);
	};
	const bindPersistence = (service) => {
		if (service === void 0) return;
		const serviceId = persistenceIdentity(service);
		const changed = serviceId !== currentPersistenceId;
		if (changed) updatePersistence(service);
		if (!changed || closing || !scanHasRun || scannedPersistenceId === serviceId) return;
		if (scanInFlight) pendingRescan = true;
		else requestRescan();
	};
	updatePersistence(readPersistence());
	if (typeof ctx.inject === "function") ctx.inject(["sessionPersistence"], (scope) => {
		const token = ++bindingCounter;
		activeBindingToken = token;
		const service = scope.sessionPersistence ?? readPersistence(scope);
		bindPersistence(service);
		scope.effect(() => () => {
			if (activeBindingToken !== token) return;
			activeBindingToken = 0;
			updatePersistence(void 0);
		}, "ai-usage: session-persistence");
	});
	const runScan = (forceRescan = false) => {
		if (closing) return Promise.resolve();
		if (scanInFlight) {
			if (forceRescan) pendingRescan = true;
			return scan ?? Promise.resolve();
		}
		if (currentPersistence === void 0) {
			const late = readPersistence();
			if (late !== void 0) updatePersistence(late);
		}
		scanRetry?.cancel();
		scanHasRun = true;
		scanInFlight = true;
		scannedPersistenceId = persistenceIdentity(currentPersistence);
		const tracked = activeIndexer.scanHistory(ctx.sessionQuery, currentPersistence, { forceRescan }).then(() => void 0, (error) => {
			reportError(error);
		}).finally(() => {
			scanInFlight = false;
			if (closing) {
				pendingRescan = false;
				return;
			}
			if (pendingRescan) {
				pendingRescan = false;
				runScan(true);
				return;
			}
			if (activeIndexer.getStatus().ready) scanRetry?.reset();
			else scanRetry?.schedule();
		});
		scan = tracked;
		return tracked;
	};
	scanRetry = createScanRetryScheduler(() => {
		runScan();
	}, retryOptions);
	runScan(false);
	if (!catalog.isFresh()) refreshCatalog(false).catch(reportError);
	timer = setInterval(() => {
		if (closing) return;
		if (migrationPending) attemptLegacyMigration();
		if (!catalog.isFresh()) refreshCatalog(false).catch(reportError);
	}, 36e5);
	timer.unref?.();
}

export { Config, DEFAULT_SCAN_RETRY_INITIAL_DELAY_MS, DEFAULT_SCAN_RETRY_MAX_DELAY_MS, apply, createHostPlugin, createScanRetryScheduler, inject, name, parsePricingListParams, parseUsageQueryParams };