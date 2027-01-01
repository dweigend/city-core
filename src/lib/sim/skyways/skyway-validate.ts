/**
 * Boundary validation helpers for Skyways span bounds, LinkRequest[], LinkLoad[], and SkywayTagRule.
 */

import type { LinkLoad, LinkRequest, LinkStrategy } from '../ports.ts';
import { isPlainRecord, validateNumber, validateString } from '../value-validation.ts';
import type { SkywayMetrics, SkywayTagRule } from './skyway-options.ts';

const widthRule = { type: 'number', min: 1.5, max: 8 } as const;
const nonNeg = { type: 'number', min: 0 } as const;
const linkStrategies: readonly LinkStrategy[] = ['chord', 'adapter', 'probe'];
const requestFields = new Set(['key', 'from', 'to', 'strategy', 'width', 'tags']);
const loadFields = new Set(['key', 'flow', 'capacity', 'used']);
const tagRuleFields = new Set(['from', 'to', 'skyDeck']);

/** Validates that value is a plain object whose keys all belong to fields. */
export function checkRecord(
	label: string,
	item: unknown,
	fields: ReadonlySet<string>
): Record<string, unknown> {
	if (!isPlainRecord(item)) throw new RangeError(`${label} must be an object`);
	const raw = item as Record<string, unknown>;
	for (const field of Object.keys(raw)) {
		if (!fields.has(field)) throw new RangeError(`Unknown property "${label}.${field}"`);
	}
	return raw;
}

/** Rejects crossed span bounds. An omitted bound is still unknown and passes. */
export function checkSpanBounds({
	minSpan = 0,
	maxSpan = Number.POSITIVE_INFINITY
}: Partial<SkywayMetrics>): void {
	if (minSpan > maxSpan) throw new RangeError('minSpan must be less than or equal to maxSpan');
}

/** Validates a SkywayTagRule object and fills its default skyDeck flag. */
export function validateTagRule(value: unknown): Required<SkywayTagRule> {
	const raw = checkRecord('tagRule', value, tagRuleFields);
	const from = nonEmpty('tagRule.from', raw.from);
	const to = nonEmpty('tagRule.to', raw.to);
	const skyDeck = raw.skyDeck === undefined ? true : checkedBool('tagRule.skyDeck', raw.skyDeck);
	return Object.freeze({ from, to, skyDeck });
}

/** Validates a LinkRequest[] array, rejecting duplicate keys or out-of-range widths. */
export function validateRequests(value: unknown): readonly LinkRequest[] {
	return validateList('requests', value, validateRequest);
}

/** Validates a LinkLoad[] array, rejecting duplicate keys or negative scalars. */
export function validateLoads(value: unknown): readonly LinkLoad[] {
	return validateList('loads', value, validateLoad);
}

/** True when two LinkRequest records match in all fields. */
export function sameRequest(a: LinkRequest, b: LinkRequest): boolean {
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

/** True when two load maps hold equal values under the same keys. */
export function sameLoadMap(
	first: ReadonlyMap<string, LinkLoad>,
	second: ReadonlyMap<string, LinkLoad>
): boolean {
	if (first.size !== second.size) return false;
	return [...first].every(([key, { flow, capacity, used }]) => {
		const other = second.get(key);
		return other?.flow === flow && other.capacity === capacity && other.used === used;
	});
}

/** True when two SkywayTagRule records match. */
export function sameTagRule(a: SkywayTagRule, b: SkywayTagRule): boolean {
	return a.from === b.from && a.to === b.to && (a.skyDeck ?? true) === (b.skyDeck ?? true);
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
	if (raw.strategy !== undefined) out.strategy = checkedStrategy(label, raw.strategy);
	if (raw.width !== undefined) out.width = validateNumber(`${label}.width`, raw.width, widthRule);
	if (raw.tags !== undefined) out.tags = validateTags(`${label}.tags`, raw.tags);
	return Object.freeze(out) as unknown as LinkRequest;
}

function validateLoad(item: unknown, i: number, keys: Set<string>): LinkLoad {
	const label = `loads[${i}]`;
	const raw = checkRecord(label, item, loadFields);
	return Object.freeze({
		key: uniqueKey(`${label}.key`, raw.key, keys),
		flow: validateNumber(`${label}.flow`, raw.flow, nonNeg),
		capacity: validateNumber(`${label}.capacity`, raw.capacity, nonNeg),
		used: validateNumber(`${label}.used`, raw.used, nonNeg)
	});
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

function checkedStrategy(label: string, value: unknown): LinkStrategy {
	const strategy = linkStrategies.find((known) => known === value);
	if (!strategy)
		throw new RangeError(`${label}.strategy must be one of ${linkStrategies.join(', ')}`);
	return strategy;
}

function checkedBool(key: string, value: unknown): boolean {
	if (typeof value !== 'boolean') throw new RangeError(`${key} must be a boolean`);
	return value;
}
