/**
 * Pure headless 3D relief corner computation for `box` and `band` leaf scopes (A5, A9, B7).
 * Bands read directly from `scope.profile` (carrying `stack` mitred offsets) and subdivide
 * across intermediate profile stations inside `(y0, y1)` so curved folds follow spheres.
 */

import type { Vec2, Vec3 } from '../ports.ts';
import { type Scope, scopePoint } from './envelope-scope.ts';
import { bandFootprint } from './ring-mitre.ts';
import { sampleProfileRing, widestProfileRing } from './volume-profile.ts';

/** Relief depth in meters for a `box` or `band` that omits `depth`. */
export const DEFAULT_RELIEF_DEPTH = 0.1;

/** One 8-corner relief solid slice `[base0..3, top0..3]` plus its vertical height in meters. */
export interface ReliefSegment {
	readonly corners: readonly Vec3[];
	readonly height: number;
}

const STATION_EPS = 1e-4;

/**
 * Local `w` extent `[back, front]` at a given offset. Wall-mounted solids reach back to `w = 0`;
 * detached or folded solids float at `[offset, offset + depth]`.
 */
export function reliefExtent(scope: Scope): readonly [number, number] {
	const part = scope.part;
	const offset = part?.offset ?? 0;
	const topOffset = part?.topOffset ?? offset;
	const endOffset = part?.endOffset ?? offset;
	const topEndOffset = topOffset + (endOffset - offset);
	const depth = part?.depth ?? DEFAULT_RELIEF_DEPTH;
	const minOff = Math.min(offset, topOffset, endOffset, topEndOffset);
	const maxOff = Math.max(offset, topOffset, endOffset, topEndOffset);
	const folded = topOffset !== offset || endOffset !== offset;
	if (minOff > 0 || folded || scope.context.layerOffset !== 0) {
		return [minOff, maxOff + depth];
	}
	return [Math.min(0, offset), Math.max(0, offset + depth)];
}

/**
 * Computes one or more 8-corner solid slices for a `box` or `band` leaf in world meters.
 * Curved `band` scopes subdivide across every intermediate profile station inside `(y0, y1)`.
 */
export function reliefSegments(scope: Scope): readonly ReliefSegment[] {
	const part = scope.part;
	const depth = part?.depth ?? DEFAULT_RELIEF_DEPTH;
	const off0 = part?.offset ?? 0;
	const offEnd = part?.endOffset ?? off0;
	const offTop = part?.topOffset ?? off0;
	const offTopEnd = offTop + (offEnd - off0);
	const attach = off0 <= 0 && offEnd === off0 && offTop === off0 && scope.context.layerOffset === 0;
	const spanOf = (off: number): readonly [number, number] =>
		attach ? [Math.min(0, off), Math.max(0, off + depth)] : [off, off + depth];

	if (part?.part !== 'band') {
		return [
			{
				corners: boxCorners(scope, spanOf, off0, offEnd, offTop, offTopEnd),
				height: scope.size[1]
			}
		];
	}
	return bandSegments(scope, spanOf, off0, offEnd, offTop, offTopEnd);
}

/** Overall eight corners `[base0..3, top0..3]` of a box or band leaf in world meters. */
export function reliefCorners(scope: Scope): readonly Vec3[] {
	const segs = reliefSegments(scope);
	const first = segs[0].corners;
	const last = segs[segs.length - 1].corners;
	return [...first.slice(0, 4), ...last.slice(4, 8)];
}

function boxCorners(
	scope: Scope,
	spanOf: (off: number) => readonly [number, number],
	off0: number,
	offEnd: number,
	offTop: number,
	offTopEnd: number
): readonly Vec3[] {
	const [b0, f0] = spanOf(off0);
	const [b1, f1] = spanOf(offEnd);
	const [tb0, tf0] = spanOf(offTop);
	const [tb1, tf1] = spanOf(offTopEnd);
	const [width, height] = scope.size;
	const t0 = scope.topOffset;
	const t1 = scope.topOffset + scope.topSpan;
	return [
		scopePoint(scope, 0, 0, b0),
		scopePoint(scope, width, 0, b1),
		scopePoint(scope, width, 0, f1),
		scopePoint(scope, 0, 0, f0),
		scopePoint(scope, t0, height, tb0),
		scopePoint(scope, t1, height, tb1),
		scopePoint(scope, t1, height, tf1),
		scopePoint(scope, t0, height, tf0)
	];
}

function bandSegments(
	scope: Scope,
	spanOf: (off: number) => readonly [number, number],
	off0: number,
	offEnd: number,
	offTop: number,
	offTopEnd: number
): readonly ReliefSegment[] {
	const { profile, y0, y1, uFrac } = scope;
	const edge = scope.context.edgeIndex;
	const widest = widestProfileRing(profile);
	const cuts = bandElevationCuts(profile, y0, y1);
	const worldH = Math.max(1e-6, y1 - y0);
	const lerpFoot = (y: number): readonly Vec2[] => {
		const t = (y - y0) / worldH;
		return sampleBandFoot(
			profile,
			edge,
			widest,
			uFrac,
			y,
			spanOf(off0 + (offTop - off0) * t),
			spanOf(offEnd + (offTopEnd - offEnd) * t)
		);
	};
	const out: ReliefSegment[] = [];
	for (let s = 0; s < cuts.length - 1; s++) {
		const ya = cuts[s];
		const yb = cuts[s + 1];
		out.push({
			corners: [
				...lerpFoot(ya).map(([x, z]): Vec3 => [x, ya, z]),
				...lerpFoot(yb).map(([x, z]): Vec3 => [x, yb, z])
			],
			height: yb - ya
		});
	}
	return out;
}

function bandElevationCuts(
	profile: readonly { readonly y: number }[],
	y0: number,
	y1: number
): number[] {
	const cuts = [y0];
	for (const station of profile) {
		if (station.y > y0 + STATION_EPS && station.y < y1 - STATION_EPS) cuts.push(station.y);
	}
	cuts.push(y1);
	return cuts;
}

function sampleBandFoot(
	profile: Scope['profile'],
	edge: number,
	widest: readonly Vec2[],
	uFrac: readonly [number, number],
	y: number,
	startSpan: readonly [number, number],
	endSpan: readonly [number, number]
): readonly Vec2[] {
	const ring = sampleProfileRing(profile, y);
	const len = ringEdgeLength(ring, edge);
	return bandFootprint(
		ring,
		edge,
		{
			u0: uFrac[0] * len,
			u1: uFrac[1] * len,
			back: startSpan[0],
			front: startSpan[1],
			backEnd: endSpan[0],
			frontEnd: endSpan[1]
		},
		widest
	);
}

function ringEdgeLength(ring: readonly Vec2[], edge: number): number {
	const a = ring[edge];
	const b = ring[(edge + 1) % ring.length];
	return Math.hypot(b[0] - a[0], b[1] - a[1]);
}
