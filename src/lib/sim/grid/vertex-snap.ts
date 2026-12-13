/** Contracts a short edge or slides a seam contact without folding any incident face. */

import type { GridValues } from './grid-options.ts';
import {
	area,
	distance,
	type Edge,
	midpoint,
	onEdge,
	type Point,
	type Ring,
	subtract,
	turn
} from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';

/** Working copy owned by a single border negotiation. */
export interface Face {
	/** Pattern-local address. */
	readonly key: string;
	/** Replaced only after all incident faces accept the move. */
	ring: Ring;
}

/** Fraction of the original face area required after a contraction. */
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

/** Tries both contacts together before falling back to a single movable vertex. */
export function alignPair(
	[start, end]: Edge,
	fixed: ReadonlySet<Point>,
	incident: Map<Point, Set<Face>>,
	pool: PointPool
): Point | undefined {
	if (!fixed.has(start) && !fixed.has(end)) {
		const middle = pool.weld(midpoint(start, end));
		const changes = new Map<Face, Ring>();
		if (
			!incident.has(middle) &&
			!fixed.has(middle) &&
			planMove(start, middle, incident, changes, pool.epsilon) &&
			planMove(end, middle, incident, changes, pool.epsilon)
		) {
			applyMoves(changes, incident);
			return middle;
		}
	}
	if (!fixed.has(start) && snapVertex(start, end, incident, pool.epsilon)) return end;
	if (!fixed.has(end) && snapVertex(end, start, incident, pool.epsilon)) return start;
}

/** Commits a vertex change only when every surviving face stays convex. */
export function snapVertex(
	start: Point,
	end: Point,
	incident: Map<Point, Set<Face>>,
	epsilon: number
): boolean {
	const changes = new Map<Face, Ring>();
	if (!planMove(start, end, incident, changes, epsilon)) return false;
	applyMoves(changes, incident);
	return true;
}

function planMove(
	start: Point,
	end: Point,
	incident: Map<Point, Set<Face>>,
	changes: Map<Face, Ring>,
	epsilon: number
): boolean {
	const cells = incident.get(start);
	if (!cells) return false;
	for (const cell of cells) {
		const ring = contract(changes.get(cell) ?? cell.ring, start, end);
		// Only a one-sided contraction may remove an entire triangle.
		if (!ring || (!ring.length && changes.has(cell))) return false;
		if (ring.length && !validRing(ring, cell.ring, epsilon)) return false;
		changes.set(cell, ring);
	}
	return true;
}

function applyMoves(changes: Map<Face, Ring>, incident: Map<Point, Set<Face>>): void {
	for (const [cell, ring] of changes) {
		cell.ring.forEach((point) => {
			const owners = incident.get(point);
			owners?.delete(cell);
			if (!owners?.size) incident.delete(point);
		});
		cell.ring = ring;
		indexCell(incident, cell);
	}
}

function contract(ring: Ring, start: Point, end: Point): Ring | undefined {
	if (!ring.includes(end)) return ring.map((point) => (point === start ? end : point));
	const span = Math.abs(ring.indexOf(start) - ring.indexOf(end));
	if (span !== 1 && span !== ring.length - 1) return;
	return ring.length === 3 ? [] : ring.filter((point) => point !== start);
}

/** Rejects folded faces, reversing edges and excessive area loss against the original ring. */
export function validRing(ring: Ring, previous: Ring, epsilon: number): boolean {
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
