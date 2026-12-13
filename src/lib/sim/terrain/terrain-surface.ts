/** Owns a private interleaved elevation raster and queries the triangles used for drawing. */

import { type TerrainField, terrainField } from './terrain-field.ts';
import type { TerrainInputs } from './terrain-inputs.ts';
import { layout, raster } from './terrain-raster.ts';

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
	/** World identity is stable across phase changes, including outside the finite crop. */
	readonly field: TerrainField;
	/** Absolute river shift in meters at this snapshot. */
	readonly phase: number;
	/** A river or sea can contribute water beyond an entirely dry crop. */
	readonly waterEnabled: boolean;
	/** Visible ground or water elevation in meters on the continuous world field. */
	topAt(x: number, z: number): number;
	/** Fills a square RG32F tile from integer lattice indices at the given pitch in meters.
	 * Returns a phase updater for the caller's buffer only where migration is possible. */
	fillTile(
		column: number,
		row: number,
		spacing: number,
		cells: number,
		target: Float32Array
	): ((phase: number) => void) | undefined;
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

/** Prepares the static valley once and replaces only the reachable channel on a phase change. */
export function surfaceCache(inputs: TerrainInputs, seed: number): SurfaceCache {
	const cells = 2 * Math.ceil(inputs.size / 2 / inputs.spacing);
	const side = cells + 1;
	const field = Object.freeze(terrainField(inputs, seed));
	let elevations = new Float32Array(side * side * layout.stride);
	const flat = !inputs.relief && !inputs.runoff && inputs.sea === null;
	const grid = flat
		? undefined
		: raster(field, -cells / 2, -cells / 2, inputs.spacing, cells, elevations);
	let surface: TerrainSurface | undefined;
	function atStep(step: number): TerrainSurface {
		const shift = field.shift(step);
		if (surface?.phase === shift) return surface;
		// Previous snapshots retain their arrays. Every moving vertex is overwritten from fixed data.
		if (surface && grid?.moving) elevations = elevations.slice();
		const wet = grid?.migrate(shift, elevations) ?? false;
		surface = buildSurface(inputs, seed, cells, elevations, wet, field, shift);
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
	wet: boolean,
	field: TerrainField,
	phase: number
): TerrainSurface {
	const { size, spacing, runoff, sea } = inputs;
	const waterEnabled = runoff > 0 || sea !== null;
	const fillTile: TerrainSurface['fillTile'] = (column, row, pitch, count, target) => {
		const tile = raster(field, column, row, pitch, count, target);
		if (!tile.moving) return;
		tile.migrate(phase, target);
		return (shift) => tile.migrate(shift, target);
	};
	return Object.freeze({
		seed,
		size,
		spacing,
		cells,
		wet,
		field,
		phase,
		waterEnabled,
		fillTile,
		topAt(x: number, z: number): number {
			const { height, level, site } = field.evaluate(x, z);
			return Math.max(level, site ? field.migrate(site, phase) : height);
		},
		sample: triangleSampler(size, spacing, cells, elevations, waterEnabled),
		pack: () => elevations.slice()
	});
}

/** Matches a coarser display lattice for draped edges while preserving finite query bounds. */
export function drapeSurface(surface: TerrainSurface, spacing: number): TerrainSurface {
	if (spacing === surface.spacing) return surface;
	const { size, waterEnabled } = surface;
	const cells = 2 * Math.ceil(size / 2 / spacing);
	const elevations = new Float32Array((cells + 1) ** 2 * layout.stride);
	const grid = raster(surface.field, -cells / 2, -cells / 2, spacing, cells, elevations);
	const wet = grid.migrate(surface.phase, elevations);
	const sample = triangleSampler(size, spacing, cells, elevations, waterEnabled);
	return Object.freeze({ ...surface, cells, spacing, wet, sample, pack: () => elevations.slice() });
}

function triangleSampler(
	size: number,
	spacing: number,
	cells: number,
	elevations: Float32Array,
	waterEnabled: boolean
) {
	const radius = cells / 2;
	const side = cells + 1;
	return (x: number, z: number): TerrainSample => {
		const column = gridCoordinate('x', x, size, spacing);
		const row = gridCoordinate('z', z, size, spacing);
		const i = Math.min(Math.floor(column), radius - 1);
		const j = Math.min(Math.floor(row), radius - 1);
		const corner = (j + radius) * side + (i + radius);
		// Subtract signed cell indices before adding the window origin to avoid crop-dependent rounding.
		return interpolate(elevations, corner, side, column - i, row - j, spacing, waterEnabled);
	};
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
	const base = elevations[origin + layout.ground];
	const riseX = elevations[adjacentX + layout.ground] - base;
	const riseZ = elevations[adjacentZ + layout.ground] - base;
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
