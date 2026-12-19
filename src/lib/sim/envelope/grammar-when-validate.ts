/**
 * Boundary validation and deep-freezing for `when` guards, primitive attribute values,
 * rule `attrs` blocks, `Ref` objects, `StackRule` layers, and closed key vocabularies.
 */

import type { EnvelopeValue } from './envelope-scope.ts';
import {
	isRef,
	type ModuloTest,
	type RangeTest,
	type Ref,
	type Rule,
	type RuleOptions,
	type StackLayer,
	type StackRule,
	type When
} from './grammar-rules.ts';

const FORBIDDEN_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);
const MODULO_KEYS = new Set<string>(['mod', 'eq']);
const RANGE_KEYS = new Set<string>(['min', 'max']);
const STACK_KEYS = new Set<string>(['when', 'role', 'attrs', 'stack']);
const STACK_LAYER_KEYS = new Set<string>(['key', 'use', 'offset', 'when', 'attrs']);
const VALID_WHEN_KEYS = new Set<string>([
	'unitKey',
	'wallKey',
	'tier',
	'edgeIndex',
	'edgeRole',
	'orientation',
	'azimuth',
	'tilt',
	'smoothEdge',
	'span',
	'height',
	'floorHeight',
	'plinth',
	'floor',
	'level',
	'floorFromTop',
	'bay',
	'bayFromEnd',
	'layer',
	'layerOffset',
	'isTerrace',
	'isTierTop',
	'attrs'
]);

/** Rejects prototype-shadowing property keys (`__proto__`, `constructor`, `prototype`). */
export function assertSafeKey(key: string, path: string): void {
	if (FORBIDDEN_KEYS.has(key)) throw new RangeError(`${path} cannot use reserved key '${key}'`);
}

/** Rejects any own property on `record` that is not in the closed `allowed` key set. */
export function assertAllowedKeys(
	record: object,
	allowed: ReadonlySet<string>,
	path: string
): void {
	for (const key of Object.keys(record)) {
		if (!allowed.has(key)) throw new RangeError(`${path} has unknown property '${key}'`);
	}
}

/** Clones and freezes a `{ param }` or `{ attr }` reference, rejecting forbidden target keys. */
export function freezeRef(ref: Ref, path: string): Ref {
	if (Object.hasOwn(ref, 'param')) {
		const target = (ref as { readonly param: string }).param;
		assertSafeKey(target, path);
		return Object.freeze({ param: target });
	}
	const target = (ref as { readonly attr: string }).attr;
	assertSafeKey(target, path);
	return Object.freeze({ attr: target });
}

/** Validates a closed-vocabulary `when` guard and returns a deep-frozen copy. */
export function validateWhen(when: When, path: string): When {
	if (!when || typeof when !== 'object' || Array.isArray(when)) {
		throw new RangeError(`${path} must be an object`);
	}
	const out: Record<string, unknown> = {};
	for (const [key, test] of Object.entries(when)) {
		if (!VALID_WHEN_KEYS.has(key)) throw new RangeError(`${path} has unknown context key '${key}'`);
		out[key] =
			key === 'attrs'
				? validateAttrPredicates(test, `${path}.attrs`)
				: validatePredicate(test, `${path}.${key}`);
	}
	return Object.freeze(out) as When;
}

/** Validates an authored rule `attrs` record and returns a deep-frozen copy. */
export function validateRuleAttrs(
	attrs: Readonly<Record<string, EnvelopeValue | Ref>>,
	path: string
): Readonly<Record<string, EnvelopeValue | Ref>> {
	if (!attrs || typeof attrs !== 'object' || Array.isArray(attrs)) {
		throw new RangeError(`${path} must be an object`);
	}
	const out: Record<string, EnvelopeValue | Ref> = {};
	for (const [key, val] of Object.entries(attrs)) {
		assertSafeKey(key, `${path}.${key}`);
		out[key] = isRef(val)
			? freezeRef(val, `${path}.${key}`)
			: validatePrimitiveValue(val, `${path}.${key}`);
	}
	return Object.freeze(out);
}

/** Validates a `StackRule` and returns a deep-frozen copy of all layers. */
export function validateStack(rule: StackRule & Rule, path: string, base: RuleOptions): Rule {
	assertAllowedKeys(rule, STACK_KEYS, `Rule '${path}'`);
	if (!Array.isArray(rule.stack) || rule.stack.length === 0) {
		throw new RangeError(`Rule '${path}' stack requires a non-empty layer array`);
	}
	const seen = new Set<string>();
	const layers = Object.freeze(
		rule.stack.map((layer, i) => validateStackLayer(layer, `${path}.stack[${i}]`, seen))
	);
	return Object.freeze({ ...base, stack: layers });
}

