/** Complete palettes of all material tokens, so every palette composes with every rule. */

import type { Finish, Palette, SurfacePattern } from '../../envelope/grammar-rules.ts';
import { assertAllowedKeys, assertSafeKey } from '../../envelope/grammar-when-validate.ts';
import { isPlainRecord } from '../../value-validation.ts';

const PATTERNS: readonly unknown[] = ['none', 'brick', 'corrugated', 'perforated', 'formwork'];

/** Returns what is wrong with one finish field, or `undefined` when it is valid. */
type FieldCheck = (value: unknown) => string | undefined;

const checkUnit: FieldCheck = (value) =>
	isWithin(value, 0, 1) ? undefined : 'must be a finite number in [0, 1]';

/** One check per finish field, in output order. */
const FIELD_CHECKS: Readonly<Record<keyof Finish, FieldCheck>> = {
	color: (value) =>
		isWithin(value, 0, 0xffffff) ? undefined : 'must be a finite hex number in [0, 0xffffff]',
	roughness: checkUnit,
	metalness: checkUnit,
	opacity: checkUnit,
	patternStrength: checkUnit,
	pattern: (value) =>
		PATTERNS.includes(value) ? undefined : `has invalid surface pattern '${String(value)}'`,
	patternScale: (value) =>
		isWithin(value, Number.MIN_VALUE, Number.MAX_VALUE) ? undefined : 'must be finite and positive'
};
const FINISH_FIELDS = Object.keys(FIELD_CHECKS) as (keyof Finish)[];
const FINISH_KEYS: ReadonlySet<string> = new Set(FINISH_FIELDS);

const SHARED_ACCENTS: Palette = {
	// Keeps the closed top of the volume plain; without `roof` it would repeat the wall pattern.
	roof: finish(0xd8cfc4, 0.9),
	timber: finish(0xb77b46, 0.82),
	shadowCore: finish(0x262938, 0.92),
	accentBlue: finish(0x4463d6, 0.74),
	accentSage: finish(0x97ad91, 0.82),
	accentLilac: finish(0xc5b2dc, 0.8),
	accentOrange: finish(0xe68a46, 0.76),
	accentYellow: finish(0xe4c464, 0.72, pattern('perforated', 0.16, 0.55)),
	glassShell: finish(0xedf4f8, 0.08, { metalness: 0.08, opacity: 0.26 })
};

/** Warm limestone masonry with a perforated bronze screen. */
export const limestone = completePalette({
	wall: finish(0xd8c6a9, 0.88),
	trim: finish(0xf1e4ce, 0.82),
	frame: finish(0xebe4d4, 0.7),
	glass: finish(0x537283, 0.18, { metalness: 0.15 }),
	entry: finish(0x594334, 0.78),
	base: finish(0x91877c, 0.92),
	screen: finish(0xb89668, 0.45, { metalness: 0.55, ...pattern('perforated', 0.16, 0.65) }),
	screenFrame: finish(0x4c3f35, 0.48, { metalness: 0.5 })
});

/** Red running-bond brick with a dark steel perforated screen. */
export const brick = completePalette({
	wall: finish(0x9c4f3d, 0.9, pattern('brick', 0.28, 0.45)),
	trim: finish(0xd6c7b2, 0.84),
	frame: finish(0x2f353b, 0.55, { metalness: 0.35 }),
	glass: finish(0x4b6878, 0.16, { metalness: 0.2 }),
	entry: finish(0x3b2c25, 0.76),
	base: finish(0x6f6861, 0.94),
	screen: finish(0x484d52, 0.42, { metalness: 0.62, ...pattern('perforated', 0.15, 0.7) }),
	screenFrame: finish(0x2d3237, 0.46, { metalness: 0.6 })
});

/** Warm timber cladding with a matching cedar screen. */
export const timber = completePalette({
	wall: finish(0xb77b46, 0.82),
	trim: finish(0x654932, 0.85),
	frame: finish(0x483a30, 0.65),
	glass: finish(0x73999b, 0.15, { metalness: 0.2 }),
	entry: finish(0x364b42, 0.75),
	base: finish(0x797870, 0.92),
	timber: finish(0xc98c53, 0.8),
	screen: finish(0xc28a56, 0.72, pattern('perforated', 0.16, 0.6)),
	screenFrame: finish(0x7d5636, 0.78)
});

/** Board-formed raw concrete with an anodized aluminum screen. */
export const concrete = completePalette({
	wall: finish(0xb8b5ae, 0.92, pattern('formwork', 1.4, 0.38)),
	trim: finish(0x9d9b94, 0.9),
	frame: finish(0x35393d, 0.52, { metalness: 0.4 }),
	glass: finish(0x4f6d7a, 0.14, { metalness: 0.22 }),
	entry: finish(0x3b3d40, 0.72),
	base: finish(0x82807a, 0.94),
	screen: finish(0xc8ccd0, 0.38, { metalness: 0.65, ...pattern('perforated', 0.15, 0.7) }),
	screenFrame: finish(0x484d54, 0.44, { metalness: 0.55 })
});

/** Architectural-model pastels with a terracotta wall. */
export const foldedModel = completePalette({
	wall: finish(0xe6ab98, 0.88),
	trim: finish(0xf1dfd5, 0.84),
	frame: finish(0xdfd8d0, 0.72),
	glass: finish(0x4b6878, 0.16, { metalness: 0.2 }),
	entry: finish(0x4b3830, 0.82),
	base: finish(0xd99c88, 0.9),
	screen: finish(0xe4c464, 0.68, { metalness: 0.25, ...pattern('perforated', 0.16, 0.6) }),
	screenFrame: finish(0x5c4f49, 0.65, { metalness: 0.3 })
});

/** Validates a palette and returns a deep-frozen copy; throws `RangeError` naming the token. */
export function validatePalette(palette: Palette, path: string): Palette {
	if (!isPlainRecord(palette)) throw new RangeError(`${path} must be a plain object`);
	const out: Record<string, Finish> = {};
	for (const [token, value] of Object.entries(palette)) {
		if (token.length === 0) throw new RangeError(`${path} token name must be non-empty`);
		assertSafeKey(token, `${path}.${token}`);
		out[token] = validateFinish(value, `${path}.${token}`);
	}
	return Object.freeze(out);
}

function validateFinish(finish: unknown, path: string): Finish {
	if (!isPlainRecord(finish)) throw new RangeError(`${path} must be a plain object`);
	assertAllowedKeys(finish, FINISH_KEYS, path);
	const given = finish as Readonly<Record<string, unknown>>;
	const out: Record<string, unknown> = {};
	for (const field of FINISH_FIELDS) {
		const value = Object.hasOwn(given, field) ? given[field] : undefined;
		if (value === undefined && field !== 'color') continue;
		const fault = FIELD_CHECKS[field](value);
		if (fault) throw new RangeError(`${path}.${field} ${fault}`);
		out[field] = value;
	}
	return Object.freeze(out) as unknown as Finish;
}

function isWithin(value: unknown, min: number, max: number): boolean {
	return typeof value === 'number' && value >= min && value <= max;
}

function completePalette(tokens: Palette): Palette {
	return validatePalette({ ...SHARED_ACCENTS, ...tokens }, 'Palette');
}

function finish(color: number, roughness: number, extra: Partial<Finish> = {}): Finish {
	return { color, roughness, ...extra };
}

/** Surface pattern with its repeat pitch in meters and its contrast in [0, 1]. */
function pattern(kind: SurfacePattern, scale: number, strength: number): Partial<Finish> {
	return { pattern: kind, patternScale: scale, patternStrength: strength };
}
