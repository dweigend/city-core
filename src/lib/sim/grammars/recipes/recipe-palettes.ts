/**
 * Complete GPU material palettes and boundary palette validation for the 5-slot catalog.
 * Every palette defines all 16 semantic tokens so every palette composes cleanly with every rule.
 */

import type { Finish, Palette, SurfacePattern } from '../../envelope/grammar-rules.ts';
import { assertAllowedKeys, assertSafeKey } from '../../envelope/grammar-when-validate.ts';
import { isPlainRecord } from '../../value-validation.ts';

const FINISH_KEYS = new Set<string>([
	'color',
	'roughness',
	'metalness',
	'opacity',
	'pattern',
	'patternScale',
	'patternStrength'
]);
const VALID_PATTERNS = new Set<SurfacePattern>([
	'none',
	'brick',
	'corrugated',
	'perforated',
	'formwork'
]);
const UNIT_FIELDS = ['roughness', 'metalness', 'opacity', 'patternStrength'] as const;

const SHARED_ACCENTS: Palette = {
	timber: { color: 0xb77b46, roughness: 0.82 },
	shadowCore: { color: 0x262938, roughness: 0.92 },
	accentBlue: { color: 0x4463d6, roughness: 0.74 },
	accentSage: { color: 0x97ad91, roughness: 0.82 },
	accentLilac: { color: 0xc5b2dc, roughness: 0.8 },
	accentOrange: { color: 0xe68a46, roughness: 0.76 },
	accentYellow: {
		color: 0xe4c464,
		roughness: 0.72,
		pattern: 'perforated',
		patternScale: 0.16,
		patternStrength: 0.55
	},
	glassShell: { color: 0xedf4f8, roughness: 0.08, metalness: 0.08, opacity: 0.26 }
};

/** Validates a GPU `Palette` map and returns a deep-frozen copy. */
export function validatePalette(palette: Palette, path: string): Palette {
	if (!isPlainRecord(palette)) {
		throw new RangeError(`${path} must be a plain object`);
	}
	const out: Record<string, Finish> = {};
	for (const [token, finish] of Object.entries(palette)) {
		if (token.length === 0) throw new RangeError(`${path} token name must be non-empty`);
		assertSafeKey(token, `${path}.${token}`);
		out[token] = validateFinish(finish, `${path}.${token}`);
	}
	return Object.freeze(out);
}

function validateFinish(finish: unknown, path: string): Finish {
	if (!isPlainRecord(finish)) {
		throw new RangeError(`${path} must be a plain object`);
	}
	assertAllowedKeys(finish, FINISH_KEYS, path);
	const record = finish as Record<string, unknown>;
	const color = record.color;
	if (typeof color !== 'number' || !Number.isFinite(color) || color < 0 || color > 0xffffff) {
		throw new RangeError(`${path}.color must be a finite hex number in [0, 0xffffff]`);
	}
	const out: Record<string, number | SurfacePattern> = { color };
	for (const field of UNIT_FIELDS) {
		const value = Object.hasOwn(record, field) ? record[field] : undefined;
		if (value === undefined) continue;
		if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
			throw new RangeError(`${path}.${field} must be a finite number in [0, 1]`);
		}
		out[field] = value;
	}
	copyPatternFields(record, out, path);
	return Object.freeze(out) as unknown as Finish;
}

function copyPatternFields(
	record: Record<string, unknown>,
	out: Record<string, number | SurfacePattern>,
	path: string
): void {
	const pattern = Object.hasOwn(record, 'pattern') ? record.pattern : undefined;
	if (pattern !== undefined) {
		if (typeof pattern !== 'string' || !VALID_PATTERNS.has(pattern as SurfacePattern)) {
			throw new RangeError(`${path}.pattern has invalid surface pattern '${String(pattern)}'`);
		}
		out.pattern = pattern as SurfacePattern;
	}
	const scale = Object.hasOwn(record, 'patternScale') ? record.patternScale : undefined;
	if (scale !== undefined) {
		if (typeof scale !== 'number' || !Number.isFinite(scale) || scale <= 0) {
			throw new RangeError(`${path}.patternScale must be finite and positive`);
		}
		out.patternScale = scale;
	}
}

function completePalette(tokens: Record<string, Finish>): Palette {
	return validatePalette({ ...SHARED_ACCENTS, ...tokens }, 'Palette');
}

