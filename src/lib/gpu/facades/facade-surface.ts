/** Grammar-neutral facade palette contract and derivative-filtered cladding patterns. */

import { float, floor, fract, hash, If, mix, positionGeometry, smoothstep, vec2 } from 'three/tsl';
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

/** Mean reflectance of unresolved cladding, including the area covered by joints. */
export const distantReflectance = {
	brick: 0.92,
	concrete: 0.955,
	plaster: 0.98,
	corrugated: 0.978,
	'steel-panel': 0.963
} as const satisfies Record<CladdingKind, number>;

/** Evaluates just the selected pattern. The caller supplies UV widths from uniform control flow. */
export function claddingFactor(
	metric: Node<'vec2'>,
	pixel: Node<'vec2'>,
	claddingIndex: Scalar,
	seed: Scalar
): Scalar {
	const { x: u, y: v } = metric;
	const { x: rateU, y: rateV } = pixel;
	const salt = hashSalt(seed);
	const matches = (kind: CladdingKind) => claddingIndex.equal(CLADDING_KINDS.indexOf(kind));
	const shade = float(1).toVar();
	If(matches('brick'), () => {
		shade.assign(brickPattern(u, v, rateU, rateV, salt));
	})
		.ElseIf(matches('corrugated'), () => {
			shade.assign(corrugatedPattern(u, v, rateU, rateV));
		})
		.ElseIf(matches('steel-panel'), () => {
			shade.assign(panelPattern(u, v, rateU, rateV, salt, STEEL_PANEL));
		})
		.Else(() => {
			const stain = stainVariation(salt).toVar();
			shade.assign(stain.mul(0.7).add(0.98));
			If(matches('concrete'), () => {
				shade.assign(panelPattern(u, v, rateU, rateV, salt, CONCRETE).add(stain));
			});
		});
	return shade;
}

// A continuous projection across corners needs only four hashes for low-contrast weathering.
function stainVariation(salt: Scalar): Scalar {
	const point = positionGeometry.xy.add(positionGeometry.z.mul(vec2(0.67, 0.81))).mul(0.32);
	const blend = smoothstep(0, 1, fract(point));
	const cell = floor(point).dot(vec2(1, 977)).add(salt);
	const lower = mix(hash(cell), hash(cell.add(1)), blend.x);
	const upper = mix(hash(cell.add(977)), hash(cell.add(978)), blend.x);
	return mix(lower, upper, blend.y).sub(0.5).mul(0.075);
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

/** Large-format industrial brick. */
const BRICK: SurfacePanelSpec = {
	width: 0.5,
	height: 0.17,
	joint: 0.021,
	contrast: 0.24,
	variation: 0.2
};

/** Running-bond masonry pattern in metric surface coordinates. */
export function brickPattern(
	u: Scalar,
	v: Scalar,
	rateU: Scalar,
	rateV: Scalar,
	salt: Scalar
): Scalar {
	const { width, height, joint, contrast, variation } = BRICK;
	const row = floor(v.div(height));
	const shifted = u.add(fract(row.mul(0.5)).mul(width));
	const brick = row
		.mul(977)
		.add(floor(shifted.div(width)))
		.add(salt);
	// Single bricks average out before they shrink to a pixel, or they shimmer in the distance.
	const blur = smoothstep(0.2, 0.7, rateV.div(height).max(rateU.div(width)));
	const face = mix(hash(brick), 0.5, blur)
		.mul(variation)
		.add(0.96 - variation / 2);
	const joints = seam(v, rateV, height, joint).max(seam(shifted, rateU, width, joint));
	return face.sub(joints.mul(contrast));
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
