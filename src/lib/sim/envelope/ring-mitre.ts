/**
 * Headless mitre math for counter-clockwise XZ polygon rings: outward edge normals with
 * pole/apex fallback, mitred vertex offsets, non-inverting core insets, and band footprints.
 */

import type { Vec2 } from '../ports.ts';

/** Edge span of a band: `[u0, u1]` meters along the edge, `back`/`front` along `w`. */
export interface BandSpan {
	readonly u0: number;
	readonly u1: number;
	readonly back: number;
	readonly front: number;
	readonly backEnd?: number;
	readonly frontEnd?: number;
}

/** Longest mitre as a multiple of the offset distance; sharper corners clamp to bevel points. */
export const MITRE_LIMIT = 4;

const MIN_EDGE = 1e-7;
const MIN_RADIUS = 1e-4;
const CORNER_TOLERANCE = 1e-4;
const INTERSECT_EPS = 1e-9;

/** Twice the signed XZ area of `ring` (negative = CCW viewed from +Y, outward normals). */
export function ringSignedArea2(ring: readonly Vec2[]): number {
	let sum = 0;
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i];
		const b = ring[(i + 1) % ring.length];
		sum += a[0] * b[1] - b[0] * a[1];
	}
	return sum;
}

/** Returns true if any non-adjacent edges of `ring` cross or touch. */
export function isSelfIntersectingRing(ring: readonly Vec2[]): boolean {
	if (ring.length < 4) return false;
	for (let i = 0; i < ring.length - 2; i++) {
		if (edgeIntersectsLater(ring, i)) return true;
	}
	return false;
}

function edgeIntersectsLater(ring: readonly Vec2[], i: number): boolean {
	const count = ring.length;
	const a = ring[i];
	const b = ring[i + 1];
	const limit = i === 0 ? count - 1 : count;
	for (let j = i + 2; j < limit; j++) {
		if (segmentsIntersect(a, b, ring[j], ring[(j + 1) % count])) return true;
	}
	return false;
}

/** Arithmetic centroid `[cx, cz]` of an XZ polygon ring. */
export function ringCentroid(ring: readonly Vec2[]): Vec2 {
	let cx = 0;
	let cz = 0;
	for (const [x, z] of ring) {
		cx += x;
		cz += z;
	}
	return [cx / ring.length, cz / ring.length];
}

/** Mean distance from vertices of `ring` to its centroid. */
export function ringMeanRadius(ring: readonly Vec2[]): number {
	const [cx, cz] = ringCentroid(ring);
	let sum = 0;
	for (const [x, z] of ring) sum += Math.hypot(x - cx, z - cz);
	return sum / ring.length;
}

/** Outward unit normal of edge `ring[i] -> ring[i + 1]`, falling back at collapsed poles. */
export function edgeNormal(ring: readonly Vec2[], i: number, fallbackRing?: readonly Vec2[]): Vec2 {
	const start = ring[i];
	const end = ring[(i + 1) % ring.length];
	const dx = end[0] - start[0];
	const dz = end[1] - start[1];
	const length = Math.hypot(dx, dz);
	if (length > MIN_EDGE) return [-dz / length, dx / length];
	if (fallbackRing && fallbackRing !== ring) return edgeNormal(fallbackRing, i);
	return [0, 0];
}

/** Maximum exterior turn angle in degrees at either end of edge `i`. */
export function edgeCornerAngleDeg(ring: readonly Vec2[], i: number): number {
	const count = ring.length;
	const curr = edgeNormal(ring, i);
	const prev = edgeNormal(ring, (i - 1 + count) % count);
	const next = edgeNormal(ring, (i + 1) % count);
	const dotPrev = Math.max(-1, Math.min(1, curr[0] * prev[0] + curr[1] * prev[1]));
	const dotNext = Math.max(-1, Math.min(1, curr[0] * next[0] + curr[1] * next[1]));
	return Math.max(Math.acos(dotPrev), Math.acos(dotNext)) * (180 / Math.PI);
}

/** Moves ring vertex `i` by `distance` meters along its mitre (positive = outward). */
export function mitreOffset(
	ring: readonly Vec2[],
	i: number,
	distance: number,
	fallbackRing?: readonly Vec2[]
): Vec2 {
	const count = ring.length;
	const before = edgeNormal(ring, (i - 1 + count) % count, fallbackRing);
	const after = edgeNormal(ring, i, fallbackRing);
	const sumX = before[0] + after[0];
	const sumZ = before[1] + after[1];
	const scale = 1 + before[0] * after[0] + before[1] * after[1];
	const point = ring[i];
	if (scale * MITRE_LIMIT * MITRE_LIMIT >= 2) {
		return [point[0] + (sumX / scale) * distance, point[1] + (sumZ / scale) * distance];
	}
	const length = Math.hypot(sumX, sumZ);
	const dirX = length > MIN_EDGE ? sumX / length : after[0];
	const dirZ = length > MIN_EDGE ? sumZ / length : after[1];
	const reach = distance * MITRE_LIMIT;
	return [point[0] + dirX * reach, point[1] + dirZ * reach];
}

