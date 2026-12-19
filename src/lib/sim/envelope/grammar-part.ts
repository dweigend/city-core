/**
 * Terminal and forwarding rule validation (`part`, `pick`, `use`) plus runtime `PartOutput`
 * resolution of `{ param }` / `{ attr }` references into a frozen leaf contract.
 */

import type { EnvelopeAttributes, Scope } from './envelope-scope.ts';
import { resolveValue } from './grammar-eval.ts';
import {
	isRef,
	type PartKind,
	type PartNumber,
	type PartOutput,
	type PartRule,
	type PartToken,
	type PickRule,
	type Rule,
	type RuleOptions
} from './grammar-rules.ts';
import { assertAllowedKeys, freezeRef } from './grammar-when-validate.ts';
import { validateSpectrumCoords } from './spectrum-ranges.ts';

/** Every supported terminal part kind. */
export const PART_KINDS: readonly PartKind[] = Object.freeze([
	'panel',
	'box',
	'opening',
	'band',
	'void',
	'spectrum'
]);

const KINDS = new Set<string>(PART_KINDS);
const SIGNED_FIELDS = new Set<PartNumber>(['offset', 'topOffset', 'endOffset']);
const NUMBER_FIELDS: readonly PartNumber[] = [
	'depth',
	'offset',
	'topOffset',
	'endOffset',
	'frame',
	'sill',
	'reveal'
];
const TOKEN_FIELDS: readonly PartToken[] = ['material', 'frameMaterial', 'revealMaterial'];
const ALLOWED_PART_KEYS = new Set<string>([
	'when',
	'role',
	'attrs',
	'part',
	'asset',
	...NUMBER_FIELDS,
	...TOKEN_FIELDS
]);
const PICK_KEYS = new Set<string>(['when', 'role', 'attrs', 'pick', 'vary']);
const USE_KEYS = new Set<string>(['when', 'role', 'attrs', 'use']);
const VALID_VARY = new Set<string>(['unit', 'wall', 'floor', 'bay', 'each']);

/** Validates one authored `PartRule` and returns a deep-frozen copy. */
export function validatePart(rule: PartRule & Rule, path: string, base: RuleOptions = {}): Rule {
	assertAllowedKeys(rule, ALLOWED_PART_KEYS, `Rule '${path}'`);
	if (!KINDS.has(rule.part)) {
		throw new RangeError(`Rule '${path}.part' must be one of ${PART_KINDS.join(', ')}`);
	}
	const out: Record<string, unknown> = { ...base, part: rule.part };
	if (rule.asset !== undefined) {
		if (typeof rule.asset !== 'string') {
			throw new RangeError(`Rule '${path}.asset' must be a string`);
		}
		out.asset = rule.asset;
	}
	copyTokenFields(rule, out, path);
	copyNumberFields(rule, out, path);
	return Object.freeze(out) as unknown as Rule;
}

/** Validates one authored `PickRule` and returns a deep-frozen copy. */
export function validatePick(rule: PickRule & Rule, path: string, base: RuleOptions): Rule {
	assertAllowedKeys(rule, PICK_KEYS, `Rule '${path}'`);
	if (!Array.isArray(rule.pick) || rule.pick.length === 0) {
		throw new RangeError(`Rule '${path}' pick requires a non-empty [label, weight][] array`);
	}
	if (rule.vary !== undefined && !VALID_VARY.has(rule.vary)) {
		throw new RangeError(`Rule '${path}' has invalid vary '${String(rule.vary)}'`);
	}
	const choices = Object.freeze(rule.pick.map((item, i) => validatePickChoice(item, path, i)));
	return Object.freeze({
		...base,
		pick: choices,
		...(rule.vary !== undefined ? { vary: rule.vary } : {})
	});
}

/** Validates one authored `UseRule` and returns a deep-frozen copy. */
export function validateUse(
	rule: { readonly use: unknown } & Rule,
	path: string,
	base: RuleOptions
): Rule {
	assertAllowedKeys(rule, USE_KEYS, `Rule '${path}'`);
	if (typeof rule.use !== 'string' || rule.use.length === 0) {
		throw new RangeError(`Rule '${path}.use' must be a non-empty label`);
	}
	return Object.freeze({ ...base, use: rule.use });
}

/** Resolves a validated `PartRule` on `scope` into a frozen `PartOutput`. */
export function resolvePart(
	scope: Scope,
	rule: PartRule & Rule,
	params: EnvelopeAttributes
): PartOutput {
	if (rule.part === 'spectrum') validateSpectrumCoords(params);
	const out: Record<string, string | number> = { part: rule.part };
	if (rule.role !== undefined) out.role = rule.role;
	if (rule.asset !== undefined) out.asset = rule.asset;
	for (const field of TOKEN_FIELDS) {
		const raw = rule[field];
		if (raw !== undefined) {
			out[field] = String(resolveValue(raw, scope, params, `${scope.label}.${field}`));
		}
	}
	for (const field of NUMBER_FIELDS) {
		const raw = rule[field];
		if (raw === undefined) continue;
		const path = `${scope.label}.${field}`;
		out[field] = checkMeters(resolveValue(raw, scope, params, path), field, path);
	}
	return Object.freeze(out as PartOutput);
}

function validatePickChoice(item: unknown, path: string, i: number): readonly [string, number] {
	if (!Array.isArray(item) || item.length !== 2) {
		throw new RangeError(`Rule '${path}.pick[${i}]' must be a [label, weight] tuple`);
	}
	const [target, weight] = item;
	if (typeof target !== 'string' || target.length === 0) {
		throw new RangeError(`Rule '${path}.pick[${i}]' target must be a non-empty string`);
	}
	if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0) {
		throw new RangeError(`Rule '${path}.pick[${i}]' weight must be finite and positive`);
	}
	return Object.freeze([target, weight] as const);
}

function copyTokenFields(rule: PartRule & Rule, out: Record<string, unknown>, path: string): void {
	for (const field of TOKEN_FIELDS) {
		const token = rule[field];
		if (token === undefined) continue;
		if (isRef(token)) {
			out[field] = freezeRef(token, `Rule '${path}.${field}'`);
			continue;
		}
		if (typeof token !== 'string' || token.length === 0) {
			throw new RangeError(`Rule '${path}.${field}' must be a non-empty string or Ref`);
		}
		out[field] = token;
	}
}

function copyNumberFields(rule: PartRule & Rule, out: Record<string, unknown>, path: string): void {
	for (const field of NUMBER_FIELDS) {
		const value = rule[field];
		if (value === undefined) continue;
		out[field] = isRef(value)
			? freezeRef(value, `Rule '${path}.${field}'`)
			: checkMeters(value, field, `${path}.${field}`);
	}
}

function checkMeters(value: unknown, field: PartNumber, path: string): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		throw new RangeError(`${path} must be a finite number in meters`);
	}
	if (!SIGNED_FIELDS.has(field) && value < 0) {
		throw new RangeError(`${path} must be non-negative`);
	}
	return value;
}
