/** Repeats aperture modules over a wall, in whole columns and on its storey lines. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { signedArea } from '../../facade/convex-cell.ts';
import { mitreInset } from '../core/bevel-seat.ts';
import { clippedHoles } from '../core/ring-clip.ts';
import type { PatternChart } from './pattern-types.ts';

/** Column and row of one module; row 0 stands on the datum. */
export type ModulePlace = readonly [column: number, row: number];

/** Size of one module in meters. */
export interface ModuleSize {
	readonly width: number;
	readonly height: number;
}

/** Returns the apertures of one place. */
export type ModulePlan = (place: ModulePlace) => readonly Vector2[][];

/** Smallest share of an aperture that may remain at the border; lesser shards stay concrete. */
const MIN_REMNANT = 0.3;
const BISECTIONS = 20;

/**
 * Places the apertures of every module that meets the wall field and clips them to it.
 *
 * @param target - Wanted module size; the width adapts to whole columns, in pairs if `paired`.
 * @param plan - Prepares the modules once their final size is known. The result returns the apertures
 *   of one place in module units, with the lower left corner at the origin.
 */
export function repeatModules(
	chart: PatternChart,
	target: ModuleSize,
	plan: (size: ModuleSize) => ModulePlan,
	paired = false
): Vector2[][] {
	const { periodic, width, left, right, low, high, datum } = chart;
	const [start, end] = periodic ? [0, width] : [left, right];
	const step = paired && periodic ? 2 : 1;
	const columns = Math.max(1, Math.round((end - start) / target.width / step)) * step;
	const size = { width: (end - start) / columns, height: target.height };
	const field = { left: start, right: end, low, high };
	const first = Math.floor((low - datum) / size.height) - 1;
	const last = Math.ceil((high - datum) / size.height) + 1;
	const module = plan(size);
	const holes: Vector2[][] = [];
	for (let i = 0; i < (last - first) * (columns + 2); i++) {
		const column = (i % (columns + 2)) - 1;
		const row = first + Math.floor(i / (columns + 2));
		const place = [periodic ? (column + columns) % columns : column, row] as const;
		const corner = new Vector2(start + column * size.width, datum + row * size.height);
		for (const ring of module(place)) {
			const placed = ring.map(({ x, y }) =>
				new Vector2(x * size.width, y * size.height).add(corner)
			);
			holes.push(...remnants(placed, field));
		}
	}
	return holes;
}

/** Insets rings of any shape evenly until they fill `1 - solid` of a total area. */
export function insetToShare(
	rings: readonly Vector2[][],
	total: number,
	solid: number
): Vector2[][] {
	const inset = (distance: number) =>
		rings.map((ring) => mitreInset(ring, distance)).filter((ring) => ring !== undefined);
	const open = (1 - solid) * total;
	let near = 0;
	let far = Math.sqrt(total) / 2;
	for (let i = 0; i < BISECTIONS; i++) {
		const middle = (near + far) / 2;
		if (inset(middle).reduce((sum, ring) => sum + signedArea(ring), 0) > open) near = middle;
		else far = middle;
	}
	return inset(near);
}

function remnants(
	ring: readonly Vector2[],
	field: Parameters<typeof clippedHoles>[1]
): Vector2[][] {
	const least = MIN_REMNANT * signedArea(ring);
	return clippedHoles(ring, field).filter((part) => signedArea(part) >= least);
}
