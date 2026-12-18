/**
 * Pure 2D facade-hugging offset loop builder and arc-length sampler for tower spirals.
 * Keeps perimeter >= minPerim so every spiral turn clears self-overpass height by construction.
 */

import type { Vec2 } from '../ports.ts';
import { rightXZ, unitXZ } from './chord.ts';

/** Sampled vertex along a closed 2D perimeter loop with cumulative arc-length station. */
export interface LoopSample {
	readonly pt: Vec2;
	readonly at: number;
}

const maxExtraOffset = 2.0;

/** Offsets a convex/concave tower footprint outward by at least offset and enforces minPerim. */
export function buildOffsetLoop(
	ring: readonly Vec2[],
	center: Vec2,
	offset: number,
	minPerim: number
): LoopSample[] | null {
	if (ring.length < 3) return null;
	const base = offsetRing(ring, center, offset);
	const perim = ringPerimeter(base);
	const extra = perim < minPerim ? (minPerim - perim) / (2 * Math.PI) : 0;
	if (extra > maxExtraOffset) return null;
	const pts = extra > 0.05 ? offsetRing(ring, center, offset + extra) : base;
	const out: LoopSample[] = [{ pt: pts[0], at: 0 }];
	let at = 0;
	for (let i = 1; i <= pts.length; i++) {
		const [prev, next] = [pts[i - 1], pts[i % pts.length]];
		at += Math.hypot(next[0] - prev[0], next[1] - prev[1]);
		out.push({ pt: next, at });
	}
	return at > 1 ? out : null;
}

/** Samples a world XZ point at arc distance s along a closed LoopSample ring. */
export function sampleLoopAt(loop: readonly LoopSample[], s: number): Vec2 {
	for (let i = 1; i < loop.length; i++) {
		if (s > loop[i].at) continue;
		const [a, b] = [loop[i - 1], loop[i]];
		const t = (s - a.at) / Math.max(1e-5, b.at - a.at);
		return [a.pt[0] + (b.pt[0] - a.pt[0]) * t, a.pt[1] + (b.pt[1] - a.pt[1]) * t];
	}
	return loop[0].pt;
}

function offsetRing(ring: readonly Vec2[], center: Vec2, offset: number): Vec2[] {
	const n = ring.length;
	const out: Vec2[] = [];
	for (let i = 0; i < n; i++) {
		const [prev, cur, next] = [ring[(i + n - 1) % n], ring[i], ring[(i + 1) % n]];
		const [n1, n2] = [outwardEdgeNormal(prev, cur, center), outwardEdgeNormal(cur, next, center)];
		const [bx, bz] = unitXZ(n1[0] + n2[0], n1[1] + n2[1]);
		const dist = Math.min(offset * 1.55, offset / Math.max(0.55, bx * n1[0] + bz * n1[1]));
		out.push([cur[0] + bx * dist, cur[1] + bz * dist]);
	}
	return out;
}

function outwardEdgeNormal(a: Vec2, b: Vec2, center: Vec2): Vec2 {
	const [tx, tz] = unitXZ(b[0] - a[0], b[1] - a[1]);
	const [nx, nz] = rightXZ(tx, tz);
	const [mx, mz] = [(a[0] + b[0]) * 0.5 - center[0], (a[1] + b[1]) * 0.5 - center[1]];
	return nx * mx + nz * mz >= 0 ? [nx, nz] : [-nx, -nz];
}

function ringPerimeter(pts: readonly Vec2[]): number {
	let sum = 0;
	for (let i = 0; i < pts.length; i++) {
		const [a, b] = [pts[i], pts[(i + 1) % pts.length]];
		sum += Math.hypot(b[0] - a[0], b[1] - a[1]);
	}
	return sum;
}
