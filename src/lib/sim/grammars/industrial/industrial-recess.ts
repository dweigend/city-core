/** Keeps recessed panes behind their face cutouts and inside the wall's own inset corners. */

import type { Vec2 } from '../../ports.ts';
import { insetCorner } from './industrial-inset.ts';
import { edgeWidth } from './industrial-topology.ts';

/** Shallowest reveal in meters. Sharper corners narrow the pane instead. */
const MIN_RECESS = 0.06;
/** Depth in meters at which the lateral drift of an inset corner is measured. */
const PROBE = 0.01;

/** Center fraction, metric width and depth of one pane. */
interface RecessedPane {
	readonly center: number;
	readonly width: number;
	readonly depth: number;
}

/**
 * Edge fraction, on the ring recessed by `depth`, of the point `along` meters from the face's
 * start corner. Both ends of a recessed edge drift unevenly unless its corners match.
 */
export function recessFraction(
	ring: readonly Vec2[],
	edge: number,
	along: number,
	depth: number
): number {
	const face = Math.max(edgeWidth(ring, edge), 1e-6);
	if (!depth) return along / face;
	const [start, end] = cornerDrift(ring, edge, depth);
	return (along - start) / Math.max(face - start - end, 1e-6);
}

/** Reduces depth, then width, until a pane ends before the inset corners of its wall. */
export function fitRecess(
	ring: readonly Vec2[],
	edge: number,
	bays: number,
	pane: RecessedPane
): { readonly width: number; readonly depth: number } {
	const face = edgeWidth(ring, edge);
	const [start, end] = cornerDrift(ring, edge, PROBE).map((drift) => Math.max(0, drift / PROBE));
	const pier = (face / bays - pane.width) / 2;
	const room = Math.max(MIN_RECESS, pier / Math.max(start, end, 1e-6));
	const depth = Math.min(pane.depth, room);
	const half = Math.min(pane.center * face - start * depth, (1 - pane.center) * face - end * depth);
	return { depth, width: Math.min(pane.width, 2 * half) };
}

/** Travel of both inset corners toward the middle of the edge in meters. */
function cornerDrift(ring: readonly Vec2[], edge: number, depth: number): [number, number] {
	const next = (edge + 1) % ring.length;
	const [a, b] = [ring[edge], ring[next]];
	const face = Math.max(edgeWidth(ring, edge), 1e-6);
	const [x, z] = [(b[0] - a[0]) / face, (b[1] - a[1]) / face];
	const [start, end] = [insetCorner(ring, edge, depth), insetCorner(ring, next, depth)];
	return [(start[0] - a[0]) * x + (start[1] - a[1]) * z, (b[0] - end[0]) * x + (b[1] - end[1]) * z];
}