/** Throws unless `value` is a finite number, string, or boolean, and returns it. */
export function validatePrimitiveValue(value: unknown, path: string): EnvelopeValue {
	const kind = typeof value;
	if (kind !== 'string' && kind !== 'boolean' && (kind !== 'number' || !Number.isFinite(value))) {
		throw new RangeError(`${path} must be a finite number, string, or boolean`);
	}
	return value as EnvelopeValue;
}

function validateStackLayer(layer: StackLayer, path: string, seen: Set<string>): StackLayer {
	if (!layer || typeof layer !== 'object' || Array.isArray(layer)) {
		throw new RangeError(`Layer '${path}' must be an object`);
	}
	assertAllowedKeys(layer, STACK_LAYER_KEYS, `Layer '${path}'`);
	if (typeof layer.key !== 'string' || layer.key.length === 0) {
		throw new RangeError(`Layer '${path}.key' must be a non-empty string`);
	}
	if (seen.has(layer.key)) {
		throw new RangeError(`Duplicate stack layer key '${layer.key}' at '${path}'`);
	}
	seen.add(layer.key);
	if (typeof layer.use !== 'string' || layer.use.length === 0) {
		throw new RangeError(`Layer '${path}.use' must be a non-empty label`);
	}
	const offset = validateLayerOffset(layer.offset, path);
	const when = layer.when !== undefined ? validateWhen(layer.when, `${path}.when`) : undefined;
	const attrs =
		layer.attrs !== undefined ? validateRuleAttrs(layer.attrs, `${path}.attrs`) : undefined;
	return Object.freeze({
		key: layer.key,
		use: layer.use,
		...(offset !== undefined ? { offset } : {}),
		...(when !== undefined ? { when } : {}),
		...(attrs !== undefined ? { attrs } : {})
	});
}

function validateLayerOffset(
	offset: number | Ref | undefined,
	path: string
): number | Ref | undefined {
	if (offset === undefined) return undefined;
	if (isRef(offset)) return freezeRef(offset, `Layer '${path}.offset'`);
	if (typeof offset !== 'number' || !Number.isFinite(offset)) {
		throw new RangeError(`Layer '${path}.offset' must be a finite number or Ref`);
	}
	return offset;
}

function validateAttrPredicates(block: unknown, path: string): Readonly<Record<string, unknown>> {
	if (!block || typeof block !== 'object' || Array.isArray(block)) {
		throw new RangeError(`${path} must be an object`);
	}
	const out: Record<string, unknown> = {};
	for (const [attrKey, attrTest] of Object.entries(block)) {
		assertSafeKey(attrKey, `${path}.${attrKey}`);
		out[attrKey] = validatePredicate(attrTest, `${path}.${attrKey}`);
	}
	return Object.freeze(out);
}

function validatePredicate(test: unknown, path: string): unknown {
	if (Array.isArray(test)) {
		return Object.freeze(test.map((item) => validatePrimitiveValue(item, path)));
	}
	if (!test || typeof test !== 'object') return validatePrimitiveValue(test, path);
	const record = test as Record<string, unknown>;
	return Object.hasOwn(record, 'mod') ? validateModulo(record, path) : validateRange(record, path);
}

function validateModulo(record: Record<string, unknown>, path: string): ModuloTest {
	assertAllowedKeys(record, MODULO_KEYS, path);
	const mod = record.mod;
	const eq = record.eq;
	if (typeof mod !== 'number' || !Number.isInteger(mod) || mod <= 0) {
		throw new RangeError(`${path}.mod must be a positive integer`);
	}
	if (typeof eq !== 'number' || !Number.isInteger(eq) || eq < 0 || eq >= mod) {
		throw new RangeError(`${path}.eq must be in [0, mod - 1]`);
	}
	return Object.freeze({ mod, eq });
}

function validateRange(record: Record<string, unknown>, path: string): RangeTest {
	assertAllowedKeys(record, RANGE_KEYS, path);
	const out: { min?: number; max?: number } = {};
	for (const bound of ['min', 'max'] as const) {
		const value = Object.hasOwn(record, bound) ? record[bound] : undefined;
		if (value === undefined) continue;
		if (typeof value !== 'number' || !Number.isFinite(value)) {
			throw new RangeError(`${path}.${bound} must be finite`);
		}
		out[bound] = value;
	}
	if (out.min === undefined && out.max === undefined) {
		throw new RangeError(`${path} has invalid predicate object`);
	}
	return Object.freeze(out);
}
