/** Descriptor constructors, validation and interpolation shared by every grammar schema. */

import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import { isPlainRecord } from '../../value-validation.ts';
import type {
	FacadeBooleanParameter,
	FacadeChoiceParameter,
	FacadeNumberParameter,
	FacadeParameterDescriptor,
	ParameterMap
} from './facade-types.ts';

/** Everything the shared functions need to know about one grammar's parameters. */
export interface GrammarSchema<Params extends object> {
	/** Lowercase grammar name used in error messages. */
	readonly name: string;
	/** Complete parameters used for every unset value. */
	readonly defaults: Readonly<Params>;
	/** Label, accepted values and A8 cadence per parameter. */
	readonly parameters: ParameterMap<Params>;
}

type Cadence = FacadeParameterDescriptor['cadence'];

/**
 * Describes a continuous parameter.
 *
 * @param label - Short human-readable label.
 * @param range - Inclusive bounds.
 * @param cadence - What a change rebuilds (A8).
 * @param step - Suggested slider step.
 */
export function numberParam(
	label: string,
	range: readonly [number, number],
	cadence: Cadence,
	step = 0.01
): FacadeNumberParameter {
	return Object.freeze({ label, type: 'number', range: Object.freeze(range), step, cadence });
}

/** Describes a switch. */
export function booleanParam(label: string, cadence: Cadence): FacadeBooleanParameter {
	const range = Object.freeze([0, 1] as const);
	return Object.freeze({ label, type: 'boolean', range, step: 1, cadence });
}

/** Describes a menu of named values. */
export function choiceParam(
	label: string,
	options: readonly string[],
	cadence: Cadence
): FacadeChoiceParameter {
	return Object.freeze({ label, type: 'choice', options: Object.freeze(options), cadence });
}

/** Freezes every complete parameter set of a preset table and the table itself. */
export function freezePresets<Presets extends Readonly<Record<string, object>>>(
	presets: Presets
): { readonly [Name in keyof Presets]: Readonly<Presets[Name]> } {
	for (const preset of Object.values(presets)) Object.freeze(preset);
	return Object.freeze(presets);
}

/**
 * Validates a parameter patch.
 *
 * @param schema - Grammar the patch belongs to.
 * @param patch - Untrusted partial parameters.
 * @throws RangeError for anything but a plain object, an unknown key or an invalid value.
 */
export function validateCoordinates<Params extends object>(
	{ name, parameters }: GrammarSchema<Params>,
	patch: unknown
): asserts patch is Partial<Params> {
	assertPlainParams(name, patch);
	for (const [key, value] of Object.entries(patch)) {
		if (!Object.hasOwn(parameters, key)) {
			throw new RangeError(`Unknown ${name} parameter '${key}'`);
		}
		validateParameter(name, key, value, parameters[key]);
	}
}

/**
 * Reads complete parameters from Envelope attributes, ignoring unrelated keys.
 *
 * @param schema - Grammar to read.
 * @param attrs - Envelope params, e.g. `envelope.params`.
 * @returns A new parameter set with defaults for every absent key.
 * @throws RangeError when a present value violates its contract.
 */
export function extractCoordinates<Params extends object>(
	schema: GrammarSchema<Params>,
	attrs: EnvelopeAttributes
): Params {
	assertPlainParams(schema.name, attrs);
	const patch = Object.fromEntries(
		Object.entries(attrs).filter(([key]) => Object.hasOwn(schema.parameters, key))
	);
	validateCoordinates(schema, patch);
	return { ...schema.defaults, ...patch };
}

/**
 * Completes a preset name or parameter patch with the grammar defaults.
 *
 * @param schema - Grammar the input belongs to.
 * @param presets - Named complete parameter sets.
 * @param input - Preset name or untrusted patch.
 * @returns A frozen complete parameter set.
 * @throws RangeError for an unknown preset or an invalid patch.
 */
export function resolvePresetOrPatch<Params extends object, PresetName extends string>(
	schema: GrammarSchema<Params>,
	presets: Readonly<Record<PresetName, Readonly<Params>>>,
	input: PresetName | Partial<Params>
): Readonly<Params> {
	if (typeof input === 'string' && !Object.hasOwn(presets, input)) {
		throw new RangeError(`Unknown ${schema.name} preset '${input}'`);
	}
	const patch: unknown = typeof input === 'string' ? presets[input] : input;
	validateCoordinates(schema, patch);
	return Object.freeze({ ...schema.defaults, ...patch });
}

/**
 * Interpolates two complete parameter sets. Switches and menus change at the midpoint. Keys outside
 * the schema, such as derived plan params, are left out.
 *
 * @param schema - Grammar both sets belong to.
 * @param a - Parameters at `t = 0`.
 * @param b - Parameters at `t = 1`.
 * @param t - Blend factor, clamped to [0, 1].
 * @returns A new parameter set, equal to `a` or `b` at the ends.
 * @throws RangeError when `t` is not finite.
 */
export function lerpCoordinates<Params extends object>(
	{ name, parameters }: GrammarSchema<Params>,
	a: Readonly<Params>,
	b: Readonly<Params>,
	t: number
): Params {
	if (!Number.isFinite(t)) throw new RangeError(`${title(name)} lerp t must be a finite number`);
	const keys = Object.keys(parameters) as Extract<keyof Params, string>[];
	const mixed = keys.map((key) => [key, mixValue(a[key], b[key], t, parameters[key])]);
	return Object.fromEntries(mixed) as Params;
}

function mixValue(
	from: unknown,
	to: unknown,
	t: number,
	descriptor: FacadeParameterDescriptor
): unknown {
	if (t <= 0) return from;
	if (t >= 1) return to;
	if (descriptor.type !== 'number' || typeof from !== 'number' || typeof to !== 'number') {
		return t < 0.5 ? from : to;
	}
	// Rounding may step just past a bound that both ends respect.
	const [min, max] = descriptor.range;
	return Math.min(max, Math.max(min, from + (to - from) * t));
}

function assertPlainParams(name: string, value: unknown): asserts value is Record<string, unknown> {
	if (!isPlainRecord(value)) throw new RangeError(`${title(name)} params must be a plain object`);
}

function validateParameter(
	name: string,
	key: string,
	value: unknown,
	descriptor: FacadeParameterDescriptor
): void {
	const expected = violatedContract(value, descriptor);
	if (expected) throw new RangeError(`${title(name)} ${key} must be ${expected}`);
}

/** Text of the contract that `value` breaks, or `undefined` when it is valid. */
function violatedContract(
	value: unknown,
	descriptor: FacadeParameterDescriptor
): string | undefined {
	switch (descriptor.type) {
		case 'boolean':
			return typeof value === 'boolean' ? undefined : 'boolean';
		case 'choice': {
			const known = typeof value === 'string' && descriptor.options.includes(value);
			return known ? undefined : `one of: ${descriptor.options.join(', ')}`;
		}
		case 'number': {
			const [min, max] = descriptor.range;
			// NaN and both infinities fail the bounds.
			const inside = typeof value === 'number' && value >= min && value <= max;
			return inside ? undefined : `a finite number in [${min}, ${max}]`;
		}
	}
}

function title(name: string): string {
	return name.charAt(0).toUpperCase() + name.slice(1);
}
