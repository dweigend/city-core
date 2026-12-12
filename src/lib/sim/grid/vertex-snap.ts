/** Contracts a short edge or slides a seam contact without folding any incident face. */

import type { GridValues } from './grid-options.ts';
import {
	area,
	distance,
	type Edge,
	onEdge,
	type Point,
	type Ring,
	subtract,
	turn
} from './planar-geometry.ts';

/** Working copy owned by a single border negotiation. */
export interface Face {
	/** Pattern-local address. */
	readonly key: string;
	/** Replaced only after all incident faces accept the move. */
	ring: Ring;
}

const MINIMUM_RETAINED_AREA = 0.25;

/** Measures one cell along an edge in the rotated lattice basis. */
export function spacing(values: GridValues, [start, end]: Edge): number {
	if (values.pattern !== 'cartesian') return values.cellSize;
	const [x, z] = subtract(end, start);
	const cosine = Math.cos(values.rotation);
	const sine = Math.sin(values.rotation);
	const u = (cosine * x + sine * z) / values.cellSize;
	const v = (cosine * z - sine * x) / values.cellDepth;
	return distance(start, end) / Math.hypot(u, v);
}

/** Registers shared corners so every owner follows a vertex move. */
export function indexCell(incident: Map<Point, Set<Face>>, cell: Face): void {
	for (const point of cell.ring) {
		const cells = incident.get(point) ?? new Set();
		cells.add(cell);
		incident.set(point, cells);
	}
}

/** Commits a vertex change only when every surviving face stays convex. */
export function snapVertex(
	start: Point,
	end: Point,
	incident: Map<Point, Set<Face>>,
	epsilon: number
): boolean {
	const cells = incident.get(start);
	if (!cells) return false;
	const changes = new Map<Face, Ring>();
	for (const cell of cells) {
		const ring = contract(cell.ring, start, end);
		if (!ring) return false;
		if (ring.length && !validRing(ring, cell.ring, epsilon)) return false;
		changes.set(cell, ring);
	}
	const target = incident.get(end) ?? new Set<Face>();
	for (const [cell, ring] of changes) {
		if (ring.length) target.add(cell);
		else
			cell.ring.forEach((point) => {
				incident.get(point)?.delete(cell);
			});
		cell.ring = ring;
	}
	incident.delete(start);
	incident.set(end, target);
	return true;
}

function contract(ring: Ring, start: Point, end: Point): Ring | undefined {
	if (!ring.includes(end)) return ring.map((point) => (point === start ? end : point));
	const span = Math.abs(ring.indexOf(start) - ring.indexOf(end));
	if (span !== 1 && span !== ring.length - 1) return;
	return ring.length === 3 ? [] : ring.filter((point) => point !== start);
}

function validRing(ring: Ring, previous: Ring, epsilon: number): boolean {
	if (area(ring) < area(previous) * MINIMUM_RETAINED_AREA) return false;
	return ring.every((start, i) => {
		const middle = ring[(i + 1) % ring.length];
		const end = ring[(i + 2) % ring.length];
		return (
			turn(start, middle, end) > epsilon * distance(start, end) ||
			onEdge(middle, [start, end], epsilon)
		);
	});
}