/** Offsets every ring vertex by `distance` meters along its mitre (positive = outward). */
export function offsetRing(
	ring: readonly Vec2[],
	distance: number,
	fallbackRing?: readonly Vec2[]
): readonly Vec2[] {
	return ring.map((_, i) => mitreOffset(ring, i, distance, fallbackRing));
}

/** Insets every ring vertex by `distance` meters along its mitre without point inversion. */
export function safeInsetRing(
	ring: readonly Vec2[],
	distance: number,
	fallbackRing?: readonly Vec2[]
): readonly Vec2[] {
	if (distance <= 1e-5) return ring;
	const candidate = offsetRing(ring, -distance, fallbackRing);
	if (isValidInset(ring, candidate)) return candidate;
	const [cx, cz] = ringCentroid(ring);
	const ref = fallbackRing && ringMeanRadius(ring) <= MIN_EDGE ? fallbackRing : ring;
	const [rcx, rcz] = ringCentroid(ref);
	return ref.map(([x, z]): Vec2 => {
		const len = Math.hypot(x - rcx, z - rcz) || 1;
		return [cx + ((x - rcx) / len) * MIN_RADIUS, cz + ((z - rcz) / len) * MIN_RADIUS];
	});
}

/**
 * Footprint `[backStart, backEnd, frontEnd, frontStart]` of a band on edge `edgeIndex`.
 * Ends touching a ring corner follow the mitre so neighboring bands meet with zero gap.
 */
export function bandFootprint(
	ring: readonly Vec2[],
	edgeIndex: number,
	span: BandSpan,
	fallbackRing?: readonly Vec2[]
): readonly Vec2[] {
	const next = (edgeIndex + 1) % ring.length;
	const start = ring[edgeIndex];
	const end = ring[next];
	const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
	const atStart = span.u0 <= CORNER_TOLERANCE;
	const atEnd = span.u1 >= length - CORNER_TOLERANCE;
	const point = (u: number, w: number, corner: number | null): Vec2 =>
		corner !== null
			? mitreOffset(ring, corner, w, fallbackRing)
			: edgePoint(ring, edgeIndex, length, u, w, fallbackRing);
	const backEnd = span.backEnd ?? span.back;
	const frontEnd = span.frontEnd ?? span.front;
	return [
		point(span.u0, span.back, atStart ? edgeIndex : null),
		point(span.u1, backEnd, atEnd ? next : null),
		point(span.u1, frontEnd, atEnd ? next : null),
		point(span.u0, span.front, atStart ? edgeIndex : null)
	];
}

function isValidInset(orig: readonly Vec2[], cand: readonly Vec2[]): boolean {
	if (ringSignedArea2(cand) >= -1e-4) return false;
	const [cx, cz] = ringCentroid(orig);
	const count = orig.length;
	for (let i = 0; i < count; i++) {
		// Dot product catches point reflection through centroid (signed area stays negative).
		const radialDot = (cand[i][0] - cx) * (orig[i][0] - cx) + (cand[i][1] - cz) * (orig[i][1] - cz);
		if (radialDot <= 0) return false;
		const next = (i + 1) % count;
		const edgeDot =
			(orig[next][0] - orig[i][0]) * (cand[next][0] - cand[i][0]) +
			(orig[next][1] - orig[i][1]) * (cand[next][1] - cand[i][1]);
		if (edgeDot <= 0) return false;
	}
	return true;
}

function edgePoint(
	ring: readonly Vec2[],
	i: number,
	length: number,
	u: number,
	w: number,
	fallbackRing?: readonly Vec2[]
): Vec2 {
	const start = ring[i];
	const normal = edgeNormal(ring, i, fallbackRing);
	if (length <= MIN_EDGE) return [start[0] + normal[0] * w, start[1] + normal[1] * w];
	const end = ring[(i + 1) % ring.length];
	const ux = (end[0] - start[0]) / length;
	const uz = (end[1] - start[1]) / length;
	return [start[0] + ux * u + normal[0] * w, start[1] + uz * u + normal[1] * w];
}

function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
	const d1 = orient2d(a, b, c);
	const d2 = orient2d(a, b, d);
	const d3 = orient2d(c, d, a);
	const d4 = orient2d(c, d, b);
	if (d1 * d2 < 0 && d3 * d4 < 0) return true;
	return (
		(Math.abs(d1) <= INTERSECT_EPS && onSegment(a, b, c)) ||
		(Math.abs(d2) <= INTERSECT_EPS && onSegment(a, b, d)) ||
		(Math.abs(d3) <= INTERSECT_EPS && onSegment(c, d, a)) ||
		(Math.abs(d4) <= INTERSECT_EPS && onSegment(c, d, b))
	);
}

function orient2d(a: Vec2, b: Vec2, c: Vec2): number {
	return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function onSegment(a: Vec2, b: Vec2, pt: Vec2): boolean {
	return (
		pt[0] >= Math.min(a[0], b[0]) - INTERSECT_EPS &&
		pt[0] <= Math.max(a[0], b[0]) + INTERSECT_EPS &&
		pt[1] >= Math.min(a[1], b[1]) - INTERSECT_EPS &&
		pt[1] <= Math.max(a[1], b[1]) + INTERSECT_EPS
	);
}
