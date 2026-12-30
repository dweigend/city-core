/** Packed springs that deck planting bends on and the wind simulation moves. */

import { packRows } from './pack-rows.ts';

/** Floats per body in `ElasticBodies.data`. */
export const ELASTIC_BODY_STRIDE = 8;

/** Damped cantilevers, one per grass, cushion and shrub trunk. */
export interface ElasticBodies {
	readonly count: number;
	/**
	 * Per body: world x and z in meters, natural frequency in rad/s, damping ratio, wind compliance,
	 * largest tip deflection in meters, phase in [0, 1] and zero.
	 */
	readonly data: Float32Array;
}

/** Properties of one cantilever before packing. */
export interface ElasticBody {
	readonly x: number;
	readonly z: number;
	readonly frequency: number;
	readonly damping: number;
	readonly compliance: number;
	readonly maxBend: number;
	readonly phase: number;
}

/** Packs cantilevers in order. */
export function packElasticBodies(bodies: readonly ElasticBody[]): ElasticBodies {
	return { count: bodies.length, data: packRows(bodies, ELASTIC_BODY_STRIDE, bodyRow) };
}

function bodyRow({ x, z, frequency, damping, ...load }: ElasticBody): number[] {
	return [x, z, frequency, damping, load.compliance, load.maxBend, load.phase];
}
