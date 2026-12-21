/** Samples component anchors and open runs on the authored wall profile. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { edgeNormal, mitreOffset } from '../../envelope/ring-mitre.ts';
import { sampleProfileRing } from '../../envelope/volume-profile.ts';
import type { Vec2, Vec3 } from '../../ports.ts';
import { edgeWidth, type TierLattice } from './industrial-topology.ts';

/** Upward direction for horizontal slabs and frames. */
export const UP = new Vector3(0, 1, 0);

/** One horizontal wall section and its local axes. */
export interface WallEdge {
	readonly ring: readonly Vec2[];
	readonly edge: number;
	readonly next: number;
	readonly y: number;
	readonly outward: Vector3;
	readonly tangent: Vector3;
	readonly width: number;
	/** Samples a fractional position along the edge, with optional outward offset in meters. */
	readonly point: (u: number, offset?: number) => Vector3;
}

/** One horizontal section of a wall. */
export function section(tier: TierLattice, edge: number, y: number): WallEdge {
	const ring = sampleProfileRing(tier.profile, y);
	const [x, z] = edgeNormal(ring, edge, tier.reference);
	const outward = new Vector3(x, 0, z);
	const tangent = new Vector3(z, 0, -x);
	const next = (edge + 1) % ring.length;
	const point = (u: number, offset = 0): Vector3 =>
		atHeight(ring[edge], y).lerp(atHeight(ring[next], y), u).addScaledVector(outward, offset);
	return { ring, edge, next, y, outward, tangent, point, width: edgeWidth(ring, edge) };
}

/** Endpoints of a mitred run, with square setbacks where the run stops. */
export function runEnds(
	wall: WallEdge,
	offset: number,
	margin: number,
	connects: (edge: number) => boolean
): [Vector3, Vector3] {
	const { ring, edge, next, y, width, point } = wall;
	const prev = (edge + ring.length - 1) % ring.length;
	const pad = Math.min(0.45, margin / Math.max(width, 1e-6));
	return [
		connects(prev) ? atHeight(mitreOffset(ring, edge, offset), y) : point(pad, offset),
		connects(next) ? atHeight(mitreOffset(ring, next, offset), y) : point(1 - pad, offset)
	];
}

/** Converts an XZ point and an elevation to a working vector. */
export function atHeight([x, z]: Vec2, y: number): Vector3 {
	return new Vector3(x, y, z);
}

/** Constructs the party half-planes of a tier, extended vertically for adjacent details. */
export function partyClearance(tier: TierLattice): (point: Vector3) => boolean {
	const planes = tier.edgeRoles.flatMap((role, edge) => {
		if (role !== 'party') return [];
		const [x, z] = edgeNormal(tier.reference, edge);
		const [originX, originZ] = tier.reference[edge];
		return [{ x, z, limit: x * originX + z * originZ }];
	});
	return (point) =>
		planes.every(
			({ x, z, limit }) => x * Math.fround(point.x) + z * Math.fround(point.z) <= limit + 1e-6
		);
}

/** Converts working vectors to mesh tuples. */
export function xyz(point: Vector3): Vec3 {
	return [point.x, point.y, point.z];
}
