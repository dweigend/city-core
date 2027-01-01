/** Design inputs that `Envelope` and `Buildings` share, and their validation. */

import { isPlainRecord } from '../value-validation.ts';
import type { EnvelopeAttributes, EnvelopeValue } from './envelope-scope.ts';
import { facadeContract } from './facade-registry.ts';
import type { Palette, RuleMap } from './grammar-rules.ts';
import { assertSafeKey, validatePrimitiveValue } from './grammar-when-validate.ts';
import { parsePalette } from './surface-finish.ts';

/** Look of a building without its volume. Every `grammars.*.resolve()` returns these inputs. */
export interface EnvelopeDesignOptions {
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

const EMPTY_SURFACES: Palette = Object.freeze({});

/** Accepts a boolean only. */
export function validateRoofs(value: unknown): boolean {
	if (typeof value !== 'boolean') throw new RangeError('Envelope roofs must be a boolean');
	return value;
}

/** `undefined` keeps `current`, which a newly set `facade` has to accept as well. */
export function validateSurfaces(
	value: unknown,
	current: Palette = EMPTY_SURFACES,
	facade?: string
): Palette {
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
export function validateFacade(value: unknown): string | undefined {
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
