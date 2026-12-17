/**
 * Validates, resolves, and serializes root and child Skyways options, requests, and loads.
 * Metric defaults live on the root Skyways node and are inherited by child layers unless overridden.
 */

import type { CityNodeJSON, CityNodeOptions } from '../city-node.ts';
import type { LinkLoad, LinkRequest } from '../ports.ts';
import { validateNumber, validateString } from '../value-validation.ts';

/** Supported elevated routing patterns implemented in city-core. */
export const skywayPatterns = ['requests'] as const;
export type SkywayPattern = (typeof skywayPatterns)[number];

/** Shared physical defaults for elevated skyway decks and transitions. */
export interface SkywayMetrics {
	/** Maximum rise per horizontal meter, in [0.02, 0.12]. */
	readonly maxGrade: number;
	/** Minimum vertical headroom under and above decks in meters, in [2.6, 6]. */
	readonly headroom: number;
	/** Maximum vertical delta absorbed outdoors before requiring an internal core, in [0.2, 4]. */
	readonly maxOutdoorRise: number;
	/** Default walkway deck width in meters, in [1.5, 8]. */
	readonly width: number;
	/** Structural deck thickness below the walking surface in meters, in [0.15, 1]. */
	readonly thickness: number;
	/** Minimum horizontal chord span in meters, in [1, 40]. */
	readonly minSpan: number;
	/** Maximum horizontal chord span in meters, in [4, 160]. */
	readonly maxSpan: number;
	/** Minimum vertical clearance between crossing skyway decks in meters, in [3.5, 8]. */
	readonly clashGap: number;
}

/** Authored options accepted by new Skyways() and skyways.setValues(). */
export interface SkywaysOptions extends CityNodeOptions, Partial<SkywayMetrics> {
	readonly pattern?: SkywayPattern;
	readonly requests?: readonly LinkRequest[];
	readonly loads?: readonly LinkLoad[];
}

/** Fully resolved inputs for one Skyways node. */
export interface SkywaysInputs extends SkywayMetrics {
	readonly pattern: SkywayPattern;
	readonly requests: readonly LinkRequest[];
	readonly loads: readonly LinkLoad[];
}

/** Raw authored subset stored on a node so toJSON() omits inherited or default values. */
export type AuthoredSkywaysOptions = Omit<SkywaysOptions, 'name'>;

/** Serialized Skyways subtree containing authored inputs only (A3). */
export interface SkywaysJSON extends CityNodeJSON, AuthoredSkywaysOptions {
	readonly kind: 'Skyways';
}

export const defaults: SkywayMetrics = Object.freeze({
	maxGrade: 0.06,
	headroom: 2.6,
	maxOutdoorRise: 1.5,
	width: 2.4,
	thickness: 0.34,
	minSpan: 6,
	maxSpan: 60,
	clashGap: 3.5
});

const defaultPattern: SkywayPattern = 'requests';
const emptyRequests: readonly LinkRequest[] = Object.freeze([]);
const emptyLoads: readonly LinkLoad[] = Object.freeze([]);
const metricRules = {
	maxGrade: { type: 'number', min: 0.02, max: 0.12 },
	headroom: { type: 'number', min: 2.6, max: 6 },
	maxOutdoorRise: { type: 'number', min: 0.2, max: 4 },
	width: { type: 'number', min: 1.5, max: 8 },
	thickness: { type: 'number', min: 0.15, max: 1 },
	minSpan: { type: 'number', min: 1, max: 40 },
	maxSpan: { type: 'number', min: 4, max: 160 },
	clashGap: { type: 'number', min: 3.5, max: 8 }
} as const;
const metricKeys = Object.keys(metricRules) as (keyof SkywayMetrics)[];
const allowedKeys = new Set(['name', 'pattern', 'requests', 'loads', ...metricKeys]);
const requestFields = new Set(['key', 'from', 'to', 'strategy', 'width', 'tags']);
const loadFields = new Set(['key', 'flow', 'capacity', 'used']);

/** Validates an options object or patch and merges it with any prior authored options. */
export function readSkywaysOptions(
	patch: SkywaysOptions,
	previous: AuthoredSkywaysOptions = {}
): AuthoredSkywaysOptions & { readonly name?: string } {
	const raw = checkRecord('Skyways options', patch, allowedKeys);
	const next: Record<string, unknown> = { ...previous };
	for (const key of metricKeys) {
		if (raw[key] !== undefined) next[key] = validateNumber(key, raw[key], metricRules[key]);
	}
	if (raw.pattern !== undefined) next.pattern = validatePattern(raw.pattern);
	if (raw.requests !== undefined)
		next.requests = validateList('requests', raw.requests, validateRequest);
	if (raw.loads !== undefined) next.loads = validateList('loads', raw.loads, validateLoad);
	if (raw.name !== undefined) next.name = validateString('name', raw.name);
	return Object.freeze(next) as AuthoredSkywaysOptions & { readonly name?: string };
}

/** Resolves effective metric and pattern inputs by inheriting unset defaults from the root. */
export function resolveSkywaysInputs(
	authored: AuthoredSkywaysOptions,
	root: SkywayMetrics = defaults
): SkywaysInputs {
	const resolved: SkywaysInputs = {
		...root,
		...Object.fromEntries(
			metricKeys.flatMap((k) => (authored[k] === undefined ? [] : [[k, authored[k]]]))
		),
		pattern: authored.pattern ?? defaultPattern,
		requests: authored.requests ?? emptyRequests,
		loads: authored.loads ?? emptyLoads
	};
	if (resolved.minSpan > resolved.maxSpan)
		throw new RangeError('minSpan must be less than or equal to maxSpan');
	return Object.freeze(resolved);
}

