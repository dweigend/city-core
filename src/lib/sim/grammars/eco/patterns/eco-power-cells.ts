/** Anisotropic Laguerre cells and the rounded inset outlines of their habitat pockets. */

import { Vector2 } from 'three/src/math/Vector2.js';
import type { ChartRect } from '../../facade/convex-cell.ts';
import { cellCentroid } from '../../facade/convex-cell.ts';
import { type PowerSite, powerCells } from '../../facade/power-cells.ts';
import { chaikinSmooth, type Point } from '../core/eco-curve.ts';

/** Maps the metric x² + (q y)² into the Euclidean chart before clipping by squared weights. */
export function ecoPowerCells(
	sites: readonly PowerSite[],
	bounds: ChartRect,
	spacing: number,
	q = 1
): Vector2[][] {
	const scaled = sites.map(({ point, weight }) => ({
		point: new Vector2(point.x, point.y * q),
		weight
	}));
	const chart = { ...bounds, low: bounds.low * q, high: bounds.high * q };
	return powerCells(scaled, chart, spacing).map((cell) =>
		cell.map(({ x, y }) => new Vector2(x, y / q))
	);
}

/** Scales around the area centroid and cuts corners twice for a ceramic lip. */
export function insetPocket(cell: Vector2[], scale: number, rounds: number): Vector2[] {
	const center = cellCentroid(cell);
	const path = cell.map((point): Point => {
		const { x, y } = center.clone().lerp(point, scale);
		return [x, y, 0];
	});
	return chaikinSmooth([...path, path[0]], rounds)
		.slice(0, -1)
		.map(([x, y]) => new Vector2(x, y));
}
