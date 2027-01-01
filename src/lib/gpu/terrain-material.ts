/** Colors both terrain layouts, then shades them as a relief map. Contour and wire opacity are live. */

import { color, fwidth, mix, smoothstep, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { PavingMaterial } from './paving-material.ts';

type Scalar = Node<'float'>;
type Tint = Node<'vec3'>;

/** sRGB palette, elevations in meters and cliff transition in 1 − normal.y. */
const land = {
	meadow: 0x609d80,
	upland: 0xc8be83,
	cliff: 0xa69f90,
	gravel: 0xe6d4ad,
	highland: 48,
	bank: 1.5,
	outcrop: [0.12, 0.34]
} as const;

/** Northwest light at 45 degrees with cool ambient and warm direct illumination. */
const light = {
	direction: [-0.5, Math.SQRT1_2, -0.5],
	shadow: 0xb0c4e0,
	sun: 0xfff5df,
	ambient: 0.48,
	diffuse: 0.85
} as const;

/** Water colors in sRGB and saturation depth in meters. */
const water = { shallows: 0x63c1bb, deep: 0x235a80, saturation: 4 } as const;

/** Fade band in lines per pixel, shared by minor contours and the grid's parcel lines. */
export const minorFade = [0.09, 0.28] as const;

/** Intervals in meters, index width in pixels and fade bands in intervals per pixel. */
const lines = {
	midpoint: 0.5,
	major: 25,
	minor: 5,
	indexWidth: 1.55,
	minorOpacity: 0.76,
	ink: 0x302d28,
	wire: 0x1c3135,
	plateau: [0.00001, 0.0001],
	distant: [0.32, 0.8]
} as const;

/** Shades the surface color with the fixed northwest light, then draws contours and streets on it. */
export function groundTint(
	height: Scalar,
	depth: Scalar,
	waterEnabled: boolean,
	contours: Scalar,
	normal: Tint,
	paving?: PavingMaterial
): Tint {
	const surface = terrainSurfaceColor(height, depth, waterEnabled, normal);
	const relief = surface.mul(illumination(normal));
	const major = lineCoverage(height.div(lines.major), lines.indexWidth);
	const minor = lineCoverage(height.div(lines.minor), 1, minorFade);
	const ink = major.max(minor.mul(lines.minorOpacity)).mul(contours);
	const terrain = mix(relief, color(lines.ink), ink);
	return paving ? paving.ground(terrain) : terrain;
}

/** Unlit ground color by slope, shore and the height above the local water table, where present. */
function terrainSurfaceColor(
	height: Scalar,
	depth: Scalar,
	waterEnabled: boolean,
	normal: Tint
): Tint {
	const altitude = smoothstep(0, land.highland, waterEnabled ? depth.negate() : height);
	const grass = mix(color(land.meadow), color(land.upland), altitude);
	const slope = smoothstep(...land.outcrop, normal.y.oneMinus());
	const stone = mix(grass, color(land.cliff), slope);
	const shore = waterEnabled ? smoothstep(-land.bank, 0, depth) : 0;
	return mix(stone, color(land.gravel), shore);
}

/** Blends shallow banks into the channel using interpolated water depth. */
export function waterTint(depth: Scalar): Tint {
	return mix(color(water.shallows), color(water.deep), smoothstep(0, water.saturation, depth));
}

/** Applies the live wire overlay along cell edges and the u + v diagonal of each plane. */
export function wireTint(tint: Tint, address: Node<'vec2'>, opacity: Scalar): Tint {
	const borders = lineCoverage(address.x).max(lineCoverage(address.y));
	const diagonal = lineCoverage(address.x.add(address.y));
	return mix(tint, color(lines.wire), borders.max(diagonal).mul(opacity));
}

/** Cool skylight keeps slopes facing away from the sun legible. */
function illumination(normal: Tint): Tint {
	const sun = normal.dot(vec3(...light.direction)).max(0);
	const tint = mix(color(light.shadow), color(light.sun), sun);
	return tint.mul(sun.mul(light.diffuse).add(light.ambient));
}

/** Rejects flat regions on a contour and fades strokes before neighboring lines merge. */
function lineCoverage(
	value: Scalar,
	width = 1,
	fade: readonly [number, number] = lines.distant
): Scalar {
	const rate = fwidth(value);
	const distance = value.add(lines.midpoint).fract().sub(lines.midpoint).abs();
	const span = rate.max(lines.plateau[0]).mul(width);
	const stroke = smoothstep(0, span, distance).oneMinus();
	return stroke.mul(smoothstep(...lines.plateau, rate)).mul(smoothstep(...fade, rate).oneMinus());
}
