/** Validates flat maps of surface finishes for `Envelope.surfaces` and the renderer palette. */

import { isPlainRecord } from '../value-validation.ts';
import type { Finish, Palette, SurfacePattern } from './grammar-rules.ts';

/** Most finishes one palette or one `Envelope.surfaces` map can hold. */
export const MAX_FINISHES = 31;

const PATTERNS: Readonly<Record<SurfacePattern, true>> = {
	none: true,
	brick: true,
	corrugated: true,
	perforated: true,
	formwork: true
};
const FINISH_KEYS = new Set([
	'color',
	'roughness',
	'metalness',
	'opacity',
	'pattern',
	'patternScale',
	'patternStrength'
]);
const UNIT_FIELDS = ['roughness', 'metalness', 'opacity', 'patternStrength'] as const;
const FORBIDDEN_TOKENS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Validates a whole map and returns a frozen copy.
 *
 * @param label - Names the input in error messages.
 * @throws RangeError for more than `MAX_FINISHES` tokens, unsafe tokens or invalid finishes.
 */
export function parsePalette(next: unknown, label = 'palette'): Palette {
	if (!isPlainRecord(next)) throw new RangeError(`${label} must be a plain object`);
	const entries = Object.entries(next);
	if (entries.length > MAX_FINISHES) {
		throw new RangeError(`${label} supports at most ${MAX_FINISHES} material tokens`);
	}
	const clean: Record<string, Finish> = {};
	for (const [token, finish] of entries) {
		if (!token || FORBIDDEN_TOKENS.has(token)) {
			throw new RangeError(`${label} token '${token}' is not allowed`);
		}
		validateFinish(`${label} '${token}'`, finish);
		clean[token] = Object.freeze({ ...finish });
	}
	return Object.freeze(clean);
}

function validateFinish(path: string, finish: unknown): asserts finish is Finish {
	if (!isPlainRecord(finish)) throw new RangeError(`${path} must be a plain object`);
	for (const key of Object.keys(finish)) {
		if (!FINISH_KEYS.has(key)) throw new RangeError(`${path} has unknown property '${key}'`);
	}
	const { color } = finish;
	if (typeof color !== 'number' || !Number.isInteger(color) || color < 0 || color > 0xffffff) {
		throw new RangeError(`${path} color must be an integer in [0, 0xffffff]`);
	}
	for (const field of UNIT_FIELDS) checkUnit(path, field, finish[field]);
	checkPatternFields(path, finish);
}

function checkPatternFields(path: string, finish: Record<string, unknown>): void {
	const { pattern, patternScale: scale } = finish;
	if (pattern !== undefined && (typeof pattern !== 'string' || !Object.hasOwn(PATTERNS, pattern))) {
		throw new RangeError(`${path} has unknown pattern '${String(pattern)}'`);
	}
	if (scale !== undefined && (typeof scale !== 'number' || !Number.isFinite(scale) || scale <= 0)) {
		throw new RangeError(`${path} patternScale must be finite and positive`);
	}
}

function checkUnit(path: string, field: string, value: unknown): void {
	if (value === undefined) return;
	if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
		throw new RangeError(`${path} ${field} must be in [0, 1]`);
	}
}
