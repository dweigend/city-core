/** One continuous rib profile from round flutes and silos to creased pleats, extruded upright. */

import type { TubeBrush } from '../core/tube-brush.ts';
import type { Corner, Point } from '../core/tube-types.ts';
import { normalize } from '../core/vector-math.ts';
import type { TubePaint } from '../tube-paints.ts';

/** Point of a plan profile, with an optional smooth normal in plan. */
export interface RibStation {
	readonly x: number;
	readonly z: number;
	readonly normal?: Point;
	/** Starts a new convex rib whose top and bottom are closed on their own. */
	readonly isRibStart: boolean;
}

/** Equal ribs over a horizontal span. */
export interface RibSpec {
	readonly x0: number;
	readonly x1: number;
	readonly count: number;
	readonly depth: number;
	/** From round arches (`0`) to trapezoid pleats (`1`). */
	readonly fold: number;
	/** Facets per rib. */
	readonly steps: number;
}

/** Fold from which ribs keep creased edges. */
const CREASE = 0.5;
/** Share of a pleat that rises to its crest. */
const PLEAT_RISE = 0.24;

/** Ribs side by side; each one starts and ends on the wall plane. */
export function ribProfile({ x0, x1, count, depth, fold, steps }: RibSpec): RibStation[] {
	const half = (x1 - x0) / count / 2;
	return Array.from({ length: count * (steps + 1) }, (_, i) => {
		const t = (i % (steps + 1)) / steps;
		const center = x0 + (Math.floor(i / (steps + 1)) * 2 + 1) * half;
		const [cos, sin] = [Math.cos(t * Math.PI), Math.max(0, Math.sin(t * Math.PI))];
		const crest = Math.min(1, Math.min(t, 1 - t) / PLEAT_RISE);
		const across = -cos * (1 - fold) + (t * 2 - 1) * fold;
		return {
			x: center + half * across,
			z: depth * (sin * (1 - fold) + crest * fold),
			normal: fold < CREASE ? normalize([-cos / half, 0, sin / depth]) : undefined,
			isRibStart: i % (steps + 1) === 0
		};
	});
}

/** Extrudes a profile from `y0` to `y1` and closes every rib down to the wall plane. */
export function extrudeRibs(
	brush: TubeBrush,
	paint: TubePaint,
	profile: readonly RibStation[],
	[y0, y1]: readonly [bottom: number, top: number]
): void {
	let rib: RibStation[] = [];
	profile.forEach((station, i) => {
		rib.push(station);
		const next = profile[i + 1];
		if (next && !next.isRibStart) {
			const corner = ({ x, z, normal }: RibStation, y: number): Corner => ({
				at: [x, y, z],
				normal
			});
			const quad = [corner(station, y0), corner(next, y0), corner(next, y1), corner(station, y1)];
			brush.polygon(paint, quad);
			return;
		}
		closeRib(brush, paint, rib, [y0, y1]);
		rib = [];
	});
}

/** Fans the top and bottom of one convex rib. */
function closeRib(
	brush: TubeBrush,
	paint: TubePaint,
	rib: readonly RibStation[],
	[y0, y1]: readonly [bottom: number, top: number]
): void {
	const at = ({ x, z }: RibStation, y: number): Point => [x, y, z];
	for (let i = 1; i + 1 < rib.length; i++) {
		const [a, b, c] = [rib[0], rib[i], rib[i + 1]];
		brush.face(paint, at(a, y1), at(b, y1), at(c, y1));
		brush.face(paint, at(a, y0), at(c, y0), at(b, y0));
	}
}
