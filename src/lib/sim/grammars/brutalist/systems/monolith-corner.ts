/** Joins two facade notches into a single habitable corner cut. */

import type { ChartRect as Rect } from '../../facade/convex-cell.ts';
import type { FacadeLod } from '../../facade/facade-types.ts';
import { type SurfacePoint, type WallFrame, wallPoint } from '../core/brutalist-frame.ts';
import { ARRIS, WALL } from '../core/brutalist-patch.ts';
import type { TierDesign } from '../core/brutalist-tier.ts';
import type { BrutalistStreams, SurfaceStyle } from '../core/brutalist-writer.ts';
import { cavity, expand, glaze, REBATE } from '../core/glazing-seat.ts';
import { type Corner, type Floors, type MonolithPlan, PHI } from './monolith-plan.ts';
import { CHAMFER, project, wallSeat } from './monolith-reveal.ts';

const RIGHT_ANGLE = 1e-6;

type Pair = readonly [WallFrame, WallFrame];
type Span = { readonly base: readonly SurfacePoint[]; readonly head: readonly SurfacePoint[] };

/** Emits the cut's continuous sill, soffit and splayed jambs and joins them to two panes. */
export function cornerReveal(
	streams: BrutalistStreams,
	frames: readonly WallFrame[],
	plan: MonolithPlan,
	lod: FacadeLod
): void {
	const { corner } = plan;
	if (!corner) return;
	const first = corner.index;
	const second = (first + 1) % frames.length;
	const pair = [frames[first], frames[second]] as const;
	const depth = corner.first.depth;
	const seat = Math.max(0.9, depth) + REBATE;
	const outer = span(pair, corner, 0, CHAMFER, CHAMFER);
	const bevel = span(pair, corner, CHAMFER, CHAMFER, 0);
	const end = span(pair, corner, seat, depth, REBATE);
	connect(streams, outer, bevel, ARRIS);
	const throat = lod === 0 ? span(pair, corner, depth, depth, 0) : bevel;
	if (lod === 0) connect(streams, bevel, throat, WALL);
	connect(streams, throat, end, WALL);
	const [front, side] = seatBounds(pair, corner, seat, depth, REBATE);
	const ao = cavity(1.35, seat);
	glaze(wallSeat(pair[0], plan.walls[first], streams, plan, lod), front, seat, ao);
	glaze(wallSeat(pair[1], plan.walls[second], streams, plan, lod), side, seat, ao);
}

function seatBounds(
	pair: Pair,
	corner: Corner,
	depth: number,
	projection: number,
	margin: number
): [Rect, Rect] {
	const first = expand(project(corner.first, pair[0].width / 2, projection), margin);
	const second = expand(project(corner.second, pair[1].width / 2, projection), margin);
	return [
		{ ...first, right: pair[0].width - depth },
		{ ...second, left: depth }
	];
}

function span(pair: Pair, corner: Corner, depth: number, projection: number, margin: number): Span {
	const [front, side] = seatBounds(pair, corner, depth, projection, margin);
	const ao = depth === 0 ? 0 : cavity(1.35, depth);
	const row = (y: number) => [
		wallPoint(pair[0], front.left, y, depth, ao),
		wallPoint(pair[0], front.right, y, depth, ao),
		wallPoint(pair[1], side.right, y, depth, ao)
	];
	return { base: row(front.low), head: row(front.high) };
}

function connect(
	{ opaque }: BrutalistStreams,
	outer: Span,
	inner: Span,
	style: SurfaceStyle
): void {
	const { base, head } = outer;
	const { base: sill, head: soffit } = inner;
	for (let i = 0; i < 2; i++) {
		const j = i + 1;
		opaque.strip([base[i], base[j], sill[j], sill[i]], style);
		opaque.strip([head[j], head[i], soffit[i], soffit[j]], style);
	}
	opaque.strip([head[0], base[0], sill[0], soffit[0]], style);
	opaque.strip([base[2], head[2], soffit[2], sill[2]], style);
}
/** Selects a public right-angled outside corner and reserves a floor-aligned room across its two walls. */
export function cornerRoom(
	frames: readonly WallFrame[],
	design: TierDesign,
	floors: Floors
): Corner | undefined {
	if (!design.cut || floors.count < 2) return;
	const index = frames.findIndex((wall, i) => {
		const next = frames[(i + 1) % frames.length];
		return (
			wall.end.sin > 0 &&
			Math.abs(wall.end.cos) < RIGHT_ANGLE &&
			!wall.party &&
			!next.party &&
			Math.min(wall.width, next.width) >= 8 &&
			Math.min(wall.clearance, next.clearance) >= 2.5
		);
	});
	if (index < 0) return;
	const first = frames[index];
	const second = frames[(index + 1) % frames.length];
	const depth = Math.min(design.depth, first.clearance * 0.4, second.clearance * 0.4);
	const share = 0.43 + (0.72 - design.solid) * 0.45;
	const high = floors.start + floors.count * floors.pitch;
	const low = high - Math.min(4, floors.count, Math.max(3, design.order)) * floors.pitch;
	const span = Math.max((second.width * share) / PHI, depth + 0.85);
	return {
		index,
		first: { left: first.width * (1 - share), right: first.width, high, low, depth },
		second: { left: 0, right: span, high, low, depth }
	};
}
