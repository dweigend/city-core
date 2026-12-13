/** Owns a private interleaved elevation raster and queries the triangles used for drawing. */

import { type ChannelSite, type TerrainField, terrainField } from './terrain-field.ts';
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

interface SurfaceCache {
	/** Effective seed for the prepared landscape. */
	readonly seed: number;
	/** Reuses the current snapshot while the effective phase stays fixed. */
	readonly atStep: (step: number) => TerrainSurface;
}

interface MovingVertex {
	/** Ground slot in the packed raster. */
	readonly index: number;
	/** Fixed channel cross section for this vertex. */
	readonly site: ChannelSite;
}

/** Each vertex stores ground in R and water in G, both in meters. */
const layout = { stride: 2, water: 1 } as const;

/** Prepares the static valley once and replaces only the reachable channel on a phase change. */
export function surfaceCache(inputs: TerrainInputs, seed: number): SurfaceCache {
	const cells = 2 * Math.ceil(inputs.size / 2 / inputs.spacing);
	const side = cells + 1;
	const field = terrainField(inputs, seed);
	const moving: MovingVertex[] = [];
	let elevations = new Float32Array(side * side * layout.stride);
	const flat = !inputs.relief && !inputs.runoff && inputs.sea === null;
	const fixedWet = !flat && fillRaster(elevations, inputs.spacing, side, field, moving);
	let surface: TerrainSurface | undefined;
	let phase = 0;
	function atStep(step: number): TerrainSurface {
		const shift = moving.length ? field.shift(step) : 0;
		if (surface && phase === shift) return surface;
		// Previous snapshots retain their arrays. Every moving vertex is overwritten from fixed data.
		if (surface) elevations = elevations.slice();
		let wet = fixedWet;
		for (const { index, site } of moving) {
			elevations[index] = field.migrate(site, shift);
			wet ||= elevations[index + layout.water] > elevations[index];
		}
		surface = buildSurface(inputs, seed, cells, elevations, wet);
		phase = shift;
		return surface;
	}
	return { seed, atStep } as const;
}

/** Anchors a vertex at the origin and retains whole triangles across the crop boundary. */
function buildSurface(
	inputs: TerrainInputs,
	seed: number,
	cells: number,
	elevations: Float32Array,
	wet: boolean
): TerrainSurface {
	const { size, spacing, runoff, sea } = inputs;
	const radius = cells / 2;
	const side = cells + 1;
	const waterEnabled = runoff > 0 || sea !== null;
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
	spacing: number,
	side: number,
	field: TerrainField,
	moving: MovingVertex[]
): boolean {
	const { evaluate } = field;
	const radius = (side - 1) / 2;
	let wet = false;
	for (let vertex = 0; vertex < side * side; vertex++) {
		const x = ((vertex % side) - radius) * spacing;
		const z = (Math.floor(vertex / side) - radius) * spacing;
		const { height, level, site } = evaluate(x, z);
		const groundIndex = vertex * layout.stride;
		const waterIndex = groundIndex + layout.water;
		elevations[groundIndex] = height;
		elevations[waterIndex] = level;
		if (site) moving.push({ index: groundIndex, site });
		else wet ||= elevations[waterIndex] > elevations[groundIndex];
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
