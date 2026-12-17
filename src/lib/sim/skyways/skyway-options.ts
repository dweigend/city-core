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
export const skywayPatterns = ['requests', 'tags'] as const;
export type SkywayPattern = (typeof skywayPatterns)[number];

/** Domain-agnostic tag-pair rule for the 'tags' pattern ('*' or 'any' matches any tag). */
export interface SkywayTagRule {
	readonly from: string;
	readonly to: string;
	/** Allow rounded facade-hugging sky-deck Pads between tall towers; defaults to true. */
	readonly skyDeck?: boolean;
}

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
	/** Tag-pair rule for pattern: 'tags'; defaults to { from: '*', to: '*', skyDeck: true }. */
	readonly tagRule?: SkywayTagRule;
	/** Minimum vertical separation in whole floors for stacked 'tags' bridges, in [1, 10]. */
	readonly minVerticalGap?: number;
	/** Maximum bridges emitted by an automatic pattern layer, in [1, 120]. */
	readonly maxLinks?: number;
}

/** Fully resolved inputs for one Skyways node. */
export interface SkywaysInputs extends SkywayMetrics {
	readonly pattern: SkywayPattern;
	readonly requests: readonly LinkRequest[];
	readonly loads: readonly LinkLoad[];
	readonly tagRule: Required<SkywayTagRule>;
	readonly minVerticalGap: number;
	readonly maxLinks: number;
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

const extraDefaults = {
	pattern: 'requests' as SkywayPattern,
	tagRule: Object.freeze({ from: '*', to: '*', skyDeck: true }),
	minVerticalGap: 3,
	maxLinks: 24
} as const;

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
const allowedKeys = new Set([
	'name',
	'pattern',
	'requests',
	'loads',
	'tagRule',
	'minVerticalGap',
	'maxLinks',
	...metricKeys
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
	if (raw.pattern !== undefined) next.pattern = validatePattern(raw.pattern);
	if (raw.requests !== undefined) next.requests = validateRequests(raw.requests);
	if (raw.loads !== undefined) next.loads = validateLoads(raw.loads);
	if (raw.tagRule !== undefined) next.tagRule = validateTagRule(raw.tagRule);
	if (raw.minVerticalGap !== undefined)
		next.minVerticalGap = validateNumber('minVerticalGap', raw.minVerticalGap, {
			type: 'number',
			min: 1,
			max: 10,
			integer: true
		});
	if (raw.maxLinks !== undefined)
		next.maxLinks = validateNumber('maxLinks', raw.maxLinks, {
			type: 'number',
			min: 1,
			max: 120,
			integer: true
		});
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
		pattern: authored.pattern ?? extraDefaults.pattern,
		requests: authored.requests ?? emptyRequests,
		loads: authored.loads ?? emptyLoads,
		tagRule: authored.tagRule
			? Object.freeze({
					from: authored.tagRule.from,
					to: authored.tagRule.to,
					skyDeck: authored.tagRule.skyDeck ?? true
				})
			: extraDefaults.tagRule,
		minVerticalGap: authored.minVerticalGap ?? extraDefaults.minVerticalGap,
		maxLinks: authored.maxLinks ?? extraDefaults.maxLinks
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
	if (authored.pattern && authored.pattern !== extraDefaults.pattern)
		out.pattern = authored.pattern;
	if (authored.tagRule && !sameTagRule(authored.tagRule, extraDefaults.tagRule))
		out.tagRule = authored.tagRule;
	if (
		authored.minVerticalGap !== undefined &&
		authored.minVerticalGap !== extraDefaults.minVerticalGap
	)
		out.minVerticalGap = authored.minVerticalGap;
	if (authored.maxLinks !== undefined && authored.maxLinks !== extraDefaults.maxLinks)
		out.maxLinks = authored.maxLinks;
	if (authored.requests?.length) out.requests = authored.requests;
	if (authored.loads?.length) out.loads = authored.loads;
	return out as AuthoredSkywaysOptions;
}

/** True when all geometric inputs (everything except loads) are equal. */
export function sameGeometryInputs(a: SkywaysInputs, b: SkywaysInputs): boolean {
	if (metricKeys.some((key) => a[key] !== b[key])) return false;
	if (a.pattern !== b.pattern || a.minVerticalGap !== b.minVerticalGap || a.maxLinks !== b.maxLinks)
		return false;
	if (!sameTagRule(a.tagRule, b.tagRule) || a.requests.length !== b.requests.length) return false;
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
