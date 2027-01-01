/**
 * Validates, resolves, and serializes root and child Skyways options, pattern rules, and loads.
 * Metric defaults live on the root Skyways node and are inherited by child layers unless overridden.
 */

import type { CityNodeJSON, CityNodeOptions } from '../city-node.ts';
import type { LinkLoad, LinkRequest } from '../ports.ts';
import { validateNumber, validateString } from '../value-validation.ts';
import {
	checkRecord,
	sameRequest,
	sameTagRule,
	validateLoads,
	validateRequests,
	validateTagRule
} from './skyway-validate.ts';

/** Supported elevated routing patterns implemented in city-core. */
export const skywayPatterns = ['requests', 'tags', 'gallery', 'spine', 'spiral'] as const;
export type SkywayPattern = (typeof skywayPatterns)[number];

/** Domain-agnostic tag-pair rule for the 'tags' pattern ('*' or 'any' matches any tag). */
export interface SkywayTagRule {
	readonly from: string;
	readonly to: string;
	readonly skyDeck?: boolean;
}

/** Shared physical defaults for elevated skyway decks and transitions. */
export interface SkywayMetrics {
	readonly maxGrade: number;
	readonly headroom: number;
	readonly maxOutdoorRise: number;
	readonly width: number;
	readonly thickness: number;
	readonly minSpan: number;
	readonly maxSpan: number;
	readonly clashGap: number;
}

interface ExtraInts {
	readonly minVerticalGap: number;
	readonly maxLinks: number;
	readonly galleryLevel: number;
	readonly spineLevel: number;
}

/** Authored options accepted by new Skyways() and skyways.setValues(). */
export interface SkywaysOptions
	extends CityNodeOptions,
		Partial<SkywayMetrics>,
		Partial<ExtraInts> {
	readonly pattern?: SkywayPattern;
	readonly requests?: readonly LinkRequest[];
	readonly loads?: readonly LinkLoad[];
	readonly tagRule?: SkywayTagRule;
}

/** Fully resolved inputs for one Skyways node. */
export interface SkywaysInputs extends SkywayMetrics, ExtraInts {
	readonly pattern: SkywayPattern;
	readonly requests: readonly LinkRequest[];
	readonly loads: readonly LinkLoad[];
	readonly tagRule: Required<SkywayTagRule>;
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
const defaultTagRule = Object.freeze({ from: '*', to: '*', skyDeck: true });
const defaultInts: ExtraInts = Object.freeze({
	minVerticalGap: 3,
	maxLinks: 24,
	galleryLevel: 1,
	spineLevel: 2
});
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

const intRules = {
	minVerticalGap: { type: 'number', min: 1, max: 10, integer: true },
	maxLinks: { type: 'number', min: 1, max: 120, integer: true },
	galleryLevel: { type: 'number', min: 1, max: 6, integer: true },
	spineLevel: { type: 'number', min: 1, max: 5, integer: true }
} as const;

const metricKeys = Object.keys(metricRules) as (keyof SkywayMetrics)[];
const intKeys = Object.keys(intRules) as (keyof ExtraInts)[];
const allowedKeys = new Set([
	'name',
	'pattern',
	'requests',
	'loads',
	'tagRule',
	...metricKeys,
	...intKeys
]);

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
	for (const key of intKeys) {
		if (raw[key] !== undefined) next[key] = validateNumber(key, raw[key], intRules[key]);
	}
	if (raw.pattern !== undefined) next.pattern = validatePattern(raw.pattern);
	if (raw.requests !== undefined) next.requests = validateRequests(raw.requests);
	if (raw.loads !== undefined) next.loads = validateLoads(raw.loads);
	if (raw.tagRule !== undefined) next.tagRule = validateTagRule(raw.tagRule);
	if (raw.name !== undefined) next.name = validateString('name', raw.name);
	return Object.freeze(next) as AuthoredSkywaysOptions & { readonly name?: string };
}

/** Resolves effective inputs by inheriting unset metrics from the root. Span bounds stay unchecked. */
export function resolveSkywaysInputs(
	authored: AuthoredSkywaysOptions,
	root: SkywayMetrics = defaults
): SkywaysInputs {
	return Object.freeze({
		...root,
		...defaultInts,
		...definedEntries(authored, metricKeys),
		...definedEntries(authored, intKeys),
		pattern: authored.pattern ?? defaultPattern,
		requests: authored.requests ?? emptyRequests,
		loads: authored.loads ?? emptyLoads,
		tagRule: authored.tagRule
			? Object.freeze({
					from: authored.tagRule.from,
					to: authored.tagRule.to,
					skyDeck: authored.tagRule.skyDeck ?? true
				})
			: defaultTagRule
	});
}

/**
 * Serializes non-default authored options, plus non-empty requests and loads (A3). A child layer
 * keeps every metric it overrides, so it still overrides the root after the root changes.
 */
export function serializeSkywaysInputs(
	authored: AuthoredSkywaysOptions,
	isChild: boolean
): AuthoredSkywaysOptions {
	const out: Record<string, unknown> = {};
	for (const key of metricKeys) {
		if (authored[key] !== undefined && (isChild || authored[key] !== defaults[key]))
			out[key] = authored[key];
	}
	for (const key of intKeys) {
		if (authored[key] !== undefined && authored[key] !== defaultInts[key]) out[key] = authored[key];
	}
	if (authored.pattern && authored.pattern !== defaultPattern) out.pattern = authored.pattern;
	if (authored.tagRule && !sameTagRule(authored.tagRule, defaultTagRule))
		out.tagRule = authored.tagRule;
	if (authored.requests?.length) out.requests = authored.requests;
	if (authored.loads?.length) out.loads = authored.loads;
	return out as AuthoredSkywaysOptions;
}

/** True when a merged patch changes nothing. A new key is an override, even at the inherited value. */
export function sameAuthoredInputs(a: AuthoredSkywaysOptions, b: AuthoredSkywaysOptions): boolean {
	if (Object.keys(a).length !== Object.keys(b).length) return false;
	if (!sameLoads(a.loads ?? emptyLoads, b.loads ?? emptyLoads)) return false;
	return sameGeometryInputs(resolveSkywaysInputs(a), resolveSkywaysInputs(b));
}

/** True when all geometric inputs (everything except loads) are equal. */
export function sameGeometryInputs(a: SkywaysInputs, b: SkywaysInputs): boolean {
	if (metricKeys.some((k) => a[k] !== b[k]) || intKeys.some((k) => a[k] !== b[k])) return false;
	if (a.pattern !== b.pattern || !sameTagRule(a.tagRule, b.tagRule)) return false;
	return (
		a.requests.length === b.requests.length &&
		a.requests.every((r, i) => sameRequest(r, b.requests[i]))
	);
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

function definedEntries<K extends keyof AuthoredSkywaysOptions>(
	authored: AuthoredSkywaysOptions,
	keys: readonly K[]
): Partial<AuthoredSkywaysOptions> {
	return Object.fromEntries(
		keys.flatMap((k) => (authored[k] === undefined ? [] : [[k, authored[k]]]))
	);
}

function validatePattern(value: unknown): SkywayPattern {
	if (typeof value !== 'string' || !skywayPatterns.includes(value as SkywayPattern))
		throw new RangeError(`pattern must be one of ${skywayPatterns.join(', ')}`);
	return value as SkywayPattern;
}
