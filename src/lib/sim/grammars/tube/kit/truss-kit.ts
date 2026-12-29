/** Parallel-chord roof trusses. */

import type { TubeBrush } from '../core/tube-brush.ts';
import type { Point } from '../core/tube-types.ts';
import type { TubePaint } from '../tube-paints.ts';
import { BRACE_SIDES, HUB_SIDES } from './frame-kit.ts';
import { pipe } from './pipe.ts';

/** Truss that stands on a roof. */
export interface Truss {
	/** Both ends at roof height. */
	readonly from: Point;
	readonly to: Point;
	/** Height of the upper chord. */
	readonly y1: number;
	readonly radius: number;
	readonly paint: TubePaint;
}

/** Length of one truss panel in meters. */
const TRUSS_PANEL = 2.4;
/** Height of the lower truss chord above the roof in meters. */
export const LOWER_CHORD = 0.3;

/** Two chords on end posts with a zigzag web; far away, one beam that lies on the roof. */
export function roofTruss(brush: TubeBrush, { from, to, y1, radius, paint }: Truss): void {
	const style = { paint, radius, sides: HUB_SIDES[brush.lod] };
	const at = (t: number, y: number): Point => [
		from[0] + (to[0] - from[0]) * t,
		y,
		from[2] + (to[2] - from[2]) * t
	];
	const y0 = from[1];
	if (brush.lod === 2) {
		pipe(brush, [at(0, y0 + radius), at(1, y0 + radius)], { ...style, hasCaps: false });
		return;
	}
	const low = y0 + LOWER_CHORD;
	for (const y of [low, y1]) pipe(brush, [at(0, y), at(1, y)], style);
	for (const t of [0, 1]) pipe(brush, [at(t, y0), at(t, y1)], style);
	if (brush.lod > 0) return;
	const length = Math.hypot(to[0] - from[0], to[2] - from[2]);
	// An even number of panels keeps the web symmetric.
	const panels = Math.max(1, Math.round(length / TRUSS_PANEL / 2)) * 2;
	const web = { paint, radius: radius * 0.6, sides: BRACE_SIDES[1], hasCaps: false };
	for (let i = 0; i < panels; i++) {
		const [start, end] = i % 2 ? [y1, low] : [low, y1];
		pipe(brush, [at(i / panels, start), at((i + 1) / panels, end)], web);
	}
}
