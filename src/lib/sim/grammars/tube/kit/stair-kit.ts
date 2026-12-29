/** External zigzag steel stairs with two lanes, landings, stringers and railings. */

import type { TubeBrush } from '../core/tube-brush.ts';
import type { Point } from '../core/tube-types.ts';
import { PAINT, type TubePaint } from '../tube-paints.ts';
import { pipe } from './pipe.ts';

/** Stair tower in front of a wall. */
export interface ZigzagStair {
	/** Outer ends of the landings along the wall. */
	readonly x0: number;
	readonly x1: number;
	/** Inner edge of the inner lane. */
	readonly z: number;
	/** Heights of the foot and of every landing. */
	readonly levels: readonly number[];
	readonly paint: TubePaint;
}

/** One flight between two landings. */
interface Flight {
	readonly from: Point;
	readonly to: Point;
}

/** Width of a lane and the gap between both lanes in meters. */
const LANE = 1.1;
const GAP = 0.12;
/** Depth of the whole tower in meters. */
export const STAIR_DEPTH = LANE * 2 + GAP;
/** Length of a landing along the wall in meters. */
export const LANDING = 1.3;
const RAILING = 1.05;
const RISER = 0.27;

/** Zigzag stair whose landings bridge back to the wall. */
export function zigzagStair(brush: TubeBrush, stair: ZigzagStair): void {
	const { x0, x1, z, levels, paint } = stair;
	const [left, right] = [x0 + LANDING, x1 - LANDING];
	for (let k = 0; k + 1 < levels.length; k++) {
		const isRight = k % 2 === 0;
		const lane = z + LANE / 2 + (k % 2) * (LANE + GAP);
		const [start, end] = isRight ? [left, right] : [right, left];
		flight(brush, paint, { from: [start, levels[k], lane], to: [end, levels[k + 1], lane] });
		landing(brush, stair, [isRight ? right : x0, levels[k + 1]], isRight);
	}
	if (brush.lod < 2) cornerPosts(brush, stair);
}

/** Four posts at the outer corners of the tower. */
function cornerPosts(brush: TubeBrush, { x0, x1, z, levels, paint }: ZigzagStair): void {
	const top = levels[levels.length - 1] + RAILING;
	const feet = [x0, x1].flatMap((x) => [z, z + STAIR_DEPTH].map((depth) => [x, depth] as const));
	for (const [x, depth] of feet) {
		const path: Point[] = [
			[x, levels[0], depth],
			[x, top, depth]
		];
		pipe(brush, path, { paint, radius: 0.07, sides: 4 });
	}
}

/** Treads between two stringers with handrails; one sloped slab at a distance. */
function flight(brush: TubeBrush, paint: TubePaint, { from, to }: Flight): void {
	const at = ([x, y, z]: Point, dy: number, dz: number): Point => [x, y + dy, z + dz];
	if (brush.lod > 0) brush.bar(PAINT.grate, at(from, -0.1, 0), at(to, -0.1, 0), LANE, 0.12);
	if (brush.lod === 2) return;
	for (const side of [-LANE / 2, LANE / 2]) {
		brush.bar(paint, at(from, -0.1, side), at(to, -0.1, side), 0.06, 0.26);
		brush.bar(paint, at(from, RAILING, side), at(to, RAILING, side), 0.05, 0.05);
	}
	if (brush.lod === 0) treads(brush, { from, to });
}

function treads(brush: TubeBrush, { from, to }: Flight): void {
	const count = Math.max(2, Math.round((to[1] - from[1]) / RISER));
	const run = (to[0] - from[0]) / count;
	const half = Math.abs(run) / 2;
	const [z0, z1] = [from[2] - LANE / 2, from[2] + LANE / 2];
	for (let i = 0; i < count; i++) {
		const x = from[0] + run * (i + 0.5);
		const y = from[1] + ((to[1] - from[1]) * (i + 0.5)) / count;
		brush.box(PAINT.grate, { x0: x - half, x1: x + half, y0: y - 0.04, y1: y, z0, z1 });
	}
}

/** Deck over both lanes with a bridge to the wall, railed at its free edges. */
function landing(
	brush: TubeBrush,
	{ z, paint }: ZigzagStair,
	[x, y]: readonly [number, number],
	isRight: boolean
): void {
	const front = z + STAIR_DEPTH;
	brush.box(PAINT.grate, { x0: x, x1: x + LANDING, y0: y - 0.1, y1: y, z0: 0, z1: front });
	if (brush.lod === 2) return;
	const outer = isRight ? x + LANDING : x;
	const heights = brush.lod === 0 ? [RAILING, RAILING / 2] : [RAILING];
	for (const height of heights) {
		brush.bar(paint, [outer, y + height, 0], [outer, y + height, front], 0.05, 0.05);
		brush.bar(paint, [x, y + height, front], [x + LANDING, y + height, front], 0.05, 0.05);
	}
}
