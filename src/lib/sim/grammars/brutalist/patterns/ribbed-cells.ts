/** Turns convex cells of a wall into apertures between ribs that meet a target concrete share. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import type { ChartRect } from '../core/brutalist-frame.ts';
import { insetCell, signedArea } from '../core/convex-cell.ts';
import { clippedHole } from '../core/ring-clip.ts';

/** Convex tile and the width of its ribs relative to the other tiles of the wall. */
export interface RibbedCell {
	readonly ring: readonly Vector2[];
	readonly rib: number;
}

/** Smallest share of an aperture that may remain at the border; lesser shards stay concrete. */
const MIN_REMNANT = 0.3;
/** Least area over perimeter in meters; pinholes and slots narrower than 0.3 m stay concrete. */
const MIN_SPAN = 0.15;
const BISECTIONS = 24;

/** Insets all cells by one rib width that leaves about `1 - solid` of their area open. */
export function ribbedHoles(
	cells: readonly RibbedCell[],
	solid: number,
	chart: ChartRect
): Vector2[][] {
	const half = halfRib(cells, solid);
	return cells
		.map(({ ring, rib }) => insetCell(ring, half * rib))
		.filter((hole) => {
			const inside = clippedHole(hole, chart);
			if (!inside) return false;
			const area = signedArea(inside);
			return area >= MIN_REMNANT * signedArea(hole) && area >= MIN_SPAN * perimeter(inside);
		});
}

/** Solves the half rib in meters with an area law that is exact for rhombs and close for foam. */
function halfRib(cells: readonly RibbedCell[], solid: number): number {
	const shares = cells.map(({ ring, rib }) => {
		const area = signedArea(ring);
		return { area, loss: (rib * perimeter(ring)) / (2 * area) };
	});
	const open = (1 - solid) * shares.reduce((sum, { area }) => sum + area, 0);
	const remaining = (inset: number) =>
		shares.reduce((sum, { area, loss }) => sum + area * Math.max(0, 1 - inset * loss) ** 2, 0);
	let near = 0;
	let far = Math.max(...shares.map(({ loss }) => 1 / loss));
	for (let i = 0; i < BISECTIONS; i++) {
		const middle = (near + far) / 2;
		if (remaining(middle) > open) near = middle;
		else far = middle;
	}
	return near;
}

function perimeter(ring: readonly Vector2[]): number {
	return ring.reduce((sum, point, i) => sum + point.distanceTo(ring[(i + 1) % ring.length]), 0);
}
