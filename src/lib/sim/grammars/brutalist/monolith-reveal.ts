/** Builds chamfered apertures, projective concrete reveals and floor-owned glazing. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import { type FacadeLod, MaterialRole } from '../facade/facade-types.ts';
import { type ChartRect as Rect, type WallFrame, wallPoint } from './brutalist-frame.ts';
import { ARRIS, patch, WALL } from './brutalist-patch.ts';
import type { BrutalistStreams, SurfacePoint, SurfaceStyle } from './brutalist-writer.ts';
import type { MonolithPlan, Opening, WallPlan } from './monolith-layout.ts';

/** Cast mouth chamfer in meters. */
export const CHAMFER = 0.075;
/** Glass-seat lip beyond the concrete throat, in meters. */
export const REBATE = 0.05;
const FOCUS = 14;
const SILL = 0.175;
const FRAME = 0.06;
const SPANDREL = { role: MaterialRole.spandrel } as const;

/** Shared material, floor spacing and chart of one wall's seats. */
export interface Seat {
	readonly frame: WallFrame;
	readonly streams: BrutalistStreams;
	readonly plan: Pick<MonolithPlan, 'floor' | 'datum'>;
	readonly lod: FacadeLod;
	readonly glass: SurfaceStyle;
}

/** Binds glazing to the wall's fitted pitch and stable light group. */
export function wallSeat(
	frame: WallFrame,
	wall: WallPlan,
	streams: BrutalistStreams,
	plan: MonolithPlan,
	lod: FacadeLod
): Seat {
	return {
		frame,
		streams,
		plan,
		lod,
		glass: glazingStyle(frame.width / Math.max(1, wall.bays), wall.seed)
	};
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

/** Central projection from the bevel plane toward the focus behind the wall. */
export function project(rect: Rect, focus: number, depth: number): Rect {
	const scale = (FOCUS - depth) / (FOCUS - CHAMFER);
	const middle = (rect.low + rect.high) / 2;
	return {
		left: focus + scale * (rect.left - focus),
		right: focus + scale * (rect.right - focus),
		low: middle + scale * (rect.low - middle),
		high: middle + scale * (rect.high - middle)
	};
}

/** Analytical occlusion at distance along the surrounding concrete return. */
export function cavity(distance: number, height: number): number {
	return 0.5 * (1 - distance / Math.hypot(distance, height));
}

/** Closes the deep rectangular opening with an embedded optical pane. */
export function reveal(seat: Seat, opening: Opening, outer: readonly SurfacePoint[]): void {
	const { frame, lod } = seat;
	const inner = project(opening, frame.width / 2, opening.depth);
	const ao = cavity((inner.right - inner.left) * 0.23, opening.depth);
	const cast = rectangle(frame, opening, CHAMFER, cavity(frame.width, CHAMFER));
	const depth = Math.min(frame.clearance * 0.48, Math.max(0.9, opening.depth) + REBATE);
	const inset = expand(inner, REBATE);
	connect(seat, outer, cast, ARRIS);
	if (lod === 0) {
		const throat = rectangle(frame, inner, opening.depth, ao);
		connect(seat, cast, throat, WALL);
		connect(seat, throat, rectangle(frame, inset, depth, ao), WALL);
	} else {
		connect(seat, cast, rectangle(frame, inset, depth, ao), WALL);
	}
	glaze(seat, inset, depth, ao);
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
		connect(seat, mouths[i], inner, SPANDREL);
		streams.glass.strip(inner, glass);
	}
}

function connect(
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

/** Detects a floor slice that would weld two corners of a glazing triangle. */
export function narrowGlazingCut(face: readonly Vector2[], y: number): boolean {
	let left = Infinity;
	let right = -Infinity;
	for (let i = 0; i < 3; i++) {
		const start = face[i];
		const end = face[(i + 1) % 3];
		if (start.y < y === end.y < y) continue;
		const x = start.x + ((end.x - start.x) * (y - start.y)) / (end.y - start.y);
		left = Math.min(left, x);
		right = Math.max(right, x);
	}
	return right >= left && right - left < 0.00004;
}
