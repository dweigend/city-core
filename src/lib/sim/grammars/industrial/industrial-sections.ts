/** Horizontal wall sections, member runs along them and the clearance of party planes. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { edgeNormal, mitreOffset } from '../../envelope/ring-mitre.ts';
import type { Ring } from '../../grid/planar-geometry.ts';
import type { Vec2, Vec3 } from '../../ports.ts';
import * as lattice from './industrial-topology.ts';

type Range = lattice.Range;
type TierLattice = lattice.TierLattice;

/** Upward direction for horizontal slabs and frames. */
export const UP = new Vector3(0, 1, 0);
/** Cosine of the smallest turn that counts as a hard corner. */
export const HARD_CORNER = Math.cos((32 * Math.PI) / 180);

const PARTY_EPS = 1e-6;
/** Half a unit in the last place of a 32-bit position, relative to its coordinate. */
const FLOAT_ROUNDING = 2 ** -24;
/** Covers parapet coping and corner-pier mitre overshoot past a convex party-wall end. */
const CONVEX_END_MARGIN = 0.25;
/** Largest share of a wall that the setback at one end of a run may consume. */
const MAX_SETBACK = 0.45;

export type Points = readonly Vector3[];
export type Line = readonly [start: Vector3, end: Vector3];
/** Checks a mesh point against inherited or local party walls. */
export type PartyClearance = (point: Vector3) => boolean;
/** End of a run on one wall: a mitre shared with the neighbor, or a square setback in meters. */
type RunJoint = number | 'mitre';
export type RunJoints = readonly [start: RunJoint, end: RunJoint];

/** Horizontal wall section. Members span `[back, front]` meters off its face, inner start first. */
export class WallEdge {
	readonly ring: Ring;
	readonly previous: number;
	readonly next: number;
	readonly outward: Vector3;
	readonly tangent: Vector3;
	readonly width: number;
	private readonly start: Vector3;
	private readonly end: Vector3;

	/** Samples an edge at elevation `y`, or only the `span` between two of its fractions. */
	constructor(
		readonly tier: TierLattice,
		readonly edge: number,
		readonly y: number,
		private readonly span: Range = [0, 1]
	) {
		this.ring = tier.section(y);
		[this.previous, this.next] = lattice.neighbors(this.ring, edge);
		const [x, z] = edgeNormal(this.ring, edge, tier.reference);
		this.outward = new Vector3(x, 0, z);
		this.tangent = new Vector3(z, 0, -x);
		this.width = lattice.edgeWidth(this.ring, edge) * (span[1] - span[0]);
		this.start = atHeight(this.ring[edge], y);
		this.end = atHeight(this.ring[this.next], y);
	}

	/** Position at a fraction of the span, `out` meters off the face and `rise` meters above `y`. */
	point(u: number, out = 0, rise = 0): Vector3 {
		const [low, high] = this.span;
		const foot = this.start.clone().lerp(this.end, low + (high - low) * u);
		return foot.addScaledVector(this.outward, out).setY(this.y + rise);
	}

	/** Start (0) or end (1) corner of the edge, moved `out` meters along its mitre. */
	mitre(corner: 0 | 1, out: number): Vector3 {
		const vertex = corner ? this.next : this.edge;
		return atHeight(mitreOffset(this.ring, vertex, out, this.tier.reference), this.y);
	}

	/** Both ends of a run at `out` meters off the face. */
	run(out: number, joints: RunJoints): Line {
		const end = (corner: 0 | 1): Vector3 => {
			const joint = joints[corner];
			if (joint === 'mitre') return this.mitre(corner, out);
			const pad = Math.min(MAX_SETBACK, joint / Math.max(this.width, 1e-6));
			return this.point(corner ? 1 - pad : pad, out);
		};
		return [end(0), end(1)];
	}

	/** Section of a band along the wall. */
	band([back, front]: Range, joints: RunJoints): Points {
		const [inner, outer] = [this.run(back, joints), this.run(front, joints)];
		return [inner[0], inner[1], outer[1], outer[0]];
	}

