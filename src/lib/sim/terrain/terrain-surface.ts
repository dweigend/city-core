/** Owns a private interleaved elevation raster and queries the triangles used for drawing. */

import { terrainField } from './terrain-field.ts';
import type { TerrainInputs } from './terrain-inputs.ts';

interface TerrainSample {
	/** Ground elevation in meters. */
	readonly height: number;
	/** Absolute rise per horizontal meter. */
	readonly grade: number;
	/** Water table in meters, or null when no water source is active. */
	readonly level: number | null;
}

export interface TerrainSurface {
	/** Effective unsigned seed, including ancestor and local variations. */
	readonly seed: number;
	/** Visible square side length in meters. */
	readonly size: number;
	/** Vertex pitch in meters. */
	readonly spacing: number;
	/** Even number of cells per axis including partial edge cells. */
	readonly cells: number;
	/** True when at least one raster vertex lies underwater. */
	readonly wet: boolean;
	/** Copies RG32F values for upload without exposing the cached storage. */
	pack(): Float32Array;
	/** Interpolates in world meters on the closed window, throwing RangeError outside it. */
	sample(x: number, z: number): TerrainSample;
}

/** Each vertex stores ground in R and water in G, both in meters. */
const layout = { stride: 2, water: 1 } as const;

/** Anchors a vertex at the origin and retains whole triangles across the crop boundary. */
export function buildSurface(inputs: TerrainInputs, seed: number): TerrainSurface {
	const { size, spacing, runoff, sea } = inputs;
	const radius = Math.ceil(size / 2 / spacing);
	const cells = radius * 2;
	const side = cells + 1;
	const elevations = new Float32Array(side * side * layout.stride);
	const waterEnabled = runoff > 0 || sea !== null;
	const wet = (inputs.relief > 0 || waterEnabled) && fillRaster(elevations, inputs, seed, side);
	const sample = (x: number, z: number): TerrainSample => {
		const column = gridCoordinate('x', x, size, spacing);
		const row = gridCoordinate('z', z, size, spacing);
		const i = Math.min(Math.floor(column), radius - 1);
		const j = Math.min(Math.floor(row), radius - 1);
		const corner = (j + radius) * side + (i + radius);
		// Subtract signed cell indices before adding the window origin to avoid crop-dependent rounding.
		return interpolate(elevations, corner, side, column - i, row - j, spacing, waterEnabled);
	};
	return Object.freeze({ seed, size, spacing, cells, wet, sample, pack: () => elevations.slice() });
}

/** Scans vertices in GPU texture order. Wetness uses the same rounded values as shading. */
function fillRaster(
	elevations: Float32Array,
	inputs: TerrainInputs,
	seed: number,
	side: number
): boolean {
	const evaluate = terrainField(inputs, seed);
	const radius = (side - 1) / 2;
	let wet = false;
	for (let vertex = 0; vertex < side * side; vertex++) {
		const x = ((vertex % side) - radius) * inputs.spacing;
		const z = (Math.floor(vertex / side) - radius) * inputs.spacing;
		const { height, level } = evaluate(x, z);
		const groundIndex = vertex * layout.stride;
		const waterIndex = groundIndex + layout.water;
		elevations[groundIndex] = height;
		elevations[waterIndex] = level;
		wet ||= elevations[waterIndex] > elevations[groundIndex];
	}
	return wet;
}

/** PlaneGeometry splits the square at u + v = 1. Reflect the second triangle about its apex. */
function interpolate(
	elevations: Float32Array,
	corner: number,
	side: number,
	u: number,
	v: number,
	spacing: number,
	waterEnabled: boolean
): TerrainSample {
	const reversed = u + v > 1;
	const origin = layout.stride * (reversed ? corner + side + 1 : corner);
	const step = reversed ? -layout.stride : layout.stride;
	const adjacentX = origin + step;
	const adjacentZ = origin + step * side;
	const weightX = reversed ? 1 - u : u;
	const weightZ = reversed ? 1 - v : v;
	const base = elevations[origin];
	const riseX = elevations[adjacentX] - base;
	const riseZ = elevations[adjacentZ] - base;
	const height = base + riseX * weightX + riseZ * weightZ;
	const grade = Math.hypot(riseX, riseZ) / spacing;
	if (!waterEnabled) return { height, grade, level: null };
	const stage = elevations[origin + layout.water];
	const level =
		stage +
		(elevations[adjacentX + layout.water] - stage) * weightX +
		(elevations[adjacentZ + layout.water] - stage) * weightZ;
	return { height, grade, level };
}

/** Converts one finite coordinate to an origin-relative lattice position. */
function gridCoordinate(axis: string, value: number, size: number, spacing: number): number {
	const extent = size / 2;
	if (!Number.isFinite(value) || Math.abs(value) > extent) {
		throw new RangeError(`${axis} must be in [${-extent}, ${extent}]`);
	}
	return value / spacing;
}
