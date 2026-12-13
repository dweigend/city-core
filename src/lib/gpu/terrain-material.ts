/** Imhof relief light, land cover and live cartographic overlays for both terrain layouts. */

import {
	color,
	fwidth,
	mix,
	mx_cell_noise_float,
	mx_noise_float,
	positionWorld,
	smoothstep,
	vec2,
	vec3
} from 'three/tsl';
import type { Node } from 'three/webgpu';

type Scalar = Node<'float'>;
type Tint = Node<'vec3'>;

/** sRGB albedos. Height, gravel reach and patch size in meters. Slope ranges use 1 − normal.y. */
const land = {
	meadow: 0x8eaa67,
	farmland: 0xada968,
	forest: 0x395b40,
	rock: 0x938a79,
	gravel: 0xc9bf9e,
	terrace: 32,
	bank: 1.15,
	treeClearance: 5,
	woodland: [0.004, 0.05], // roughly 5–18 degrees
	outcrop: [0.17, 0.32], // roughly 34–47 degrees
	patch: 180,
	field: [58, 28],
	fieldAngle: 0.41, // radians
	fieldContrast: 0.27,
	fieldWarp: 16,
	meadowContrast: 0.16,
	riparian: [0.026, 0.09], // uneven tree belts on steep, low banks
	riverShade: 0.72,
	woodlot: 49,
	canopy: 4,
	edgeVariation: 0.042, // local perturbation of the woodland slope threshold
	dapple: 0.36,
	filter: [0.35, 1], // canopy widths per pixel
	variation: 0.06
} as const;

/** Unit northwest vector at 45 degrees elevation, sRGB tints and illumination factors. */
const light = {
	direction: [-0.5, Math.SQRT1_2, -0.5],
	shadow: 0x7183b1,
	sun: 0xfff3d9,
	ambient: 0.22,
	diffuse: 0.95,
	slopeShade: 0.25
} as const;

/** Water colors in sRGB and saturation depths in meters. */
const water = {
	shallows: 0x4f7d72,
	channel: 0x2f4f4b,
	deep: 0x1e3a52,
	midDepth: 2.4,
	deepDepth: 9,
	riffle: [1.4, 3.8],
	variation: 0.21
} as const;

/** Elevation intervals in meters, sRGB ink and anti-aliasing bands in intervals per pixel. */
const midpoint = 0.5;
const lines = {
	major: 25,
	minor: 5,
	ink: 0x7a5a3a,
	wire: 0x1c3135,
	plateau: [0.00001, 0.0001],
	distant: [0.32, 0.9],
	minorFade: [0.045, 0.16],
	minorOpacity: 0.6
} as const;

/** Builds the shared material graph once. Contour opacity remains a live uniform. */
export function groundTint(
	height: Scalar,
	depth: Scalar,
	wet: boolean,
	contours: Scalar,
	normal: Tint
): Tint {
	const slope = normal.y.oneMinus();
	const cover = landCover(slope, depth, wet);
	const patch = mx_noise_float(positionWorld.xz.div(land.patch), land.variation, 1);
	const albedo = cover.mul(patch).mul(illumination(normal, slope));
	const major = lineCoverage(height.div(lines.major));
	const minor = height.div(lines.minor);
	const fade = smoothstep(...lines.minorFade, fwidth(minor)).oneMinus();
	const detail = lineCoverage(minor).mul(fade).mul(lines.minorOpacity);
	return mix(albedo, color(lines.ink), major.max(detail).mul(contours));
}

/** Colors the river and deeper backwater by interpolated depth without an opaque shore stroke. */
export function waterTint(depth: Scalar): Tint {
	const shallows = smoothstep(0, water.midDepth, depth);
	const channel = mix(color(water.shallows), color(water.channel), shallows);
	const pool = mix(channel, color(water.deep), smoothstep(water.midDepth, water.deepDepth, depth));
	const ripple = positionWorld.xz.div(vec2(...water.riffle));
	const resolved = smoothstep(...land.filter, fwidth(ripple).length()).oneMinus();
	return pool.mul(mx_noise_float(ripple, water.variation).mul(resolved).add(1));
}

/** Applies the live wire overlay along cell edges and the u + v diagonal of each plane. */
export function wireTint(tint: Tint, address: Node<'vec2'>, opacity: Scalar): Tint {
	const borders = lineCoverage(address.x).max(lineCoverage(address.y));
	const diagonal = lineCoverage(address.x.add(address.y));
	return mix(tint, color(lines.wire), borders.max(diagonal).mul(opacity));
}

/** Distinguishes alluvium from cultivated uplands by clearance above the local water table. */
function landCover(slope: Scalar, depth: Scalar, wet: boolean): Tint {
	const upland = wet ? smoothstep(0, land.terrace, depth.negate()) : 0;
	const crops = mix(color(land.meadow), color(land.farmland), upland);
	const canopy = positionWorld.xz.div(land.canopy);
	const resolved = smoothstep(...land.filter, fwidth(canopy).length()).oneMinus();
	const leaves = mx_noise_float(canopy).mul(resolved);
	const woodlot = mx_noise_float(positionWorld.xz.div(land.woodlot));
	const variation = woodlot.add(leaves);
	const fields = crops.mul(fieldTone()).mul(variation.mul(land.meadowContrast).add(1));
	const hillside = slope.add(variation.mul(land.edgeVariation));
	const forest = color(land.forest).mul(variation.mul(land.dapple).add(1));
	const treeline = wet ? smoothstep(land.bank, land.treeClearance, depth.negate()) : 1;
	const riverbank = smoothstep(...land.riparian, hillside).mul(land.riverShade);
	const density = mix(riverbank, smoothstep(...land.woodland, hillside), treeline);
	const trees = mix(fields, forest, density);
	const stone = mix(trees, color(land.rock), smoothstep(...land.outcrop, hillside));
	if (!wet) return stone;
	return mix(stone, color(land.gravel), smoothstep(-land.bank, 0, depth));
}

/** Varies crops in world space with a shared field bearing across tile boundaries. */
function fieldTone(): Scalar {
	const cosine = Math.cos(land.fieldAngle);
	const sine = Math.sin(land.fieldAngle);
	const along = positionWorld.xz.dot(vec2(cosine, sine));
	const across = positionWorld.xz.dot(vec2(-sine, cosine));
	const shift = mx_noise_float(positionWorld.xz.div(land.patch), land.fieldWarp);
	const plot = vec2(along.add(shift), across.sub(shift)).div(vec2(...land.field));
	return mx_cell_noise_float(plot).sub(midpoint).mul(land.fieldContrast).add(1);
}

/** Cool skylight remains on slopes facing away from the warm directional source. */
function illumination(normal: Tint, slope: Scalar): Tint {
	const lambert = normal.dot(vec3(...light.direction)).max(0);
	const tint = mix(color(light.shadow), color(light.sun), lambert);
	const intensity = lambert.mul(light.diffuse).add(light.ambient);
	return tint.mul(intensity).mul(slope.mul(light.slopeShade).oneMinus());
}

/** Rejects flat regions on a contour and unresolved intervals near the horizon. */
function lineCoverage(value: Scalar): Scalar {
	const rate = fwidth(value);
	const distance = value.add(midpoint).fract().sub(midpoint).abs();
	const stroke = smoothstep(0, rate.max(lines.plateau[0]), distance).oneMinus();
	const slope = smoothstep(...lines.plateau, rate);
	return stroke.mul(slope).mul(smoothstep(...lines.distant, rate).oneMinus());
}
