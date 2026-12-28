/** Vertex grid of a loft: positions with the normals of their neighbors in one reusable buffer. */

import type { MaterialRole } from '../../facade/facade-types.ts';
import type { Point } from './eco-curve.ts';
import { CORNER_SIZE, type Polygon } from './eco-polygon.ts';

/** One role for all rows, or one per row; rows with `null` or without a role stay open. */
export type RowRoles = MaterialRole | readonly (MaterialRole | null)[];

/** Grows on demand; its content is valid until the next loft. */
let grid = new Float64Array(1024);

/**
 * Fills the shared grid with `CORNER_SIZE` numbers per point, row by row. All rows have the same
 * length; `isLoop` wraps the columns. Load its cells before the next call.
 */
export function fillLoftGrid(rows: readonly (readonly Point[])[], isLoop: boolean): void {
	const columns = rows[0].length;
	const size = rows.length * columns * CORNER_SIZE;
	if (grid.length < size) grid = new Float64Array(size * 2);
	for (let r = 0; r < rows.length; r++) {
		for (let c = 0; c < columns; c++) {
			writeVertex(rows, r, c, isLoop, (r * columns + c) * CORNER_SIZE);
		}
	}
}

/** Loads the cell whose lower left corner starts at `from`; the next row starts `stride` later. */
export function loadGridCell(target: Polygon, from: number, stride: number): void {
	target.start(4, true);
	copyCorner(target, 0, from);
	copyCorner(target, 1, from + CORNER_SIZE);
	copyCorner(target, 2, from + stride + CORNER_SIZE);
	copyCorner(target, 3, from + stride);
}

function copyCorner({ values }: Polygon, corner: number, from: number): void {
	const start = corner * CORNER_SIZE;
	for (let j = 0; j < 6; j++) values[start + j] = grid[from + j];
}

/**
 * Writes a grid point and the unnormalized normal of its neighbors from `start`.
 */
function writeVertex(
	rows: readonly (readonly Point[])[],
	r: number,
	c: number,
	isLoop: boolean,
	start: number
): void {
	const row = rows[r];
	const last = row.length - 1;
	const isSeam = isLoop && (c === 0 || c === last);
	const point = row[c];
	const next = isSeam ? row[1] : row[c < last ? c + 1 : last];
	const previous = isSeam ? row[last - 1] : row[c > 0 ? c - 1 : 0];
	const above = rows[r + 1 < rows.length ? r + 1 : r][c];
	const below = rows[r > 0 ? r - 1 : 0][c];
	const x = next[0] - previous[0];
	const y = next[1] - previous[1];
	const z = next[2] - previous[2];
	const u = above[0] - below[0];
	const v = above[1] - below[1];
	const w = above[2] - below[2];
	grid[start] = point[0];
	grid[start + 1] = point[1];
	grid[start + 2] = point[2];
	grid[start + 3] = y * w - z * v;
	grid[start + 4] = z * u - x * w;
	grid[start + 5] = x * v - y * u;
}
