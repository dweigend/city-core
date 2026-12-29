/** Duct organs: collars, clamps, wall brackets and bent ducts with stepped radii. */

import type { TubeBrush } from '../core/tube-brush.ts';
import type { Point } from '../core/tube-types.ts';
import { PAINT, type TubePaint } from '../tube-paints.ts';
import { bendPath } from './bend-path.ts';
import { PIPE_SIDES, pipe } from './pipe.ts';

/** Duct along a polyline whose radius may change from point to point. */
export interface BentDuct {
	readonly path: readonly Point[];
	/** Radius in meters at every path point. */
	readonly radii: readonly number[];
	readonly paint: TubePaint;
	/** Uses coarse 45° mitres instead of smooth elbows. */
	readonly isFaceted: boolean;
	/** Radius of the last two bends in meters, for hairpins; all others use `BEND` tube radii. */
	readonly crest?: number;
}

/** Radius of a regular bend in tube radii. */
const BEND = 2.2;
/** Sides of a collar, half its length in meters and its radius relative to the pipe. */
const COLLAR_SIDES = 8;
const COLLAR_HALF = 0.05;
const FLANGE = 1.18;

/** Flange ring around a pipe at `center`. */
export function collar(
	brush: TubeBrush,
	center: Point,
	direction: Point,
	radius: number,
	paint: TubePaint = PAINT.hardware
): void {
	const half = COLLAR_HALF / Math.hypot(...direction);
	const at = (side: number): Point => [
		center[0] + direction[0] * half * side,
		center[1] + direction[1] * half * side,
		center[2] + direction[2] * half * side
	];
	const sides = Math.min(COLLAR_SIDES, PIPE_SIDES[brush.lod]);
	pipe(brush, [at(-1), at(1)], { paint, radius: radius * FLANGE, sides });
}

/** Flat clamp around all parallel upright pipes between the outer axes `from` and `to`. */
export function bundleClamp(brush: TubeBrush, from: Point, to: Point, radius: number): void {
	const reach = radius * FLANGE;
	brush.box(PAINT.hardware, {
		x0: Math.min(from[0], to[0]) - reach,
		x1: Math.max(from[0], to[0]) + reach,
		y0: from[1] - COLLAR_HALF,
		y1: from[1] + COLLAR_HALF,
		z0: from[2] - reach,
		z1: from[2] + reach
	});
}

/** Horizontal stand-off from the wall to a pipe at `center`. */
export function wallBracket(brush: TubeBrush, [x, y, z]: Point, radius: number): void {
	const half = Math.min(0.06, radius / 3);
	const box = { x0: x - half, x1: x + half, y0: y - half, y1: y + half, z0: 0, z1: z - radius / 2 };
	brush.box(PAINT.hardware, box);
}

/** Pipe with rounded or mitred bends; every arc keeps the radius of its corner. */
export function bentDuct(brush: TubeBrush, duct: BentDuct): void {
	const { path, radii, paint, isFaceted, crest } = duct;
	const points: Point[] = [];
	const widths: number[] = [];
	path.forEach((corner, i) => {
		const [before, after] = [path[i - 1], path[i + 1]];
		const isCrest = crest !== undefined && i >= path.length - 3;
		const style = { radius: isCrest ? crest : radii[i] * BEND, isFaceted };
		const isEnd = !before || !after;
		const arc = isEnd ? [corner] : bendPath([before, corner, after], style, brush.lod).slice(1, -1);
		for (const point of arc) {
			points.push(point);
			widths.push(radii[i]);
		}
	});
	pipe(brush, points, { paint, radius: widths, hasCaps: brush.lod < 2 });
}
