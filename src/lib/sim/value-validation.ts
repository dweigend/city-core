// Defines the value schema and validates node inputs before they reach simulation state.

import { resolveSeed } from './seeded-random.ts';

interface NumberRule {
	readonly type: 'number';
	readonly min?: number;
	readonly max?: number;
	readonly integer?: boolean;
}

export type ValueRule =
	| NumberRule
	| { readonly type: 'pair'; readonly item: NumberRule }
	| { readonly type: 'object'; readonly shape: ValueSchema }
	| { readonly type: 'string' }
	| { readonly type: 'boolean' }
	| { readonly type: 'seed' };

export type ValueSchema = Readonly<Record<string, ValueRule>>;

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

export function validateString(key: string, value: unknown): string {
	if (typeof value !== 'string') throw new RangeError(`${key} must be a string`);
	return value;
}

function validatePair(key: string, value: unknown, itemRule: NumberRule): number[] {
	if (!Array.isArray(value) || value.length !== 2) throw new RangeError(`${key} must be a pair`);
	return value.map((item, i) => validateNumber(`${key}[${i}]`, item, itemRule));
}

function validateObject(key: string, value: unknown, shape: ValueSchema): Record<string, unknown> {
	if (typeof value !== 'object' || value === null) throw new RangeError(`${key} must be an object`);
	const validated: Record<string, unknown> = {};
	for (const [property, input] of Object.entries(value)) {
		if (!Object.hasOwn(shape, property))
			throw new RangeError(`Unknown property "${key}.${property}"`);
		validated[property] = validateValue(`${key}.${property}`, input, shape[property]);
	}
	return validated;
}
