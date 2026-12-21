/** Samples component anchors and open runs on the authored wall profile. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { edgeNormal, mitreOffset } from '../../envelope/ring-mitre.ts';
import type { Vec2, Vec3 } from '../../ports.ts';
import { edgeWidth, sampleTierRing, type TierLattice, turn } from './industrial-topology.ts';

/** Upward direction for horizontal slabs and frames. */
export const UP_VECTOR = new Vector3(0, 1, 0);
export { UP_VECTOR as UP };

const PARTY_EPS = 1e-6;
/** Half a unit in the last place of a 32-bit position, relative to its coordinate. */
const FLOAT_ROUNDING = 2 ** -24;
/** Covers parapet coping and corner-pier mitre overshoot past a convex party-wall end. */
const CONVEX_END_MARGIN = 0.25;

/** Checks a mesh point against inherited or local party walls. */
export type PartyClearance = (point: Vector3) => boolean;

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
	const ring = sampleTierRing(tier, y);
	const [x, z] = edgeNormal(ring, edge, tier.reference);
	const outward = new Vector3(x, 0, z);
	const tangent = new Vector3(z, 0, -x);
	const next = (edge + 1) % ring.length;
	const point = (u: number, offset = 0): Vector3 =>
		atHeight(ring[edge], y).lerp(atHeight(ring[next], y), u).addScaledVector(outward, offset);
	return { ring, edge, next, y, outward, tangent, point, width: edgeWidth(ring, edge) };
}

/** Joint of a run toward a neighboring edge: a shared mitre, or a square setback in meters. */
export type RunJoint = (neighbor: number) => number | 'mitre';

/** Endpoints of a run along one wall at `offset` meters from its face. */
export function runEnds(wall: WallEdge, offset: number, joint: RunJoint): [Vector3, Vector3] {
	const { ring, edge, next, y, width, point } = wall;
	const at = (corner: number, neighbor: number) => {
		const setback = joint(neighbor);
		if (setback === 'mitre') return atHeight(mitreOffset(ring, corner, offset), y);
		const pad = Math.min(0.45, setback / Math.max(width, 1e-6));
		return point(corner === edge ? pad : 1 - pad, offset);
	};
	return [at(edge, (edge + ring.length - 1) % ring.length), at(next, next)];
}

/** Converts an XZ point and an elevation to a working vector. */
export function atHeight([x, z]: Vec2, y: number): Vector3 {
	return new Vector3(x, y, z);
}

/** Constructs vertical party planes, bounded along the wall on concave tiers. */
export function partyClearance(tier: TierLattice, inherited?: PartyClearance): PartyClearance {
	const { reference, edgeRoles } = tier;
	const reflex = reference.map((point, i) => {
		const length = reference.length;
		return turn(reference[(i + length - 1) % length], point, reference[(i + 1) % length]) > 0;
	});
	const bounded = reflex.some(Boolean);
	const planes = edgeRoles.flatMap((role, edge) =>
		role === 'party' ? [partyPlane(reference, edge, bounded, reflex)] : []
	);
	return (point) => (inherited?.(point) ?? true) && planes.every((clear) => clear(point));
}

/** Unit axes of a member's cross-section; the first follows `hint` as closely as possible. */
export function sectionAxes(axis: Vector3, hint: Vector3): [Vector3, Vector3] {
	const across = hint.clone().addScaledVector(axis, -hint.dot(axis));
	if (across.lengthSq() < 1e-8) {
		across.set(Math.abs(axis.x) < 0.8 ? 1 : 0, 0, Math.abs(axis.x) < 0.8 ? 0 : 1);
		across.addScaledVector(axis, -across.dot(axis));
	}
	across.normalize();
	return [across, new Vector3().crossVectors(axis, across)];
}

/** Converts working vectors to mesh tuples. */
export function xyz(point: Vector3): Vec3 {
	return [point.x, point.y, point.z];
}

function partyPlane(
	ring: readonly Vec2[],
	edge: number,
	bounded: boolean,
	reflex: readonly boolean[]
): PartyClearance {
	const [normalX, normalZ] = edgeNormal(ring, edge);
	const [originX, originZ] = ring[edge];
	const next = (edge + 1) % ring.length;
	// Flush members far from the world origin carry the same rounding as the party wall itself.
	const tolerance = PARTY_EPS + FLOAT_ROUNDING * (Math.abs(originX) + Math.abs(originZ));
	const start = reflex[edge] ? 0 : -CONVEX_END_MARGIN;
	const end = edgeWidth(ring, edge) + (reflex[next] ? 0 : CONVEX_END_MARGIN);
	return (point) => {
		const x = Math.fround(point.x) - originX;
		const z = Math.fround(point.z) - originZ;
		if (x * normalX + z * normalZ <= tolerance) return true;
		const along = x * normalZ - z * normalX;
		return bounded && (along < start || along > end);
	};
}