/** Warm limestone masonry palette with perforated bronze screen and full gallery/shell tokens. */
export const limestonePalette: Palette = completePalette({
	wall: { color: 0xd8c6a9, roughness: 0.88 },
	trim: { color: 0xf1e4ce, roughness: 0.82 },
	frame: { color: 0xebe4d4, roughness: 0.7 },
	glass: { color: 0x537283, roughness: 0.18, metalness: 0.15 },
	entry: { color: 0x594334, roughness: 0.78 },
	base: { color: 0x91877c, roughness: 0.92 },
	screen: {
		color: 0xb89668,
		roughness: 0.45,
		metalness: 0.55,
		pattern: 'perforated',
		patternScale: 0.16,
		patternStrength: 0.65
	},
	screenFrame: { color: 0x4c3f35, roughness: 0.48, metalness: 0.5 }
});

/** Red running-bond brick palette with dark steel perforated screen and full accent tokens. */
export const brickPalette: Palette = completePalette({
	wall: {
		color: 0x9c4f3d,
		roughness: 0.9,
		pattern: 'brick',
		patternScale: 0.28,
		patternStrength: 0.45
	},
	trim: { color: 0xd6c7b2, roughness: 0.84 },
	frame: { color: 0x2f353b, roughness: 0.55, metalness: 0.35 },
	glass: { color: 0x4b6878, roughness: 0.16, metalness: 0.2 },
	entry: { color: 0x3b2c25, roughness: 0.76 },
	base: { color: 0x6f6861, roughness: 0.94 },
	screen: {
		color: 0x484d52,
		roughness: 0.42,
		metalness: 0.62,
		pattern: 'perforated',
		patternScale: 0.15,
		patternStrength: 0.7
	},
	screenFrame: { color: 0x2d3237, roughness: 0.46, metalness: 0.6 }
});

/** Warm timber cladding palette with matching cedar screen and full accent/shell tokens. */
export const timberPalette: Palette = completePalette({
	wall: { color: 0xb77b46, roughness: 0.82 },
	trim: { color: 0x654932, roughness: 0.85 },
	frame: { color: 0x483a30, roughness: 0.65 },
	glass: { color: 0x73999b, roughness: 0.15, metalness: 0.2 },
	entry: { color: 0x364b42, roughness: 0.75 },
	base: { color: 0x797870, roughness: 0.92 },
	timber: { color: 0xc98c53, roughness: 0.8 },
	screen: {
		color: 0xc28a56,
		roughness: 0.72,
		pattern: 'perforated',
		patternScale: 0.16,
		patternStrength: 0.6
	},
	screenFrame: { color: 0x7d5636, roughness: 0.78 }
});

/** Board-formed raw concrete palette with anodized aluminum screen and full accent/shell tokens. */
export const concretePalette: Palette = completePalette({
	wall: {
		color: 0xb8b5ae,
		roughness: 0.92,
		pattern: 'formwork',
		patternScale: 1.4,
		patternStrength: 0.38
	},
	trim: { color: 0x9d9b94, roughness: 0.9 },
	frame: { color: 0x35393d, roughness: 0.52, metalness: 0.4 },
	glass: { color: 0x4f6d7a, roughness: 0.14, metalness: 0.22 },
	entry: { color: 0x3b3d40, roughness: 0.72 },
	base: { color: 0x82807a, roughness: 0.94 },
	screen: {
		color: 0xc8ccd0,
		roughness: 0.38,
		metalness: 0.65,
		pattern: 'perforated',
		patternScale: 0.15,
		patternStrength: 0.7
	},
	screenFrame: { color: 0x484d54, roughness: 0.44, metalness: 0.55 }
});

/** Architectural-model pastel palette with terracotta wall, vibrant accents, and glass shell. */
export const foldedModelPalette: Palette = completePalette({
	wall: { color: 0xe6ab98, roughness: 0.88 },
	trim: { color: 0xf1dfd5, roughness: 0.84 },
	frame: { color: 0xdfd8d0, roughness: 0.72 },
	glass: { color: 0x4b6878, roughness: 0.16, metalness: 0.2 },
	entry: { color: 0x4b3830, roughness: 0.82 },
	base: { color: 0xd99c88, roughness: 0.9 },
	screen: {
		color: 0xe4c464,
		roughness: 0.68,
		metalness: 0.25,
		pattern: 'perforated',
		patternScale: 0.16,
		patternStrength: 0.6
	},
	screenFrame: { color: 0x5c4f49, roughness: 0.65, metalness: 0.3 }
});
