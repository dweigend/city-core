/**
 * Rule matching (`when`), attribute inheritance, `{ param }`/`{ attr }` reference resolution,
 * and deterministic seeded `pick` / variation-key evaluation (A6).
 */

import { hashSeed, rng } from '../seeded-random.ts';
import type { EnvelopeAttributes, EnvelopeValue, Scope } from './envelope-scope.ts';
import {
	isRef,
	type ModuloTest,
	type PickRule,
	type RangeTest,
	type Ref,
	type Rule,
	type RuleOptions,
	type Size,
	type Vary,
	type When
} from './grammar-rules.ts';
import { type ParsedSize, parseSizeToken, type SizeToken } from './split-axis.ts';

/** Picks the first matching rule for `scope`, or returns `null` if no guard matches. */
export function matchRule(scope: Scope, entry: Rule | readonly Rule[] | undefined): Rule | null {
	if (!entry) return null;
	if (!Array.isArray(entry)) {
		const single = entry as Rule;
		return !single.when || matchesWhen(scope, single.when) ? single : null;
	}
	for (const candidate of entry) {
		if (!candidate.when || matchesWhen(scope, candidate.when)) return candidate;
	}
	return null;
}

/** Merges rule-authored `attrs` onto `scope.attrs` (context stays read-only). */
export function inheritAttrs(
	scope: Scope,
	source: Pick<RuleOptions, 'attrs'>,
	params: EnvelopeAttributes
): EnvelopeAttributes {
	if (!source.attrs) return scope.attrs;
	const merged: Record<string, EnvelopeValue> = { ...scope.attrs };
	for (const [key, raw] of Object.entries(source.attrs)) {
		merged[key] = resolveValue(raw, scope, params, `${scope.label}.attrs.${key}`);
	}
	return Object.freeze(merged);
}

/** Resolves a literal primitive or `{ param }` / `{ attr }` reference against scope and params. */
export function resolveValue(
	input: EnvelopeValue | Ref,
	scope: Scope,
	params: EnvelopeAttributes,
	path: string
): EnvelopeValue {
	if (!isRef(input)) return input;
	if (Object.hasOwn(input, 'param')) {
		const paramKey = (input as { readonly param: string }).param;
		if (!Object.hasOwn(params, paramKey) || params[paramKey] === undefined) {
			throw new RangeError(`Missing param '${paramKey}' referenced at '${path}'`);
		}
		return params[paramKey];
	}
	const attrKey = (input as { readonly attr: string }).attr;
	if (Object.hasOwn(scope.attrs, attrKey) && scope.attrs[attrKey] !== undefined) {
		return scope.attrs[attrKey];
	}
	const ctx = scope.context as unknown as Record<string, EnvelopeValue | undefined>;
	if (Object.hasOwn(ctx, attrKey) && ctx[attrKey] !== undefined) return ctx[attrKey];
	throw new RangeError(`Missing attr '${attrKey}' referenced at '${path}'`);
}

/** Resolves a declarative `Size` (`SizeToken | Ref`) into a parsed 1D size mode and value. */
export function resolveSize(
	size: Size,
	scope: Scope,
	params: EnvelopeAttributes,
	path: string
): ParsedSize {
	if (!isRef(size)) return parseSizeToken(size, path);
	const resolved = resolveValue(size, scope, params, path);
	if (typeof resolved === 'boolean') {
		throw new RangeError(`Size reference at '${path}' resolved to boolean`);
	}
	return parseSizeToken(resolved as SizeToken, path);
}

/** Resolves a positive meter number from a `Size` (used by `datum`, `pack`, and `minSize`). */
export function resolveMeters(
	size: Size,
	scope: Scope,
	params: EnvelopeAttributes,
	path: string
): number {
	const resolved = isRef(size) ? resolveValue(size, scope, params, path) : size;
	if (typeof resolved !== 'number' || !Number.isFinite(resolved) || resolved < 0) {
		throw new RangeError(
			`Metric size at '${path}' must be a finite non-negative number, got '${String(resolved)}'`
		);
	}
	return resolved;
}

/** Deterministically picks one weighted target label using `hashSeed` and `vary` scope (A6). */
export function pickWeighted(rule: PickRule, scope: Scope, seed: number): string {
	const key = variationKey(scope, rule.vary ?? 'each');
	const draw = rng(hashSeed(seed, scope.label, key))();
	let total = 0;
	for (const [, weight] of rule.pick) total += weight;
	let cursor = draw * total;
	for (const [label, weight] of rule.pick) {
		cursor -= weight;
		if (cursor <= 0) return label;
	}
	return rule.pick[rule.pick.length - 1][0];
}

/** Derives a stable seed key for `vary: 'unit' | 'wall' | 'floor' | 'bay' | 'each'` (A6). */
export function variationKey(scope: Scope, vary: Vary): string {
	const ctx = scope.context;
	if (vary === 'unit') return ctx.unitKey;
	if (vary === 'wall') return ctx.wallKey;
	if (vary === 'floor') return `${ctx.unitKey}/f${ctx.floor ?? 0}`;
	if (vary === 'bay') return `${ctx.wallKey}/b${ctx.bay ?? 0}`;
	return scope.key;
}

/** Tests whether `scope` satisfies a closed-vocabulary `when` guard. */
export function matchesWhen(scope: Scope, when: When): boolean {
	const ctx = scope.context as unknown as Record<string, EnvelopeValue | undefined>;
	for (const [key, test] of Object.entries(when)) {
		const matched =
			key === 'attrs'
				? matchesAttrBlock(scope.attrs, test as Readonly<Record<string, unknown>>)
				: matchesPredicate(Object.hasOwn(ctx, key) ? ctx[key] : undefined, test);
		if (!matched) return false;
	}
	return true;
}

function matchesAttrBlock(
	attrs: EnvelopeAttributes,
	tests: Readonly<Record<string, unknown>>
): boolean {
	for (const [key, test] of Object.entries(tests)) {
		const actual = Object.hasOwn(attrs, key) ? attrs[key] : undefined;
		if (!matchesPredicate(actual, test)) return false;
	}
	return true;
}

function matchesPredicate(actual: EnvelopeValue | undefined, test: unknown): boolean {
	if (actual === undefined) return false;
	if (Array.isArray(test)) return test.includes(actual);
	if (test && typeof test === 'object') return matchesNumericObject(actual, test);
	return actual === test;
}

function matchesNumericObject(actual: EnvelopeValue, test: object): boolean {
	if (typeof actual !== 'number') return false;
	if (Object.hasOwn(test, 'mod')) {
		const { mod, eq } = test as ModuloTest;
		return ((actual % mod) + mod) % mod === eq;
	}
	const { min, max } = test as RangeTest;
	if (min !== undefined && actual < min) return false;
	if (max !== undefined && actual > max) return false;
	return true;
}
