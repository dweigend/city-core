/** Grammar-neutral facade palette contract and derivative-filtered cladding patterns. */

import {
	float,
	floor,
	fract,
	fwidth,
	hash,
	mix,
	mx_noise_float,
	positionGeometry,
	smoothstep
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { CLADDING_KINDS, type CladdingKind } from '../../sim/grammars/facade/facade-appearance.ts';

type Scalar = Node<'float'>;

/** Named surface colors as sRGB hex integers. */
export interface SurfacePalette {
	readonly wall: number;
	readonly plinth: number;
	readonly trim: number;
	readonly roof: number;
	readonly metal: number;
	readonly accent: number;
	readonly pipe: number;
	readonly infill: number;
	readonly glass: number;
	readonly frame: number;
}

/** Panel joint dimensions and tone contrast for rectangular cladding patterns. */
export interface SurfacePanelSpec {
	readonly width: number;
	readonly height: number;
	readonly joint: number;
	readonly contrast: number;
	readonly variation: number;
}

/** Positive integer offset for the detail seed, including placement tone offsets. */
export function hashSalt(seed: Scalar): Scalar {
	return seed.mul(1013).add(100_000);
}

/** Antialiased mask of a joint of the given width at each multiple of pitch. */
export function seam(coord: Scalar, rate: Scalar, pitch: number, width: number): Scalar {
	const distance = fract(coord.div(pitch).add(0.5)).sub(0.5).abs().mul(pitch);
	const halfWidth = float(width * 0.5);
	const line = smoothstep(
		halfWidth.sub(rate),
		halfWidth.add(rate).max(0.0001),
		distance
	).oneMinus();
	return mix(line, width / pitch, smoothstep(pitch * 0.2, pitch * 0.45, rate));
}

/** Ground darkening over the lowest 1.5 m of the local mesh. */
export function groundShade(): Scalar {
	return mix(0.85, 1, smoothstep(0, 1.5, positionGeometry.y));
}

/**
 * Selects brick, concrete, plaster, corrugated or steel-panel shading by cladding index.
 * Call in uniform fragment flow so metric UV derivatives are valid across role boundaries.
 */
export function claddingFactor(u: Scalar, v: Scalar, claddingIndex: Scalar, seed: Scalar): Scalar {
	const rateU = fwidth(u).toVar();
	const rateV = fwidth(v).toVar();
	const salt = hashSalt(seed);
	const stain = mx_noise_float(positionGeometry.mul(0.32)).mul(0.06);
	const patterns: Record<CladdingKind, Scalar> = {
		brick: brickPattern(u, v, rateU, rateV, salt),
		concrete: panelPattern(u, v, rateU, rateV, salt, CONCRETE).add(stain),
		plaster: stain.mul(0.7).add(0.98),
		corrugated: corrugatedPattern(u, v, rateU, rateV),
		'steel-panel': panelPattern(u, v, rateU, rateV, salt, STEEL_PANEL)
	};
	return CLADDING_KINDS.map((kind) => patterns[kind]).reduceRight((fallback, pattern, index) =>
		claddingIndex.lessThan(index + 0.5).select(pattern, fallback)
	);
}

function corrugatedPattern(u: Scalar, v: Scalar, rateU: Scalar, rateV: Scalar): Scalar {
	const flutes = u.mul((Math.PI * 2) / 0.34).cos();
	const fluteFade = smoothstep(0.06, 0.16, rateU).oneMinus();
	return flutes
		.mul(fluteFade)
		.mul(0.13)
		.add(0.98)
		.mul(seam(v, rateV, 5.5, 0.05).mul(-0.22).add(1));
}

const CONCRETE: SurfacePanelSpec = {
	width: 2.4,
	height: 1.2,
	joint: 0.028,
	contrast: 0.16,
	variation: 0.08
};
const STEEL_PANEL: SurfacePanelSpec = {
	width: 3.6,
	height: 1.1,
	joint: 0.04,
	contrast: 0.2,
	variation: 0.06
};

/** Running-bond masonry pattern in metric surface coordinates. */
export function brickPattern(
	u: Scalar,
	v: Scalar,
	rateU: Scalar,
	rateV: Scalar,
	salt: Scalar
): Scalar {
	const row = floor(v.div(0.28));
	const shifted = u.add(fract(row.mul(0.5)).mul(0.84));
	const brick = row
		.mul(977)
		.add(floor(shifted.div(0.84)))
		.add(salt);
	const joint = seam(v, rateV, 0.28, 0.035).max(seam(shifted, rateU, 0.84, 0.035));
	return mix(hash(brick).mul(0.2).add(0.86), 0.72, joint);
}

/** Rectangular formwork or panel grid pattern in metric surface coordinates. */
export function panelPattern(
	u: Scalar,
	v: Scalar,
	rateU: Scalar,
	rateV: Scalar,
	salt: Scalar,
	pattern: SurfacePanelSpec
): Scalar {
	const { width, height, joint, contrast, variation } = pattern;
	const panel = floor(u.div(width))
		.mul(53)
		.add(floor(v.div(height)))
		.add(salt);
	const joints = seam(u, rateU, width, joint).max(seam(v, rateV, height, 0.028));
	return hash(panel)
		.mul(variation)
		.add(1 - variation)
		.sub(joints.mul(contrast));
}
