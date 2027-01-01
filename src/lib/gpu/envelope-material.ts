/**
 * TSL material factory for `EnvelopePalette` (A8).
 * Binds live `uniformArray` color, roughness/metalness, opacity, and metric surface patterns.
 */

import { attribute, clamp, float, int, round, select, type uniformArray } from 'three/tsl';
import { DoubleSide, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { evaluateSurfacePattern } from './envelope-pattern.ts';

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

/** Live GPU `uniformArray` tables owned by `EnvelopePalette`. */
export interface PaletteTables {
	readonly colors: ReturnType<typeof uniformArray<'color'>>;
	readonly surfaces: ReturnType<typeof uniformArray<'vec2'>>;
	readonly patterns: ReturnType<typeof uniformArray<'vec4'>>;
}

/** Default color, roughness, and metalness for unstyled or reset palette slots. */
export const DEFAULT_COLOR = 0xc7c2b8;
export const DEFAULT_ROUGHNESS = 0.86;
export const DEFAULT_METALNESS = 0;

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
