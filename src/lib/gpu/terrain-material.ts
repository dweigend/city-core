/** Shades displaced triangles and draws anti-aliased contours without changing the tile mesh. */

import { cameraWorldMatrix, color, fwidth, mix, normalFlat, smoothstep, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';

type Scalar = Node<'float'>;
type Tint = Node<'vec3'>;

/** sRGB albedos, elevation transitions in meters and slope thresholds in 1 − normal.y. */
const land = {
	meadow: 0x4d846e,
	upland: 0xc8cb86,
	cliff: 0xb9a894,
	sand: 0xe4cf9c,
	highland: 42,
	cliffRange: [0.12, 0.48],
	bankHeight: 1.3,
	interval: 5,
	lineBrightness: 0.38
} as const;

/** World light direction and unitless ambient, diffuse and minimum illumination. */
const lighting = {
	direction: [-0.55, 0.72, -0.42],
	ambient: 0.53,
	diffuse: 0.58,
	minimum: 0.28
} as const;

/** sRGB colors, saturation depth in meters and foam footprint in meters per pixel and pixels. */
const water = {
	shallows: 0x55c5bb,
	deep: 0x175578,
	crest: 0xdbfff1,
	saturation: 5,
	minimumGradient: 0.06,
	foamPixels: 1.3
} as const;

/** Wire sRGB, nearest-line midpoint and derivative fade bands in intervals per pixel. */
const lines = {
	wire: 0x1c3135,
	midpoint: 0.5,
	plateau: [0.00001, 0.0001],
	distant: [0.32, 0.9]
} as const;

/** Blends sand by depth, rock by face slope and elevation contours by live opacity. */
export function groundTint(height: Scalar, depth: Scalar, wet: boolean, contours: Scalar): Tint {
	const normal = normalFlat.transformDirection(cameraWorldMatrix);
	const diffuse = normal.dot(vec3(...lighting.direction)).mul(lighting.diffuse);
	const light = diffuse.add(lighting.ambient).max(lighting.minimum);
	const altitude = smoothstep(0, land.highland, height);
	const grass = mix(color(land.meadow), color(land.upland), altitude);
	const slope = smoothstep(...land.cliffRange, normal.y.oneMinus());
	const stone = mix(grass, color(land.cliff), slope);
	const shore = wet ? smoothstep(-land.bankHeight, 0, depth) : 0;
	const albedo = mix(stone, color(land.sand), shore).mul(light);
	const ink = lineCoverage(height.div(land.interval)).mul(contours);
	return mix(albedo, albedo.mul(land.lineBrightness), ink);
}

/** Fades from foam to shallows to deep water using the interpolated vertical depth. */
export function waterTint(depth: Scalar): Tint {
	const blend = smoothstep(0, water.saturation, depth);
	const pool = mix(color(water.shallows), color(water.deep), blend);
	const foamSpan = fwidth(depth).max(water.minimumGradient).mul(water.foamPixels);
	return mix(color(water.crest), pool, smoothstep(0, foamSpan, depth));
}

/** Applies the live wire overlay along cell edges and the u + v diagonal of each plane. */
export function wireTint(tint: Tint, address: Node<'vec2'>, opacity: Scalar): Tint {
	const borders = lineCoverage(address.x).max(lineCoverage(address.y));
	const diagonal = lineCoverage(address.x.add(address.y));
	return mix(tint, color(lines.wire), borders.max(diagonal).mul(opacity));
}

/** Rejects flat regions on a contour and unresolved intervals near the horizon. */
function lineCoverage(value: Scalar): Scalar {
	const rate = fwidth(value);
	const distance = value.add(lines.midpoint).fract().sub(lines.midpoint).abs();
	const stroke = smoothstep(0, rate.max(lines.plateau[0]), distance).oneMinus();
	const slope = smoothstep(...lines.plateau, rate);
	return stroke.mul(slope).mul(smoothstep(...lines.distant, rate).oneMinus());
}
