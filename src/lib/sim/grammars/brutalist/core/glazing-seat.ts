/** Fits floor-owned panes and concrete returns into wall and fold openings. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { ChartRect as Rect } from '../../facade/convex-cell.ts';
import { type FacadeLod, MaterialRole } from '../../facade/facade-types.ts';
import { type SurfacePoint, type WallFrame, wallPoint } from './brutalist-frame.ts';
import { patch } from './brutalist-patch.ts';
import type { BrutalistStreams, SurfaceStyle } from './brutalist-writer.ts';

/** Glass-seat lip beyond the concrete throat, in meters. */
export const REBATE = 0.05;

/** Least distance in meters between facing walls, which keeps a collapsed rim from full occlusion. */
const MIN_DISTANCE = 0.001;
/** Largest depth of a ground storey loggia in meters, and as a share of the wall clearance. */
const LOGGIA_DEPTH = 1.7;
const LOGGIA_SHARE = 0.28;
const SILL = 0.175;
const FRAME = 0.06;
const SPANDREL = { role: MaterialRole.spandrel } as const;

/** Shared material, floor spacing and chart of one wall's seats. */
export interface Seat {
	readonly frame: WallFrame;
	readonly streams: BrutalistStreams;
	readonly plan: { readonly floor: number; readonly datum: number };
	readonly lod: FacadeLod;
	readonly glass: SurfaceStyle;
}

/** Encodes the metric glazing pitch and a stable lighting seed. */
export function glazingStyle(pitch: number, seed: number): SurfaceStyle {
	return { role: MaterialRole.glass, pitch, key: (seed >>> 8) / 2 ** 24 };
}

/** Expands one rectangle in its chart. */
export function expand(rect: Rect, margin: number): Rect {
	return {
		left: rect.left - margin,
		right: rect.right + margin,
		low: rect.low - margin,
		high: rect.high + margin
	};
}

/** Depth in meters of the shaded loggia between the ground piers. */
export function loggiaDepth(clearance: number): number {
	return Math.min(LOGGIA_DEPTH, clearance * LOGGIA_SHARE);
}

/** Four canonical wall stations, starting at the bottom of the leading jamb. */
export function rectangle(frame: WallFrame, rect: Rect, depth = 0, ao = 0): SurfacePoint[] {
	return [
		wallPoint(frame, rect.left, rect.low, depth, ao),
		wallPoint(frame, rect.right, rect.low, depth, ao),
		wallPoint(frame, rect.right, rect.high, depth, ao),
		wallPoint(frame, rect.left, rect.high, depth, ao)
	];
}

/** Six stations for a flat-topped arcade with clipped shoulders. */
export function archSeat(frame: WallFrame, rect: Rect, depth: number, ao: number): SurfacePoint[] {
	const { left, right, low, high } = rect;
	const rise = Math.min((right - left) * 0.26, (high - low) * 0.27);
	return [
		wallPoint(frame, left, low, depth, ao),
		wallPoint(frame, right, low, depth, ao),
		wallPoint(frame, right, high - rise, depth, ao),
		wallPoint(frame, right - rise, high, depth, ao),
		wallPoint(frame, left + rise, high, depth, ao),
		wallPoint(frame, left, high - rise, depth, ao)
	];
}

/** Analytical occlusion at distance along the surrounding concrete return, 0 without any extent. */
export function cavity(distance: number, height: number): number {
	const reach = Math.hypot(distance, height);
	return reach > 0 ? 0.5 * (1 - distance / reach) : 0;
}

/** Occlusion in [0, 1) at a depth inside an aperture, whose reveal lies between two facing walls. */
export function apertureCavity(distance: number, depth: number): number {
	return 2 * cavity(Math.max(distance, MIN_DISTANCE), depth);
}

/**
 * Distance in meters at which the walls of an aperture shade its reveal: the area of its planar rim
 * over its perimeter. This is half the width of a long slot and a quarter of the side of a square,
 * and 0 for a rim that is empty or collapsed.
 */
export function rimDistance(rim: readonly SurfacePoint[]): number {
	const doubled = new Vector3();
	let perimeter = 0;
	for (const [i, { point }] of rim.entries()) {
		const next = rim[(i + 1) % rim.length].point;
		perimeter += point.distanceTo(next);
		const arm = point.clone().sub(rim[0].point);
		doubled.add(arm.cross(next.clone().sub(rim[0].point)));
	}
	return perimeter > 0 ? doubled.length() / 2 / perimeter : 0;
}

/** Closes a seated pane; at LOD 0 every floor is bounded by a cast-in opaque slab band. */
export function glaze(seat: Seat, rect: Rect, depth: number, ao: number): void {
	const { frame, streams, lod, glass } = seat;
	const rim = rectangle(frame, rect, depth, ao);
	const panes = lod === 0 ? floorPanes(rect, seat.plan, glass.pitch ?? frame.width) : [];
	if (!panes.length) {
		streams.glass.strip(rim, glass);
		return;
	}
	const mouths = panes.map((pane) => rectangle(frame, pane, depth, ao));
	patch(streams.opaque, rim, mouths, frame.normal, SPANDREL);
	for (const [i, pane] of panes.entries()) {
		const paneDepth = Math.min(depth + REBATE, frame.clearance * 0.49);
		const inner = rectangle(frame, pane, paneDepth, ao);
		connectSeat(seat, mouths[i], inner, SPANDREL);
		streams.glass.strip(inner, glass);
	}
}

/** Joins matching rectangular rims around a pane or reveal. */
export function connectSeat(
	seat: Seat,
	outer: readonly SurfacePoint[],
	inner: readonly SurfacePoint[],
	style: SurfaceStyle
): void {
	for (let i = 0; i < 4; i++) {
		const j = (i + 1) % 4;
		seat.streams.opaque.strip([outer[i], outer[j], inner[j], inner[i]], style);
	}
}

function floorPanes(rect: Rect, { floor, datum }: Seat['plan'], bay: number): Rect[] {
	const { left, right, low, high } = expand(rect, -FRAME);
	if (right - left < 0.1 || high - low < 0.2) return [];
	const first = Math.floor((low - datum) / floor);
	const last = Math.ceil((high - datum) / floor);
	if (last - first > 8) return [];
	const ranges: Rect[] = [];
	for (let i = first; i < last; i++) {
		const bottom = Math.max(low, datum + i * floor + SILL);
		const top = Math.min(high, datum + (i + 1) * floor - SILL);
		if (top - bottom >= 0.12) ranges.push({ left, right, low: bottom, high: top });
	}
	const count = Math.min(6, Math.max(1, Math.round((right - left) / bay)));
	if (count === 1) return ranges;
	const pitch = (right - left) / count;
	return ranges.flatMap((pane) =>
		Array.from({ length: count }, (_, i) => ({
			...pane,
			left: i === 0 ? left : left + i * pitch + FRAME / 2,
			right: i === count - 1 ? right : left + (i + 1) * pitch - FRAME / 2
		}))
	);
}
