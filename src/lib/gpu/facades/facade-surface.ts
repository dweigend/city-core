/** Grammar-neutral, derivative-filtered cladding patterns in metric surface coordinates. */

import { float, floor, fract, hash, If, mix, positionGeometry, smoothstep, vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { CLADDING_KINDS, type CladdingKind } from '../../sim/grammars/facade/facade-appearance.ts';

type Scalar = Node<'float'>;
type Vec2 = Node<'vec2'>;

/** Unit size and joint width in meters, joint darkness and tone variation between units. */
interface UnitSpec {
	readonly width: number;
	readonly height: number;
	readonly joint: number;
	readonly contrast: number;
	readonly variation: number;
}

/** Large-format industrial brick. */
const BRICK: UnitSpec = { width: 0.5, height: 0.17, joint: 0.021, contrast: 0.24, variation: 0.2 };
const CONCRETE: UnitSpec = {
	width: 2.4,
	height: 1.2,
	joint: 0.028,
	contrast: 0.16,
	variation: 0.08
};
const STEEL_PANEL: UnitSpec = {
	width: 3.6,
	height: 1.1,
	joint: 0.04,
	contrast: 0.2,
	variation: 0.06
};
/** Width in meters of the horizontal joints between stacked panels. */
const PANEL_BED_JOINT = 0.028;

/** Mean reflectance of unresolved cladding, including the area covered by joints. */
export const distantReflectance = {
	brick: 0.92,
	concrete: 0.955,
	plaster: 0.98,
	corrugated: 0.978,
	'steel-panel': 0.963
} as const satisfies Record<CladdingKind, number>;

/** Positive integer offset for the detail seed, including placement tone offsets. */
export function hashSalt(seed: Scalar): Scalar {
	return seed.mul(1013).add(100_000);
}

/** Antialiased mask of a joint of the given width at each multiple of pitch. */
export function seam(coord: Scalar, rate: Scalar, pitch: number, width: number): Scalar {
	const distance = fract(coord.div(pitch).add(0.5)).sub(0.5).abs().mul(pitch);
	const half = float(width * 0.5);
	const line = smoothstep(half.sub(rate), half.add(rate).max(0.0001), distance).oneMinus();
	return mix(line, width / pitch, smoothstep(pitch * 0.2, pitch * 0.45, rate));
}

/** Exact pixel coverage of the interval `[start, start + width]` repeated at every whole number. */
export function periodicCover(
	position: Scalar,
	rate: Scalar,
	start: Scalar,
	width: Scalar
): Scalar {
	const pixel = rate.max(1e-3).toVar();
	const half = pixel.mul(0.5);
	const covered = (at: Scalar) => at.floor().mul(width).add(at.fract().sub(start).clamp(0, width));
	const area = covered(position.add(half)).sub(covered(position.sub(half)));
	return area.div(pixel).clamp();
}

/** Ground darkening over the lowest 1.5 m of the local mesh. */
export function groundShade(): Scalar {
	return mix(0.85, 1, smoothstep(0, 1.5, positionGeometry.y));
}

/** Evaluates just the selected pattern. The caller supplies UV widths from uniform control flow. */
export function claddingFactor(metric: Vec2, pixel: Vec2, cladding: Scalar, seed: Scalar): Scalar {
	const salt = hashSalt(seed);
	const matches = (kind: CladdingKind) => cladding.equal(CLADDING_KINDS.indexOf(kind));
	const shade = float(1).toVar();
	const brick = () => void shade.assign(brickPattern(metric, pixel, salt));
	const corrugated = () => void shade.assign(corrugatedPattern(metric, pixel));
	const steel = () => void shade.assign(panelPattern(metric, pixel, salt, STEEL_PANEL));
	const mineral = () => {
		const stain = stainVariation(salt).toVar();
		const concrete = () => panelPattern(metric, pixel, salt, CONCRETE).add(stain);
		shade.assign(stain.mul(0.7).add(0.98));
		If(matches('concrete'), () => void shade.assign(concrete()));
	};
	If(matches('brick'), brick)
		.ElseIf(matches('corrugated'), corrugated)
		.ElseIf(matches('steel-panel'), steel)
		.Else(mineral);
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

function corrugatedPattern(metric: Vec2, pixel: Vec2): Scalar {
	const flutes = metric.x.mul((Math.PI * 2) / 0.34).cos();
	const resolved = smoothstep(0.06, 0.16, pixel.x).oneMinus();
	const laps = seam(metric.y, pixel.y, 5.5, 0.05).mul(-0.22).add(1);
	return flutes.mul(resolved).mul(0.13).add(0.98).mul(laps);
}

/** Running-bond masonry. */
function brickPattern(metric: Vec2, pixel: Vec2, salt: Scalar): Scalar {
	const { width, height, joint, contrast, variation } = BRICK;
	const row = floor(metric.y.div(height));
	const shifted = metric.x.add(fract(row.mul(0.5)).mul(width));
	const column = floor(shifted.div(width));
	const tone = hash(row.mul(977).add(column).add(salt));
	// Single bricks average out before they shrink to a pixel, or they shimmer in the distance.
	const blur = smoothstep(0.2, 0.7, pixel.y.div(height).max(pixel.x.div(width)));
	const face = mix(tone, 0.5, blur).mul(variation);
	const joints = seam(metric.y, pixel.y, height, joint).max(seam(shifted, pixel.x, width, joint));
	return face.add(0.96 - variation / 2).sub(joints.mul(contrast));
}

/** Rectangular formwork or panel grid. */
function panelPattern(metric: Vec2, pixel: Vec2, salt: Scalar, panel: UnitSpec): Scalar {
	const { width, height, joint, contrast, variation } = panel;
	const column = floor(metric.x.div(width));
	const row = floor(metric.y.div(height));
	const tone = hash(column.mul(53).add(row).add(salt));
	const upright = seam(metric.x, pixel.x, width, joint);
	const joints = upright.max(seam(metric.y, pixel.y, height, PANEL_BED_JOINT));
	const face = tone.mul(variation).add(1 - variation);
	return face.sub(joints.mul(contrast));
}
