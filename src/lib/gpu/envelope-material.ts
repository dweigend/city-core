/**
 * TSL material factory and palette finish validation for `EnvelopeUniforms` (A8).
 * Binds live `uniformArray` color, roughness/metalness, opacity, and metric surface patterns.
 */

import { attribute, clamp, float, int, round, select, type uniformArray } from 'three/tsl';
import { DoubleSide, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import type { Finish } from '../sim/envelope/grammar-rules.ts';
import { isPlainRecord } from '../sim/value-validation.ts';
import { evaluateSurfacePattern, PATTERN_IDS } from './envelope-pattern.ts';

/** Optional TSL node overrides for `createEnvelopeMaterial`. */
export interface MaterialInputs {
	/** Palette index. Slot zero uses the fallback color. */
	readonly slot?: Node<'float'>;
	/** Linear RGB color for unstyled parts. */
	readonly fallback?: Node<'vec3'>;
	/** Per-scope brightness multiplier. */
	readonly shade?: Node<'float'>;
	/** Surface coordinates in meters for the selected pattern. */
	readonly uv?: Node<'vec2'>;
	/** Shade both faces of opaque geometry. */
	readonly doubleSide?: boolean;
	/** Render both faces with blending and no depth writes. */
	readonly translucent?: boolean;
}

/** Live GPU `uniformArray` tables owned by `EnvelopeUniforms`. */
export interface PaletteTables {
	readonly colors: ReturnType<typeof uniformArray<'color'>>;
	readonly surfaces: ReturnType<typeof uniformArray<'vec2'>>;
	readonly patterns: ReturnType<typeof uniformArray<'vec4'>>;
}

/** Default color, roughness, and metalness for unstyled or reset palette slots. */
export const DEFAULT_COLOR = 0xc7c2b8;
export const DEFAULT_ROUGHNESS = 0.86;
export const DEFAULT_METALNESS = 0;

const FINISH_KEYS = new Set([
	'color',
	'roughness',
	'metalness',
	'opacity',
	'pattern',
	'patternScale',
	'patternStrength'
]);
const FORBIDDEN_TOKENS = new Set(['__proto__', 'constructor', 'prototype']);

/** Builds a material with live palette uniforms. The caller disposes it when the draw retires. */
export function createEnvelopeMaterial(
	tables: PaletteTables,
	inputs: MaterialInputs = {}
): MeshStandardNodeMaterial {
	const material = new MeshStandardNodeMaterial({
		color: 0xffffff,
		roughness: DEFAULT_ROUGHNESS,
		...(inputs.doubleSide || inputs.translucent ? { side: DoubleSide } : {}),
		...(inputs.translucent ? { transparent: true, depthWrite: false } : {})
	});
	const slot = int(round(inputs.slot ?? attribute('materialSlot', 'float')));
	const fallback = inputs.fallback ?? attribute('fallbackColor', 'vec3');
	const shade = inputs.shade ?? attribute('scopeShade', 'float');
	const baseColor = select(slot.equal(0), fallback, tables.colors.element(slot));
	const surface = tables.surfaces.element(slot);
	const config = tables.patterns.element(slot);
	const baseRough = select(slot.equal(0), float(DEFAULT_ROUGHNESS), surface.x);
	material.metalnessNode = select(slot.equal(0), float(DEFAULT_METALNESS), surface.y);
	bindPatternNodes(material, inputs, slot, baseColor, shade, baseRough, config);
	return material;
}

/** Validates an entire `Palette` object atomically before any GPU uniforms mutate. */
export function parsePalette(next: unknown, maxTokens: number): Record<string, Finish> {
	if (!isPlainRecord(next)) throw new RangeError('palette must be a plain object');
	const entries = Object.entries(next);
	if (entries.length > maxTokens) {
		throw new RangeError(`EnvelopeStyle supports at most ${maxTokens} material tokens`);
	}
	const clean: Record<string, Finish> = {};
	for (const [token, finish] of entries) {
		if (!token || FORBIDDEN_TOKENS.has(token)) {
			throw new RangeError(`Palette token '${token}' is not allowed`);
		}
		validateFinish(token, finish);
		clean[token] = Object.freeze({ ...finish });
	}
	return clean;
}

/** Validates one palette `Finish` entry, throwing `RangeError` on invalid keys, ranges, or patterns. */
export function validateFinish(token: string, finish: unknown): asserts finish is Finish {
	if (!isPlainRecord(finish)) {
		throw new RangeError(`Palette '${token}' must be a plain object`);
	}
	checkFinishKeys(token, finish);
	const color = finish.color;
	if (typeof color !== 'number' || !Number.isInteger(color) || color < 0 || color > 0xffffff) {
		throw new RangeError(`Palette '${token}' color must be an integer in [0, 0xffffff]`);
	}
	checkUnit(token, 'roughness', finish.roughness);
	checkUnit(token, 'metalness', finish.metalness);
	checkUnit(token, 'opacity', finish.opacity);
	checkUnit(token, 'patternStrength', finish.patternStrength);
	checkPatternFields(token, finish);
}

function bindPatternNodes(
	material: MeshStandardNodeMaterial,
	inputs: MaterialInputs,
	slot: Node<'int'>,
	baseColor: Node<'vec3' | 'color'>,
	shade: Node<'float'>,
	baseRough: Node<'float'>,
	config: Node<'vec4'>
): void {
	if (inputs.uv) {
		const pat = evaluateSurfacePattern(inputs.uv, config);
		material.colorNode = baseColor.mul(shade).mul(pat.shade);
		material.roughnessNode = clamp(baseRough.add(pat.roughnessDelta), float(0.05), float(1));
		material.opacityNode = select(
			slot.equal(0),
			float(1),
			inputs.translucent ? pat.opacity.mul(config.w) : pat.opacity
		);
		if (!inputs.translucent) material.alphaTest = 0.5;
		return;
	}
	material.colorNode = baseColor.mul(shade);
	material.roughnessNode = baseRough;
	if (inputs.translucent) material.opacityNode = select(slot.equal(0), float(1), config.w);
}

function checkFinishKeys(token: string, finish: Record<string, unknown>): void {
	for (const key of Object.keys(finish)) {
		if (!FINISH_KEYS.has(key)) {
			throw new RangeError(`Palette '${token}' has unknown property '${key}'`);
		}
	}
}

function checkPatternFields(token: string, finish: Record<string, unknown>): void {
	const pattern = finish.pattern;
	if (
		pattern !== undefined &&
		(typeof pattern !== 'string' || !Object.hasOwn(PATTERN_IDS, pattern))
	) {
		throw new RangeError(`Palette '${token}' has unknown pattern '${String(pattern)}'`);
	}
	const scale = finish.patternScale;
	if (scale !== undefined && (typeof scale !== 'number' || !Number.isFinite(scale) || scale <= 0)) {
		throw new RangeError(`Palette '${token}' patternScale must be finite and positive`);
	}
}

function checkUnit(token: string, field: string, value: unknown): void {
	if (
		value !== undefined &&
		(typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1)
	) {
		throw new RangeError(`Palette '${token}' ${field} must be in [0, 1]`);
	}
}
