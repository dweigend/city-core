/** Option contracts, defaults, and atomic input validation for `Envelope`. */

import type { CityNodeJSON, CityNodeOptions } from '../city-node.ts';
import { isPlainRecord } from '../value-validation.ts';
import type { EnvelopeAttributes, EnvelopeValue } from './envelope-scope.ts';
import {
	cloneVolumeInput,
	type EnvelopeVolume,
	resolveVolume,
	type VolumeInput
} from './envelope-volume.ts';
import { facadeContract } from './facade-registry.ts';
import type { Palette, RuleMap } from './grammar-rules.ts';
import { validateRules } from './grammar-validate.ts';
import { assertSafeKey, validatePrimitiveValue } from './grammar-when-validate.ts';
import { keepEqual } from './input-equality.ts';
import { parsePalette } from './surface-finish.ts';

/** Inputs accepted by `new Envelope(...)` and `envelope.setValues(...)`. */
export interface EnvelopeOptions extends CityNodeOptions {
	/** Authored base volume (box, ring, stepped tiers, prism, cylinder, pyramid, or sphere). */
	readonly volume?: VolumeInput;
	/** Floor-to-floor grid step in meters (default `3.2`). */
	readonly floorHeight?: number;
	/** World-Y elevation of local floor 0 in meters (default `0`). */
	readonly datum?: number;
	/** Includes closed quad caps as Roof roots when true (default `false`). */
	readonly roofs?: boolean;
	/**
	 * Parameters of the `facade` grammar, which rejects unknown keys and invalid values. Without a
	 * facade, free primitives that rules reference via `{ param: '...' }`.
	 */
	readonly params?: EnvelopeAttributes;
	/** Declarative grammar rule map. */
	readonly rules?: RuleMap;
	/** Registered mesh grammar (a `FacadeName`); `facade: undefined` clears it. */
	readonly facade?: string;
	/**
	 * Finishes of this Envelope alone. `wall` and `roof` style bare volumes and unstyled scopes,
	 * rules add their `material` tokens, and a `facade` accepts only its own surface roles. Wins
	 * over the renderer palette. A patch replaces the map; `{}` clears it.
	 */
	readonly surfaces?: Palette;
}

/** Inputs-only JSON snapshot produced by `envelope.toJSON()` (A3). */
export interface EnvelopeJSON extends CityNodeJSON {
	readonly kind: 'Envelope';
	readonly volume?: VolumeInput;
	readonly floorHeight?: number;
	readonly datum?: number;
	/** Included when the authored option enables Roof roots. */
	readonly roofs?: boolean;
	readonly params?: EnvelopeAttributes;
	readonly rules?: RuleMap;
	/** Included only when a facade grammar name was authored. */
	readonly facade?: string;
	readonly surfaces?: Palette;
}

/** Resolved validated state stored inside `Envelope`. */
export interface EnvelopeState {
	readonly volumeInput: VolumeInput;
	readonly volume: EnvelopeVolume;
	readonly floorHeight: number;
	readonly datum: number;
	/** Whether closed quad caps become Roof roots. */
	readonly roofs: boolean;
	readonly params: EnvelopeAttributes;
	readonly rules: RuleMap;
	/** Authored facade grammar name, or `undefined` when unset. */
	readonly facade: string | undefined;
	readonly surfaces: Palette;
	readonly hasVolume: boolean;
}

/** Default `Envelope` metric settings and fallback box volume in meters. */
export const defaults = {
	volume: Object.freeze({ width: 15, height: 13.6, depth: 14 }) as VolumeInput,
	floorHeight: 3.2,
	datum: 0,
	roofs: false
} as const;

const ALLOWED_KEYS = new Set([
	'name',
	'volume',
	'floorHeight',
	'datum',
	'roofs',
	'params',
	'rules',
	'facade',
	'surfaces'
]);
const EMPTY_ATTRS: EnvelopeAttributes = Object.freeze({});
const EMPTY_SURFACES: Palette = Object.freeze({});
const EMPTY_RULES: RuleMap = Object.freeze({});

/** Validates initial `EnvelopeOptions` with defaults, rejecting `null` and unknown keys. */
export function initEnvelopeState(options: EnvelopeOptions): EnvelopeState {
	assertPlainOptions(options, 'Envelope options');
	const hasVolume = options.volume !== undefined;
	const rawVolume = hasVolume ? assertVolumeObject(options.volume) : defaults.volume;
	const volumeInput = cloneVolumeInput(rawVolume);
	const facade = validateFacade(options.facade);
	return {
		volumeInput,
		volume: resolveVolume(volumeInput),
		floorHeight: validatePositive(
			'floorHeight',
			options.floorHeight === undefined ? defaults.floorHeight : options.floorHeight
		),
		roofs: options.roofs === undefined ? defaults.roofs : validateRoofs(options.roofs),
		datum: validateFinite('datum', options.datum === undefined ? defaults.datum : options.datum),
		params: options.params === undefined ? EMPTY_ATTRS : validateParams(options.params, facade),
		rules: options.rules === undefined ? EMPTY_RULES : validateRules(options.rules),
		facade,
		surfaces: validateSurfaces(options.surfaces, EMPTY_SURFACES, facade),
		hasVolume
	};
}