/** Serializes only non-default authored options, plus non-empty requests and loads (A3). */
export function serializeSkywaysInputs(
	authored: AuthoredSkywaysOptions,
	inherited: SkywayMetrics = defaults
): AuthoredSkywaysOptions {
	const out: Record<string, unknown> = {};
	for (const key of metricKeys) {
		if (authored[key] !== undefined && authored[key] !== inherited[key]) out[key] = authored[key];
	}
	if (authored.pattern && authored.pattern !== defaultPattern) out.pattern = authored.pattern;
	if (authored.requests?.length) out.requests = authored.requests;
	if (authored.loads?.length) out.loads = authored.loads;
	return out as AuthoredSkywaysOptions;
}

/** True when all geometric inputs (everything except loads) are equal. */
export function sameGeometryInputs(a: SkywaysInputs, b: SkywaysInputs): boolean {
	if (metricKeys.some((key) => a[key] !== b[key])) return false;
	if (a.pattern !== b.pattern || a.requests.length !== b.requests.length) return false;
	return a.requests.every((req, i) => sameRequest(req, b.requests[i]));
}

/** True when two load lists hold the exact same key, flow, capacity, and used values. */
export function sameLoads(a: readonly LinkLoad[], b: readonly LinkLoad[]): boolean {
	return (
		a.length === b.length &&
		a.every(
			(it, i) =>
				it.key === b[i].key &&
				it.flow === b[i].flow &&
				it.capacity === b[i].capacity &&
				it.used === b[i].used
		)
	);
}

function validatePattern(value: unknown): SkywayPattern {
	if (typeof value !== 'string' || !skywayPatterns.includes(value as SkywayPattern))
		throw new RangeError(`pattern must be one of ${skywayPatterns.join(', ')}`);
	return value as SkywayPattern;
}

function validateList<T>(
	label: string,
	value: unknown,
	read: (item: unknown, i: number, keys: Set<string>) => T
): readonly T[] {
	if (!Array.isArray(value)) throw new RangeError(`${label} must be an array`);
	const keys = new Set<string>();
	return Object.freeze(value.map((item, i) => read(item, i, keys)));
}

function validateRequest(item: unknown, i: number, keys: Set<string>): LinkRequest {
	const label = `requests[${i}]`;
	const raw = checkRecord(label, item, requestFields);
	const out: Record<string, unknown> = {
		key: uniqueKey(`${label}.key`, raw.key, keys),
		from: nonEmpty(`${label}.from`, raw.from),
		to: nonEmpty(`${label}.to`, raw.to)
	};
	if (raw.strategy !== undefined) out.strategy = validateString(`${label}.strategy`, raw.strategy);
	if (raw.width !== undefined)
		out.width = validateNumber(`${label}.width`, raw.width, metricRules.width);
	if (raw.tags !== undefined) out.tags = validateTags(`${label}.tags`, raw.tags);
	return Object.freeze(out) as unknown as LinkRequest;
}

function validateLoad(item: unknown, i: number, keys: Set<string>): LinkLoad {
	const label = `loads[${i}]`;
	const raw = checkRecord(label, item, loadFields);
	const nonNeg = { type: 'number', min: 0 } as const;
	return Object.freeze({
		key: uniqueKey(`${label}.key`, raw.key, keys),
		flow: validateNumber(`${label}.flow`, raw.flow, nonNeg),
		capacity: validateNumber(`${label}.capacity`, raw.capacity, nonNeg),
		used: validateNumber(`${label}.used`, raw.used, nonNeg)
	});
}

function checkRecord(
	label: string,
	item: unknown,
	fields: ReadonlySet<string>
): Record<string, unknown> {
	if (!item || typeof item !== 'object' || Array.isArray(item))
		throw new RangeError(`${label} must be an object`);
	const raw = item as Record<string, unknown>;
	for (const field of Object.keys(raw)) {
		if (!fields.has(field)) throw new RangeError(`Unknown property "${label}.${field}"`);
	}
	return raw;
}

function uniqueKey(label: string, value: unknown, keys: Set<string>): string {
	const key = nonEmpty(label, value);
	if (keys.has(key)) throw new RangeError(`Duplicate key "${key}"`);
	keys.add(key);
	return key;
}

function validateTags(key: string, value: unknown): readonly string[] {
	if (!Array.isArray(value)) throw new RangeError(`${key} must be a string array`);
	return Object.freeze(value.map((tag, i) => validateString(`${key}[${i}]`, tag)));
}

function nonEmpty(key: string, value: unknown): string {
	const text = validateString(key, value);
	if (!text.length) throw new RangeError(`${key} must be non-empty`);
	return text;
}

function sameRequest(a: LinkRequest, b: LinkRequest): boolean {
	if (
		a.key !== b.key ||
		a.from !== b.from ||
		a.to !== b.to ||
		a.strategy !== b.strategy ||
		a.width !== b.width
	)
		return false;
	const ta = a.tags ?? [];
	const tb = b.tags ?? [];
	return ta.length === tb.length && ta.every((tag, i) => tag === tb[i]);
}
