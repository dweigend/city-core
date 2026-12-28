/** Builds chamfered apertures, projective concrete reveals and floor-owned glazing. */

import type { ChartRect as Rect } from '../../facade/convex-cell.ts';
import type { FacadeLod } from '../../facade/facade-types.ts';
import type { SurfacePoint, WallFrame } from '../core/brutalist-frame.ts';
import { ARRIS, WALL } from '../core/brutalist-patch.ts';
import type { BrutalistStreams } from '../core/brutalist-writer.ts';
import {
	cavity,
	connectSeat,
	expand,
	glaze,
	glazingStyle,
	REBATE,
	rectangle,
	type Seat
} from '../core/glazing-seat.ts';
import type { MonolithPlan, Opening, WallPlan } from './monolith-plan.ts';

/** Cast mouth chamfer in meters. */
export const CHAMFER = 0.075;
const FOCUS = 14;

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

/** Closes the deep rectangular opening with an embedded optical pane. */
export function reveal(seat: Seat, opening: Opening, outer: readonly SurfacePoint[]): void {
	const { frame, lod } = seat;
	const inner = project(opening, frame.width / 2, opening.depth);
	const ao = cavity((inner.right - inner.left) * 0.23, opening.depth);
	const cast = rectangle(frame, opening, CHAMFER, cavity(frame.width, CHAMFER));
	const depth = Math.min(frame.clearance * 0.48, Math.max(0.9, opening.depth) + REBATE);
	const inset = expand(inner, REBATE);
	connectSeat(seat, outer, cast, ARRIS);
	if (lod === 0) {
		const throat = rectangle(frame, inner, opening.depth, ao);
		connectSeat(seat, cast, throat, WALL);
		connectSeat(seat, throat, rectangle(frame, inset, depth, ao), WALL);
	} else {
		connectSeat(seat, cast, rectangle(frame, inset, depth, ao), WALL);
	}
	glaze(seat, inset, depth, ao);
}
