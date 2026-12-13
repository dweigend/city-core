/** Verifies the exposed edges of a stitched mesh against borders and authored gaps. */

import type { BorderChain } from './border-chain.ts';
import type { District } from './district-regions.ts';
import { type GridMesh, POSITION_STRIDE } from './grid-mesh.ts';
import {
	area,
	distance,
	type Edge,
	edgeKey,
	edges,
	interiorPoints,
	openRing,
	type Point,
	parameter,
	type Ring
} from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';
import { membership } from './region-boundary.ts';

interface MeshSide {
	/** Half-edge and opposite half-edge indices, with -1 for no opposite. */
	readonly side: number;
	readonly twin: number;
	/** Owning cell and directed vertex indices. */
	readonly cell: number;
	readonly start: number;
	readonly end: number;
}

interface Parcel {
	readonly ring: Ring;
	readonly sides: Edge[];
}

const FLOAT32_EPSILON = 2 ** -23;

/** Requires full coverage of negotiated borders except where an authored parcel is absent. */
export function verifyBoundary(
	mesh: GridMesh,
	districts: readonly District[],
	borders: readonly BorderChain[],
	pool: PointPool
): void {
	const parcels = districts.map(({ values }) => {
		if (values.pattern !== 'polygons' || !values.polygons) return undefined;
		return values.polygons.map((polygon) => {
			const ring = openRing(polygon).map((point) => pool.weld(point));
			if (area(ring) < 0) ring.reverse();
			return { ring, sides: edges(ring) };
		});
	});
	const expected = exposedBorders(borders, parcels, pool.epsilon);
	const points = meshPoints(mesh);
	const sorted = [...points].sort((first, second) => first[0] - second[0]);
	for (const { side, twin, cell, start, end } of meshSides(mesh)) {
		if (twin >= 0 && twin < side) continue;
		const edge: Edge = [points[start], points[end]];
		checkJunctions(edge, sorted);
		if (twin >= 0 || expected.delete(edgeKey(edge))) continue;
		const authored = parcels[mesh.district[cell]];
		if (!authored || !parcelBoundary(authored, edge, pool.epsilon))
			throw new RangeError(`Grid has an open interior edge at ${edgeKey(edge)}`);
	}
	if (expected.size) throw new RangeError('Grid does not cover its negotiated boundary');
}

/** Reads one XZ point per canonical vertex. */
export function meshPoints(mesh: GridMesh): Point[] {
	return mesh.vertexKeys.map((_, i) => [
		mesh.position[POSITION_STRIDE * i],
		mesh.position[POSITION_STRIDE * i + 2]
	]);
}

/** Traverses directed sides in ring order, wrapping at each cell's final side. */
export function* meshSides(mesh: GridMesh): Generator<MeshSide> {
	let cell = 0;
	for (const [side, twin] of mesh.twin.entries()) {
		if (side === mesh.cellStart[cell + 1]) cell++;
		const next = side + 1 === mesh.cellStart[cell + 1] ? mesh.cellStart[cell] : side + 1;
		yield { side, twin, cell, start: mesh.cellVertex[side], end: mesh.cellVertex[next] };
	}
}

/** Retains every original open edge and reciprocal pair, rejecting new T-junctions. */
export function verifyAdaptation(mesh: GridMesh, original: Ring, points: Ring): void {
	const sorted = [...points].sort((first, second) => first[0] - second[0]);
	const moved = new Set(points.filter((point, i) => original[i] !== point));
	const shifted = sorted.filter((point) => moved.has(point));
	for (const { side, twin, start, end } of meshSides(mesh)) {
		if (twin < 0 && (original[start] !== points[start] || original[end] !== points[end]))
			throw new RangeError('Grid adaptation changed an exposed boundary');
		if (twin >= 0 && (mesh.twin[twin] !== side || mesh.cellVertex[twin] !== end))
			throw new RangeError('Grid adaptation requires reciprocal twins');
		if (side < twin) continue;
		const changed = moved.has(points[start]) || moved.has(points[end]);
		checkJunctions([points[start], points[end]], changed ? sorted : shifted);
	}
}

function exposedBorders(
	borders: readonly BorderChain[],
	parcels: (Parcel[] | undefined)[],
	epsilon: number
): Set<string> {
	const expected = new Set<string>();
	borders.forEach(({ stops: chain, left, right }) => {
		for (let i = 1; i < chain.length; i++) {
			const side: Edge = [chain[i - 1], chain[i]];
			const reverse: Edge = [side[1], side[0]];
			const filledLeft = left >= 0 && covers(parcels[left], side, epsilon);
			const filledRight = right >= 0 && covers(parcels[right], reverse, epsilon);
			if (filledLeft !== filledRight) expected.add(edgeKey(filledLeft ? side : reverse));
		}
	});
	return expected;
}

function covers(parcels: Parcel[] | undefined, edge: Edge, epsilon: number): boolean {
	return !parcels || parcels.some(({ ring, sides }) => membership([ring], sides, edge, epsilon)[0]);
}

function parcelBoundary(parcels: Parcel[], edge: Edge, epsilon: number): boolean {
	return covers(parcels, edge, epsilon) && !covers(parcels, [edge[1], edge[0]], epsilon);
}

function checkJunctions(edge: Edge, sorted: Ring): void {
	const epsilon = FLOAT32_EPSILON * Math.max(1, Math.hypot(...edge[0]), Math.hypot(...edge[1]));
	const margin = epsilon / distance(...edge);
	for (const point of interiorPoints(edge, sorted, epsilon)) {
		const fraction = parameter(point, edge);
		if (fraction > margin && fraction < 1 - margin)
			throw new RangeError(`Grid has a T-junction at ${point} on ${edgeKey(edge)}`);
	}
}
