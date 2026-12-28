/** Compression lines of the bamboo arches: true parabolas and pointed catenaries. */

import { type ArchSpan, type Point2, parabola, trace } from '../core/eco-curve.ts';

/** Arch below a tie beam, in meters. */
export interface ArchOpening extends ArchSpan {
	/** Underside of the tie beam. */
	readonly top: number;
	/** Two catenary branches that meet in a point, instead of one parabola. */
	readonly isPointed: boolean;
}

/** Slack of both catenary branches: half span over catenary constant. */
const SLACK = 2.2;
/** Share of the catenary that the point cuts away around its vertex. */
const POINT = 0.3;

/** Samples the arch with `count` segments; an even count keeps the crown. */
export function archPath(opening: ArchOpening, count: number): Point2[] {
	const { x0, x1, y0, rise, isPointed } = opening;
	const segments = count + (count % 2);
	if (!isPointed) return parabola(opening, segments);
	const fall = (side: number) => Math.cosh(SLACK) - Math.cosh(SLACK * side);
	return trace(segments, (t): Point2 => {
		const side = POINT + (1 - POINT) * Math.abs(2 * t - 1);
		return [x0 + (x1 - x0) * t, y0 + (rise * fall(side)) / fall(POINT)];
	});
}

/** Height of a sampled arch at wall position `x`; its ends continue level. */
export function archHeight(path: readonly Point2[], x: number): number {
	const next = path.findIndex(([end]) => end >= x);
	if (next === 0) return path[0][1];
	if (next < 0) return path[path.length - 1][1];
	const [[xa, ya], [xb, yb]] = [path[next - 1], path[next]];
	return ya + ((yb - ya) * (x - xa)) / (xb - xa);
}
