/** Seats floor-owned glass between the rails of a recessed fold bay. */

import type { ChartRect } from '../../facade/convex-cell.ts';
import { radialNormal, type SurfacePoint, type WallFrame } from './brutalist-frame.ts';
import { patch, WALL } from './brutalist-patch.ts';
import { CORNER_WEB, cornerSlope } from './brutalist-ring.ts';
import type { BrutalistWriter } from './brutalist-writer.ts';
import type { FoldSite, FoldWall } from './fold-site.ts';
import { archSeat, cavity, glaze, loggiaDepth, rectangle } from './glazing-seat.ts';

/** Narrowest pane in meters that a bay still seats; a tighter one stays solid. */
const MIN_PANE = 0.12;

/** Both rails of one bay, sampled on every course from the bottom up. */
type Span = readonly (readonly [SurfacePoint, SurfacePoint])[];

/** Stations that stay between both jambs on every row, so that a leaning bay seats a plumb pane. */
function clearSpan(span: Span): { left: number; right: number } {
	const left = span.reduce((most, [{ u }]) => Math.max(most, u), -Infinity);
	const right = span.reduce((least, [, { u }]) => Math.min(least, u), Infinity);
	const jamb = Math.min(0.06, (right - left) * 0.13);
	return { left: left + jamb, right: right - jamb };
}

/**
 * Seats one plumb pane between two station rails; a bay without room for it returns false. A `loggia`
 * sets the glass as deep as the ground storey allows, an arcade also clips its shoulders.
 */
export function foldPane(
	site: FoldSite,
	wall: FoldWall,
	span: Span,
	place?: 'loggia' | 'arcade'
): boolean {
	const clear = clearSpan(span);
	if (clear.right - clear.left < MIN_PANE) return false;
	const { frame, glass } = wall;
	const [lowerLeft] = span[0];
	const [upperLeft] = span[span.length - 1];
	const sill = Math.min(0.075, (upperLeft.point.y - lowerLeft.point.y) * 0.13);
	const rect = {
		...clear,
		low: lowerLeft.point.y - frame.origin.y + sill,
		high: upperLeft.point.y - frame.origin.y - sill
	};
	const recess = span
		.flat()
		.reduce((most, station) => Math.max(most, chartDepth(frame, station)), 0);
	const seat = Math.min(0.28, frame.clearance * 0.065);
	const depth = place ? Math.max(recess + seat, loggiaRoom(frame, rect)) : recess + seat;
	const occlusion = cavity((rect.right - rect.left) * 0.4, depth);
	const rim =
		place === 'arcade'
			? archSeat(frame, rect, depth, occlusion)
			: rectangle(frame, rect, depth, occlusion);
	paneReturns(site.streams.opaque, span, rim);
	const facing = radialNormal(frame, (rect.left + rect.right) / 2);
	if (place === 'arcade') patch(site.streams.glass, rim, [], facing, glass);
	else glaze({ frame, streams: site.streams, plan: site, lod: 1, glass }, rect, depth, occlusion);
	return true;
}

/** Depth in meters of a loggia that stays clear of the loggias around both wall corners. */
function loggiaRoom(
	{ start, end, width, clearance }: WallFrame,
	{ left, right }: ChartRect
): number {
	const room = (span: number, slope: number) =>
		slope > 0 ? (span - CORNER_WEB) / slope : Infinity;
	const before = room(left, cornerSlope(start, false));
	return Math.min(loggiaDepth(clearance), before, room(width - right, cornerSlope(end, false)));
}

/** Depth of a station behind the wall plane or behind the circle of a drum. */
function chartDepth({ origin, normal, circle }: WallFrame, { point }: SurfacePoint): number {
	if (circle)
		return circle.radius - Math.hypot(point.x - circle.center.x, point.z - circle.center.z);
	return (origin.x - point.x) * normal.x + (origin.z - point.z) * normal.z;
}

function paneReturns(opaque: BrutalistWriter, span: Span, rim: readonly SurfacePoint[]): void {
	const [lowerLeft, lowerRight] = span[0];
	const [upperLeft, upperRight] = span[span.length - 1];
	const seatLeft = rim[rim.length - 1];
	opaque.strip([lowerLeft, lowerRight, rim[1], rim[0]], WALL);
	if (rim.length === 4) opaque.strip([upperRight, upperLeft, seatLeft, rim[2]], WALL);
	else {
		opaque.strip([upperRight, upperLeft, rim[4], rim[3]], WALL);
		opaque.strip([upperRight, rim[3], rim[2]], WALL);
		opaque.strip([upperLeft, seatLeft, rim[4]], WALL);
	}
	jambReturn(
		opaque,
		span.map(([, right]) => right),
		rim[1],
		rim[2]
	);
	jambReturn(opaque, span.map(([left]) => left).reverse(), seatLeft, rim[0]);
}

function jambReturn(
	writer: BrutalistWriter,
	edge: readonly SurfacePoint[],
	start: SurfacePoint,
	end: SurfacePoint
): void {
	const pivot = Math.floor((edge.length - 1) / 2);
	for (let i = 0; i < edge.length - 1; i++)
		writer.strip([edge[i], edge[i + 1], i < pivot ? start : end], WALL);
	writer.strip([edge[pivot], end, start], WALL);
}
