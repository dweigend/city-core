/** Shading attributes of one analytic hit: cast concrete, recessed panes, sky and sun visibility. */

import { float, hash, mix, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import type { DataArrayTexture } from 'three/webgpu';
import { type CellPoint, cellPoint, openingDistance } from './analytic-fields.ts';
import type { AnalyticInputs, FaceChart, Pair, Scalar, Vector } from './analytic-inputs.ts';
import type { ReliefHit } from './analytic-march.ts';

/** Values that the lighting of the shared Lambert model consumes. */
export interface ReliefSurface {
	readonly albedo: Vector;
	/** Outgoing linear radiance of a pane, black on concrete. */
	readonly emission: Vector;
	/** Sky visibility derived from the relief depth. */
	readonly sky: Scalar;
	/** Share of the sun that passes the reveal and the slab above. */
	readonly sun: Scalar;
}

/** Texels per repeat of the finish array, for the explicit mip level. */
const FINISH_TEXELS = 256;
/** Depth tolerance in meters of a hit on the back plane of a recess. */
const BACK_PLANE = 0.02;
/** Slab spacing above which a face is the roof. */
const ROOF_SPACING = 1000;
/** Distance between mullions and their half width, in meters. */
const MULLION = { spacing: 1.2, half: 0.03 } as const;
const BAR = vec3(0.043, 0.034, 0.025);
const DECK = vec3(0.24, 0.224, 0.19);

/** Shades one hit with a single finish sample and no further field evaluation. */
export function reliefSurface(
	inputs: AnalyticInputs,
	chart: FaceChart,
	hit: ReliefHit,
	finish: DataArrayTexture
): ReliefSurface {
	const { opening } = chart.record;
	const { point } = hit;
	const cell = cellPoint(inputs, chart.record, point.xy);
	const mouth = openingDistance(inputs, cell, point.z).toVar();
	const isRoof = opening.w.greaterThan(ROOF_SPACING).toVar();
	const isBack = point.z.greaterThan(opening.z.sub(BACK_PLANE)).toVar();
	const inset = mouth.add(inputs.slabs.w).negate().toVar();
	const isPane = isBack.and(isRoof.not()).and(inset.greaterThan(0)).toVar();
	const concrete = concreteColor(inputs, hit, finish).mul(cell.height.lessThan(0).select(0.92, 1));
	const mineral = isBack.and(isRoof).select(DECK, concrete);
	const openness = point.z.div(cell.half.x.min(cell.half.y));
	const pane = paneColor(inputs, chart, hit, cell);
	const frame = smoothstep(0.05, hit.pixel.add(0.05), inset).oneMinus();
	return {
		albedo: isPane.select(vec3(0), mineral),
		emission: isPane.select(mix(pane, BAR, frame), vec3(0)),
		sky: openness.mul(openness).mul(0.8).add(1).inverseSqrt(),
		sun: sunVisibility(inputs, chart, hit, cell)
	};
}

function concreteColor(
	{ finish: layer, optics }: AnalyticInputs,
	{ point, normal, pixel }: ReliefHit,
	finish: DataArrayTexture
): Vector {
	const facing = normal.abs();
	const isJamb = facing.x.greaterThan(0.7);
	const isSoffit = facing.y.greaterThan(0.7);
	const chart: Pair = vec2(isJamb.select(point.z, point.x), isSoffit.select(point.z, point.y)).mul(
		layer.yz
	);
	const level = pixel.mul(layer.y.max(layer.z)).mul(FINISH_TEXELS).log2().max(0);
	const grain = texture(finish, chart).depth(layer.x.toInt()).level(level).r;
	const cast = mix(vec3(0.47, 0.49, 0.5), vec3(0.59, 0.52, 0.41), optics.x);
	return cast.mul(
		grain
			.sub(128 / 255)
			.mul(layer.w)
			.add(1)
	);
}

/**
 * Projects the hit along the sun onto the lip of its opening and onto the slab front. Both tests
 * are closed forms, so the relief shades itself without a second march.
 */
function sunVisibility(
	inputs: AnalyticInputs,
	{ sun, record }: FaceChart,
	{ point, pixel }: ReliefHit,
	cell: CellPoint
): Scalar {
	const { rounding, slabs } = inputs;
	const lip = rounding.y.mul(0.5);
	const drift = sun.xy.div(sun.z.max(0.05)).toVar();
	const blur = point.z.mul(0.025).add(pixel).add(0.01).toVar();
	const lifted = cell.at.add(drift.mul(point.z.sub(lip).max(0)));
	const mouth = openingDistance(inputs, { at: lifted, half: cell.half }, lip);
	const reveal = smoothstep(blur.negate(), blur, mouth).mul(smoothstep(lip, rounding.y, point.z));
	const spacing = record.opening.w;
	const soffit = cell.height.div(spacing).floor().add(1).mul(spacing).sub(slabs.x);
	const crossing = cell.height.add(drift.y.mul(point.z.sub(slabs.y).max(0)));
	const slab = smoothstep(blur.negate(), blur, crossing.sub(soffit));
	const isBelow = cell.height.lessThan(soffit).and(point.z.greaterThan(slabs.y)).toFloat();
	const facing = smoothstep(0, 0.08, sun.z);
	return reveal.oneMinus().mul(slab.mul(isBelow).oneMinus()).mul(facing);
}

/** Reflected horizon over dark rooms, with lit cells and bright panes as in `brutalist-glass.ts`. */
function paneColor(
	{ optics }: AnalyticInputs,
	{ record }: FaceChart,
	{ direction, pixel }: ReliefHit,
	{ at, half, address, height }: CellPoint
): Vector {
	const grazing = direction.z.oneMinus();
	const squared = grazing.mul(grazing);
	const fresnel = squared.mul(squared).mul(grazing).mul(0.96).add(0.04).toVar();
	const horizon = direction.y.mul(3.2).add(0.48).clamp().toVar();
	const lights = half.x.mul(2).div(MULLION.spacing).round().max(1).toVar();
	const light = at.x.div(half.x.mul(2)).mul(lights).add(lights.mul(0.5)).toVar();
	const storey = height.div(record.opening.w).toVar();
	const place = vec2(light.floor().add(address.x.mul(16)), storey.floor());
	const roll = hash(place.dot(vec2(1, 521)).add(record.bounds.w)).toVar();
	const daylight = roll.lessThan(0.42).toFloat().mul(optics.z).toVar();
	const lit = optics.y.greaterThan(roll.mul(37).fract()).toFloat();
	const shade = storey.fract().mul(0.4).add(0.45);
	const room = vec3(0.025, 0.026, 0.025)
		.add(vec3(0.092, 0.041, 0.017).mul(lit))
		.mul(shade);
	const reflected = mix(vec3(0.063, 0.073, 0.08), vec3(0.26, 0.3, 0.35), horizon);
	const sky = mix(vec3(0.2, 0.23, 0.25), vec3(0.44, 0.52, 0.6), horizon);
	const mirror = mix(fresnel, fresnel.mul(0.3).add(0.7), daylight);
	const edge = float(0.5).sub(light.fract().sub(0.5).abs()).mul(half.x.mul(2).div(lights));
	const bar = smoothstep(MULLION.half, pixel.add(MULLION.half), edge).oneMinus();
	return mix(mix(room, mix(reflected, sky, daylight), mirror), BAR, bar);
}
