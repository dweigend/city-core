/** Verifies the exposed edges of a stitched mesh against borders and authored gaps. */

import { type Chains, getChain } from './border-chain.ts';
import type { Border, District } from './district-regions.ts';
import type { GridMesh } from './grid-mesh.ts';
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

interface Parcel {
	readonly ring: Ring;
	readonly sides: Edge[];
}

const FLOAT32_EPSILON = 2 ** -23;

/** Requires full coverage of negotiated borders except where an authored parcel is absent. */
export function verifyBoundary(
	mesh: GridMesh,
	districts: readonly District[],
	borders: readonly Border[],
	chains: Chains,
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
	const expected = exposedBorders(borders, chains, parcels, pool.epsilon);
	const points = mesh.vertexKeys.map(
		(_, i): Point => [mesh.position[3 * i], mesh.position[3 * i + 2]]
	);
	const sorted = [...points].sort((first, second) => first[0] - second[0]);
	let cell = 0;
	for (const [side, twin] of mesh.twin.entries()) {
		if (side === mesh.cellStart[cell + 1]) cell++;
		if (twin >= 0 && twin < side) continue;
		const next = side + 1 === mesh.cellStart[cell + 1] ? mesh.cellStart[cell] : side + 1;
		const edge: Edge = [points[mesh.cellVertex[side]], points[mesh.cellVertex[next]]];
		checkJunctions(edge, sorted);
		if (twin >= 0 || expected.delete(edgeKey(edge))) continue;
		const authored = parcels[mesh.district[cell]];
		if (!authored || !parcelBoundary(authored, edge, pool.epsilon))
			throw new RangeError(`Grid has an open interior edge at ${edgeKey(edge)}`);
	}
	if (expected.size) throw new RangeError('Grid does not cover its negotiated boundary');
}

function exposedBorders(
	borders: readonly Border[],
	chains: Chains,
	parcels: (Parcel[] | undefined)[],
	epsilon: number
): Set<string> {
	const expected = new Set<string>();
	borders.forEach(({ edge, left, right }) => {
		const chain = getChain(chains, edge).final;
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
