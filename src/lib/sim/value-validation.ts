/** Defines the value schema and validates node inputs before they reach simulation state. */

import { resolveSeed } from './seeded-random.ts';

interface NumberRule {
	readonly type: 'number';
	/** Inclusive lower bound in the input unit. */
	readonly min?: number;
	/** Inclusive upper bound in the input unit. */
	readonly max?: number;
	/** Restrict finite values to whole numbers. */
	readonly integer?: boolean;
}

/** Pair items share one numeric rule. Object shapes allow partial input. */
export type ValueRule =
	| NumberRule
	| { readonly type: 'pair'; readonly item: NumberRule }
	| { readonly type: 'object'; readonly shape: ValueSchema }
	| { readonly type: 'string' }
	| { readonly type: 'boolean' }
	| { readonly type: 'seed' };

export type ValueSchema = Readonly<Record<string, ValueRule>>;

/** True for object literals and parsed JSON; false for null, arrays and class instances. */
export function isPlainRecord(value: unknown): value is Record<string, unknown> {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const prototype = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
}

/** Checks supplied fields before a node mutates any state. Known undefined entries are skipped. */
export function validatePatch(
	patch: object,
	schema: ValueSchema,
	kind: string
): Readonly<Record<string, unknown>> {
	if (!isPlainRecord(patch)) throw new RangeError(`${kind} options must be a plain object`);
	const validated: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(patch)) {
		if (!Object.hasOwn(schema, key)) throw new RangeError(`Unknown property "${key}" on ${kind}`);
		if (value === undefined) continue;
		validated[key] = validateValue(key, value, schema[key]);
	}
	return validated;
}

/** Applies a schema rule, resolving seeds and copying validated containers. */
export function validateValue(key: string, value: unknown, rule: ValueRule): unknown {
	switch (rule.type) {
		case 'number':
			return validateNumber(key, value, rule);
		case 'pair':
			return validatePair(key, value, rule.item);
		case 'object':
			return validateObject(key, value, rule.shape);
		case 'string':
			return validateString(key, value);
		case 'boolean':
			if (typeof value !== 'boolean') throw new RangeError(`${key} must be a boolean`);
			return value;
		case 'seed':
			return resolveSeed(value);
	}
}

/** Rejects non-finite numbers and violations of the supplied bounds with RangeError. */
export function validateNumber(key: string, value: unknown, rule: NumberRule): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		throw new RangeError(`${key} must be a finite number`);
	}
	if (rule.integer && !Number.isInteger(value)) throw new RangeError(`${key} must be an integer`);
	if (value < (rule.min ?? -Infinity) || value > (rule.max ?? Infinity)) {
		throw new RangeError(
			`${key} must be in [${rule.min ?? '-Infinity'}, ${rule.max ?? 'Infinity'}]`
		);
	}
	return value;
}

/** Accepts strings, including anonymous node names, without coercion. */
export function validateString(key: string, value: unknown): string {
	if (typeof value !== 'string') throw new RangeError(`${key} must be a string`);
	return value;
}

const immutable = (): never => {
	throw new TypeError('Cannot mutate a frozen set');
};

/** Prevents runtime mutation of an exposed ReadonlySet snapshot. */
export function freezeSet<T>(values: Iterable<T>): ReadonlySet<T> {
	const set = new Set(values);
	Object.defineProperties(set, {
		add: { value: immutable },
		delete: { value: immutable },
		clear: { value: immutable }
	});
	return Object.freeze(set);
}

function validatePair(key: string, value: unknown, itemRule: NumberRule): number[] {
	if (!Array.isArray(value) || value.length !== 2 || !(0 in value) || !(1 in value))
		throw new RangeError(`${key} must be a pair`);
	return value.map((item, i) => validateNumber(`${key}[${i}]`, item, itemRule));
}

function validateObject(key: string, value: unknown, shape: ValueSchema): Record<string, unknown> {
	if (!isPlainRecord(value)) throw new RangeError(`${key} must be an object`);
	const validated: Record<string, unknown> = {};
	for (const [property, input] of Object.entries(value)) {
		if (!Object.hasOwn(shape, property))
			throw new RangeError(`Unknown property "${key}.${property}"`);
		validated[property] = validateValue(`${key}.${property}`, input, shape[property]);
	}
	return validated;
}
