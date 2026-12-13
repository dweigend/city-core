/** Samples a world-aligned RG32F lattice and retains only vertices reachable by the river. */

import type { ChannelSite, TerrainField } from './terrain-field.ts';

/** Ground in R, water table in G, both rounded to meters at Float32 precision. */
export const layout = { stride: 2, water: 1 } as const;

interface MovingVertex {
	/** Ground slot in the packed raster. */
	readonly index: number;
	/** Fixed channel cross section for this vertex. */
	readonly site: ChannelSite;
}

/** Integer lattice origins keep neighboring edges identical even at fractional vertex pitches. */
export function raster(
	field: TerrainField,
	column: number,
	row: number,
	spacing: number,
	cells: number,
	target: Float32Array
) {
	const side = cells + 1;
	checkTile(column, row, spacing, cells, target.length);
	const moving: MovingVertex[] = [];
	let fixedWet = false;
	for (let vertex = 0; vertex < side * side; vertex++) {
		const x = (column + (vertex % side)) * spacing;
		const z = (row + Math.floor(vertex / side)) * spacing;
		const { height, level, site } = field.evaluate(x, z);
		const index = vertex * layout.stride;
		target[index] = height;
		target[index + layout.water] = level;
		if (site) moving.push({ index, site });
		else fixedWet ||= target[index + layout.water] > target[index];
	}
	function migrate(phase: number, elevations: Float32Array): boolean {
		let wet = fixedWet;
		for (const { index, site } of moving) {
			elevations[index] = field.migrate(site, phase);
			wet ||= elevations[index + layout.water] > elevations[index];
		}
		return wet;
	}
	return { moving: moving.length > 0, migrate } as const;
}

function checkTile(
	column: number,
	row: number,
	spacing: number,
	cells: number,
	length: number
): void {
	const side = cells + 1;
	if (!Number.isSafeInteger(cells) || cells < 0 || length < side * side * layout.stride)
		throw new RangeError('cells must fit a square RG32F target including the last vertex');
	if (
		!Number.isFinite(spacing) ||
		spacing <= 0 ||
		!Number.isFinite(column) ||
		!Number.isFinite(row)
	)
		throw new RangeError('tile origin must be finite and spacing must be finite and positive');
}