	/** Section of a rib centered at fraction `u`, square to the wall. */
	rib(u: number, width: number, [back, front]: Range): Points {
		const half = this.tangent.clone().multiplyScalar(width / 2);
		return rectangle(this.point(u, back), this.point(u, front), half);
	}

	/** Section of a rib about the start corner's mitre: a kite along both walls if it is hard. */
	corner(width: number, [back, front]: Range): Points {
		const { tangent } = this;
		const before = new WallEdge(this.tier, this.previous, this.y).tangent;
		const [inner, outer] = [this.mitre(0, back), this.mitre(0, front)];
		const left = before.clone().multiplyScalar(-width / 2);
		const right = tangent.clone().multiplyScalar(width / 2);
		if (before.dot(tangent) > HARD_CORNER) {
			return rectangle(inner, outer, right.sub(left).multiplyScalar(0.5));
		}
		const reflex = before.x * tangent.z > before.z * tangent.x;
		const run = (front - back) / (width / 2);
		if (reflex) return [inner, moved(inner, left, run), outer, moved(inner, right, run)];
		return [inner, left.add(outer), outer, right.add(outer)];
	}
}

/** Moves the square ends of a run back by another `distance` meters. */
export function setBack([start, end]: RunJoints, distance: number): RunJoints {
	const move = (joint: RunJoint) => (joint === 'mitre' ? joint : joint + distance);
	return [move(start), move(end)];
}

/** Converts an XZ point and an elevation to a working vector. */
export function atHeight([x, z]: Vec2, y: number): Vector3 {
	return new Vector3(x, y, z);
}

/** Coordinates of a point as a packed literal, unlike the sparse `Vector3.toArray()`. */
export function xyz({ x, y, z }: Vector3): Vec3 {
	return [x, y, z];
}

/** Copy of a point moved `distance` meters along a unit direction. */
export function moved(point: Vector3, direction: Vector3, distance: number): Vector3 {
	return point.clone().addScaledVector(direction, distance);
}

/** Unit axes of a member's cross-section; the first follows `hint` as closely as possible. */
export function sectionAxes(axis: Vector3, hint: Vector3): [Vector3, Vector3] {
	const across = moved(hint, axis, -hint.dot(axis));
	if (across.lengthSq() < 1e-8) {
		const fallback = Math.abs(axis.x) < 0.8 ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1);
		across.copy(fallback).addScaledVector(axis, -fallback.dot(axis));
	}
	across.normalize();
	return [across, new Vector3().crossVectors(axis, across)];
}

/** Constructs vertical party planes, bounded along the wall on concave tiers. */
export function partyClearance(tier: TierLattice, inherited?: PartyClearance): PartyClearance {
	const planes = tier.edgeRoles.flatMap((role, edge) =>
		role === 'party' ? [partyPlane(tier.reference, edge)] : []
	);
	return (point) => (inherited?.(point) ?? true) && planes.every((clear) => clear(point));
}

function partyPlane(ring: Ring, edge: number): PartyClearance {
	const [normalX, normalZ] = edgeNormal(ring, edge);
	const [originX, originZ] = ring[edge];
	// Flush members far from the world origin carry the same rounding as the party wall itself.
	const tolerance = PARTY_EPS + FLOAT_ROUNDING * (Math.abs(originX) + Math.abs(originZ));
	const bounded = ring.some((_, corner) => lattice.isReflex(ring, corner));
	const margin = (corner: number) => (lattice.isReflex(ring, corner) ? 0 : CONVEX_END_MARGIN);
	const start = -margin(edge);
	const end = lattice.edgeWidth(ring, edge) + margin((edge + 1) % ring.length);
	return (point) => {
		const [x, z] = [Math.fround(point.x) - originX, Math.fround(point.z) - originZ];
		if (x * normalX + z * normalZ <= tolerance) return true;
		const along = x * normalZ - z * normalX;
		return bounded && (along < start || along > end);
	};
}

function rectangle(inner: Vector3, outer: Vector3, half: Vector3): Points {
	const at = (point: Vector3, side: -1 | 1) => moved(point, half, side);
	return [at(inner, -1), at(inner, 1), at(outer, 1), at(outer, -1)];
}
