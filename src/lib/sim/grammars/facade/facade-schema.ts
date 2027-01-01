/** Descriptor constructors, validation and interpolation shared by every grammar schema. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import { defineFacadeGrammar } from '../../envelope/facade-registry.ts';
import { isPlainRecord } from '../../value-validation.ts';
import type * as contract from './facade-types.ts';
import { trimSeams } from './seam-trim.ts';

type Descriptor = contract.FacadeParameterDescriptor;
type Cadence = Descriptor['cadence'];

/** Name, defaults and descriptors: everything the shared functions need to know about a grammar. */
export type GrammarSchema<Params extends object> = Pick<
	contract.GrammarDefinition<Params, string, contract.GrammarPlan>,
	'name' | 'defaults' | 'parameters'
>;

/** Strict check of a patch and tolerant reading of Envelope params, both throwing `RangeError`. */
type CoordinateReader<Params extends object> = Pick<
	contract.CoordinateGrammar<Params, string, contract.GrammarPlan>,
	'validate' | 'extract'
>;

/** Mesh grammars need no rules, and their parameters already carry the colors. */
const EMPTY = Object.freeze({});

/** Keys of `Envelope.surfaces` that every mesh grammar accepts. */
const SHARED_ROLES: readonly contract.SurfaceRole[] = ['wall', 'roof', 'trim', 'glass', 'metal'];

/** Describes a continuous parameter with inclusive bounds and a suggested slider step. */
export function numberParam(
	label: string,
	range: readonly [number, number],
	cadence: Cadence,
	step = 0.01
): contract.FacadeNumberParameter {
	return Object.freeze({ label, type: 'number', range: Object.freeze(range), step, cadence });
}

/** Describes a switch. */
export function booleanParam(label: string, cadence: Cadence): contract.FacadeBooleanParameter {
	const range = Object.freeze([0, 1] as const);
	return Object.freeze({ label, type: 'boolean', range, step: 1, cadence });
}

/** Describes a menu of named values. */
export function choiceParam(
	label: string,
	options: readonly string[],
	cadence: Cadence
): contract.FacadeChoiceParameter {
	return Object.freeze({ label, type: 'choice', options: Object.freeze(options), cadence });
}

/** Freezes every complete parameter set of a preset table and the table itself. */
export function freezePresets<Presets extends Readonly<Record<string, object>>>(
	presets: Presets
): { readonly [Name in keyof Presets]: Readonly<Presets[Name]> } {
	for (const preset of Object.values(presets)) Object.freeze(preset);
	return Object.freeze(presets);
}

/** Binds validation, reading and interpolation of coordinates to one grammar schema. */
export function coordinateFunctions<Params extends object>(schema: GrammarSchema<Params>) {
	/** Reads complete coordinates from Envelope params, ignoring unrelated keys. */
	const extract = (attrs: EnvelopeAttributes): Params => {
		assertPlainParams(schema.name, attrs);
		const known = Object.entries(attrs).filter(([key]) => Object.hasOwn(schema.parameters, key));
		return completeParams(schema, Object.fromEntries(known));
	};
	return {
		/** Throws `RangeError` for unknown keys or invalid values. */
		validate: (patch: unknown): void => validateCoordinates(schema, patch),
		extract,
		/**
		 * Interpolates two coordinate sets; `t` is clamped to [0, 1]. Switches and menus change at
		 * the midpoint. Keys outside the schema, such as derived plan params, are left out.
		 *
		 * @throws RangeError for a non-finite `t` or an invalid design.
		 */
		lerp(a: Readonly<Params>, b: Readonly<Params>, t: number): Params {
			if (!Number.isFinite(t)) {
				throw new RangeError(`${title(schema.name)} lerp t must be a finite number`);
			}
			const [from, to] = [a, b].map((design) => extract(design as EnvelopeAttributes));
			const keys = Object.keys(schema.parameters) as Extract<keyof Params, string>[];
			const mixed = keys.map((key) => [
				key,
				mixValue(from[key], to[key], t, schema.parameters[key])
			]);
			return Object.fromEntries(mixed) as Params;
		}
	};
}

/**
 * Rejects untrusted partial parameters.
 *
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
		const expected = violatedContract(value, parameters[key]);
		if (expected) throw new RangeError(`${title(name)} ${key} must be ${expected}`);
	}
}

/**
 * Completes a preset name or untrusted patch with the grammar defaults and freezes the result.
 *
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
	return Object.freeze(completeParams(schema, typeof input === 'string' ? presets[input] : input));
}

/** Resolves a preset name or patch into the Envelope inputs of a grammar that meshes itself. */
export function resolveFacade<Params extends object, PresetName extends string>(
	schema: GrammarSchema<Params>,
	presets: Readonly<Record<PresetName, Readonly<Params>>>,
	input: PresetName | Partial<Params>
): contract.FacadePlan {
	const params = resolvePresetOrPatch(schema, presets, input) as EnvelopeAttributes;
	return Object.freeze({ facade: schema.name, params, rules: EMPTY, surfaces: EMPTY });
}

/** Reads the optional LOD before a mesh builder touches the Envelope or allocates buffers. */
export function buildLod(name: string, options: contract.FacadeBuildOptions): contract.FacadeLod {
	if (!isPlainRecord(options))
		throw new RangeError(`${title(name)} build options must be a plain object`);
	const { lod = 0 } = options;
	if (lod !== 0 && lod !== 1 && lod !== 2)
		throw new RangeError(`${title(name)} lod must be 0, 1 or 2`);
	return lod;
}

/**
 * Binds a mesh builder to the Envelope params with the validated patch of the options on top.
 * Cuts the result flush at the joints of the Envelope. Registers the grammar as a side effect, so Envelopes accept its name and check its params.
 *
 * @param ownRoles - Keys of `Envelope.surfaces` that the grammar accepts besides `SHARED_ROLES`.
 */
export function facadeBuilder<Params extends object>(
	name: contract.FacadeName,
	{ validate, extract }: CoordinateReader<Params>,
	assemble: (envelope: Envelope, params: Params, lod: contract.FacadeLod) => contract.FacadeMesh,
	ownRoles: readonly contract.SurfaceRole[]
): contract.FacadeGrammar<Params>['build'] {
	defineFacadeGrammar(name, { validate, surfaceRoles: [...SHARED_ROLES, ...ownRoles] });
	return (envelope, options = {}) => {
		const lod = buildLod(name, options);
		const { params = {} } = options;
		validate(params);
		const mesh = assemble(envelope, extract({ ...envelope.params, ...params }), lod);
		return trimSeams(envelope, mesh);
	};
}

function completeParams<Params extends object>(
	schema: GrammarSchema<Params>,
	patch: unknown
): Params {
	validateCoordinates(schema, patch);
	return { ...schema.defaults, ...patch };
}

function mixValue(from: unknown, to: unknown, t: number, descriptor: Descriptor): unknown {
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

/** Text of the contract that `value` breaks, or `undefined` when it is valid. */
function violatedContract(value: unknown, descriptor: Descriptor): string | undefined {
	if (descriptor.type === 'boolean') return typeof value === 'boolean' ? undefined : 'boolean';
	if (descriptor.type === 'choice') {
		const known = typeof value === 'string' && descriptor.options.includes(value);
		return known ? undefined : `one of: ${descriptor.options.join(', ')}`;
	}
	const [min, max] = descriptor.range;
	// NaN and both infinities fail the bounds.
	const inside = typeof value === 'number' && value >= min && value <= max;
	return inside ? undefined : `a finite number in [${min}, ${max}]`;
}

function title(name: string): string {
	return name.charAt(0).toUpperCase() + name.slice(1);
}
