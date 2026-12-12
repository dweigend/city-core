/** Indexes one public mesh snapshot for drawing and checks its seam and cell rings. */

import { Line3, Vector3 } from 'three/webgpu';
import type { Grid, GridMesh } from '#lib';

export interface GridInspection {
	/** Current root snapshot, shared with the CPU picker. */
	readonly mesh: GridMesh;
	/** Vertex positions in meters, indexed by mesh vertex. */
	readonly points: readonly Vector3[];
	/** Destination vertex per directed side, wrapping at each ring end. */
	readonly ends: Uint32Array;
	/** Cell across each side, or -1 on the coast. */
	readonly adjacent: Int32Array;
	/** Full cell boundaries including collinear stops in mesh order. */
	readonly rings: readonly Vector3[][];
	/** Readouts computed once per structural edit. */
	readonly metrics: {
		/** Total cell count. */
		readonly cells: number;
		/** Four-sided cells among flexible cells. */
		readonly quads: string;
		/** Convex rings among all cells, ignoring straight seam stops. */
		readonly convex: string;
		/** Vertices strictly inside unsplit edges. */
		readonly junctions: number;
		/** All interior sides have oppositely oriented twins. */
		readonly reciprocal: boolean;
	};
}

/** Derives the lab's edge tables and diagnostics without modifying the simulation buffers. */
export function inspectGrid(mesh: GridMesh, patterns: readonly Grid['pattern'][]): GridInspection {
	const { cellVertex, cellStart, twin, district } = mesh;
	const points = mesh.vertexKeys.map((_, i) =>
		new Vector3().fromArray(mesh.position, POSITION_STRIDE * i)
	);
	const owners = new Int32Array(twin.length);
	const ends = new Uint32Array(twin.length);
	const rings = mesh.cellKeys.map((_, cell) => {
		const start = cellStart[cell];
		const end = cellStart[cell + 1];
		owners.fill(cell, start, end);
		ends.set(cellVertex.subarray(start + 1, end), start);
		ends[end - 1] = cellVertex[start];
		return Array.from(cellVertex.subarray(start, end), (vertex) => points[vertex]);
	});
	const adjacent = twin.map((side) => (side < 0 ? -1 : owners[side]));
	const corners = rings.map(ringCorners);
	const flexible = corners.filter((_, cell) => patterns[district[cell]] === 'quad');
	const quads = flexible.filter((ring) => ring.length === 4);
	const metrics = {
		cells: rings.length,
		quads: ratio(quads.length, flexible.length),
		convex: ratio(corners.filter(isConvex).length, rings.length),
		junctions: countJunctions(mesh, points, ends),
		reciprocal: reciprocalTwins(mesh, ends)
	};
	return { mesh, points, ends, adjacent, rings, metrics };
}

const POSITION_STRIDE = 3;
const FLOAT32_EPSILON = 2 ** -23;

function turn(start: Vector3, point: Vector3, end: Vector3): number {
	return (point.x - start.x) * (end.z - point.z) - (point.z - start.z) * (end.x - point.x);
}

function ringCorners(ring: Vector3[]): Vector3[] {
	return ring.filter((point, i) => {
		const previous = ring[(i + ring.length - 1) % ring.length];
		const next = ring[(i + 1) % ring.length];
		// A straight stop can move slightly when its coordinates are packed into Float32.
		const slack = FLOAT32_EPSILON * Math.max(1, previous.length(), point.length(), next.length());
		return Math.abs(turn(previous, point, next)) > slack * previous.distanceTo(next);
	});
}

function ratio(count: number, total: number): string {
	return total ? `${Math.round((100 * count) / total)}% · ${count}` : '—';
}

function reciprocalTwins({ twin, cellVertex }: GridMesh, ends: Uint32Array): boolean {
	return twin.every(
		(other, side) =>
			other < 0 ||
			(twin[other] === side && cellVertex[side] === ends[other] && ends[side] === cellVertex[other])
	);
}

function isConvex(ring: Vector3[]): boolean {
	return ring.every(
		(point, i) => turn(point, ring[(i + 1) % ring.length], ring[(i + 2) % ring.length]) > 0
	);
}

function countJunctions(mesh: GridMesh, points: Vector3[], ends: Uint32Array): number {
	const sorted = [...points].sort((first, second) => first.x - second.x);
	const edge = new Line3();
	const projected = new Vector3();
	let count = 0;
	for (const [side, twin] of mesh.twin.entries()) {
		if (twin >= 0 && side > twin) continue;
		edge.set(points[mesh.cellVertex[side]], points[ends[side]]);
		count += junctionsOnEdge(edge, sorted, projected);
	}
	return count;
}

function junctionsOnEdge(edge: Line3, sorted: Vector3[], projected: Vector3): number {
	let count = 0;
	const { start, end } = edge;
	const slack = FLOAT32_EPSILON * Math.max(1, start.length(), end.length());
	const margin = slack / edge.distance();
	const left = Math.min(start.x, end.x) - slack;
	const right = Math.max(start.x, end.x) + slack;
	for (let i = firstCandidate(sorted, left); i < sorted.length && sorted[i].x <= right; i++) {
		const fraction = edge.closestPointToPointParameter(sorted[i], false);
		if (fraction <= margin || fraction >= 1 - margin) continue;
		if (edge.at(fraction, projected).distanceTo(sorted[i]) <= slack) count++;
	}
	return count;
}

function firstCandidate(points: Vector3[], x: number): number {
	let start = 0;
	let end = points.length;
	while (start < end) {
		const middle = (start + end) >>> 1;
		if (points[middle].x < x) start = middle + 1;
		else end = middle;
	}
	return start;
}