/**
 * Validates and applies a partial `setValues()` patch atomically onto `current`. Inputs with equal
 * values keep their identity, and a patch without any change returns `current` itself.
 */
export function patchEnvelopeState(current: EnvelopeState, patch: EnvelopeOptions): EnvelopeState {
	assertPlainOptions(patch, 'Envelope patch');
	const volumeInput =
		patch.volume === undefined
			? current.volumeInput
			: keepEqual(current.volumeInput, cloneVolumeInput(assertVolumeObject(patch.volume)));
	// An own `facade: undefined` clears the grammar; an absent key keeps it.
	const facade = Object.hasOwn(patch, 'facade') ? validateFacade(patch.facade) : current.facade;
	const params = patch.params === undefined ? current.params : patch.params;
	const next: EnvelopeState = {
		volumeInput,
		volume: volumeInput === current.volumeInput ? current.volume : resolveVolume(volumeInput),
		floorHeight:
			patch.floorHeight !== undefined
				? validatePositive('floorHeight', patch.floorHeight)
				: current.floorHeight,
		roofs: patch.roofs === undefined ? current.roofs : validateRoofs(patch.roofs),
		datum: patch.datum !== undefined ? validateFinite('datum', patch.datum) : current.datum,
		params: keepEqual(current.params, validateParams(params, facade)),
		rules:
			patch.rules === undefined
				? current.rules
				: keepEqual(current.rules, validateRules(patch.rules)),
		facade,
		surfaces: keepEqual(
			current.surfaces,
			validateSurfaces(patch.surfaces, current.surfaces, facade)
		),
		hasVolume: current.hasVolume || patch.volume !== undefined
	};
	const keys = Object.keys(next) as (keyof EnvelopeState)[];
	return keys.every((key) => next[key] === current[key]) ? current : next;
}

/** Serializes authored non-default `Envelope` inputs only (A3). */
export function serializeEnvelopeState(
	state: EnvelopeState
): Omit<EnvelopeJSON, keyof CityNodeJSON | 'kind'> {
	return {
		...(state.roofs ? { roofs: true } : {}),
		...(state.hasVolume ? { volume: cloneVolumeInput(state.volumeInput) } : {}),
		...(state.floorHeight !== defaults.floorHeight ? { floorHeight: state.floorHeight } : {}),
		...(state.datum !== defaults.datum ? { datum: state.datum } : {}),
		...(Object.keys(state.params).length > 0 ? { params: state.params } : {}),
		...(Object.keys(state.rules).length > 0 ? { rules: state.rules } : {}),
		...(state.facade === undefined ? {} : { facade: state.facade }),
		...(Object.keys(state.surfaces).length > 0 ? { surfaces: state.surfaces } : {})
	};
}

function assertPlainOptions(options: unknown, label: string): void {
	if (!isPlainRecord(options)) {
		throw new RangeError(`${label} must be a plain object`);
	}
	for (const key of Object.keys(options)) {
		if (!ALLOWED_KEYS.has(key)) throw new RangeError(`Unknown Envelope option '${key}'`);
	}
}

function assertVolumeObject(value: unknown): VolumeInput {
	if (!isPlainRecord(value)) {
		throw new RangeError('Envelope volume must be a plain object');
	}
	return value as unknown as VolumeInput;
}

function validatePositive(field: string, value: unknown): number {
	if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
		throw new RangeError(`Envelope ${field} must be finite and positive, got ${String(value)}`);
	}
	return value;
}

function validateFinite(field: string, value: unknown): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		throw new RangeError(`Envelope ${field} must be finite, got ${String(value)}`);
	}
	return value;
}

function validateRoofs(value: unknown): boolean {
	if (typeof value !== 'boolean') throw new RangeError('Envelope roofs must be a boolean');
	return value;
}

/** `undefined` keeps `current`, which a newly set `facade` has to accept as well. */
function validateSurfaces(value: unknown, current: Palette, facade?: string): Palette {
	const surfaces = value === undefined ? current : parsePalette(value, 'Envelope surfaces');
	if (facade === undefined) return surfaces;
	const { surfaceRoles } = facadeContract(facade);
	const unknown = Object.keys(surfaces).find((key) => !surfaceRoles.includes(key));
	if (unknown === undefined) return surfaces;
	throw new RangeError(
		`Envelope surfaces '${unknown}' is no role of '${facade}'; expected: ${surfaceRoles.join(', ')}`
	);
}

/** `undefined` leaves the facade unset. */
function validateFacade(value: unknown): string | undefined {
	if (value === undefined) return undefined;
	facadeContract(value);
	return value as string;
}

/**
 * Validates and freezes a flat primitive parameter map (`Envelope.params`, `EnvelopeSet.params`).
 *
 * @param facade - Mesh grammar that checks the map. Without one every safe key is accepted.
 */
export function validateParams(input: EnvelopeAttributes, facade?: string): EnvelopeAttributes {
	if (!isPlainRecord(input)) {
		throw new RangeError('Envelope.params must be a plain object');
	}
	const out: Record<string, EnvelopeValue> = {};
	for (const [key, value] of Object.entries(input)) {
		assertSafeKey(key, `Envelope.params.${key}`);
		out[key] = validatePrimitiveValue(value, `Envelope.params.${key}`);
	}
	if (facade !== undefined) facadeContract(facade).validate(out);
	return Object.freeze(out);
}
