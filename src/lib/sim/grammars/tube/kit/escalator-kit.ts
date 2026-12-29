/** Glazed caterpillar escalator with rings, hangers and a bridge at both landings. */

import type { TubeBrush } from '../core/tube-brush.ts';
import type { Point } from '../core/tube-types.ts';
import { mixPoint } from '../core/vector-math.ts';
import { PAINT, steelPaint, type TubePaint } from '../tube-paints.ts';
import { TUBE_COLOR } from '../tube-surfaces.ts';
import { collar } from './duct-kit.ts';
import { pipe } from './pipe.ts';
import { bridge } from './shaft-kit.ts';

/** Diagonal glazed tube that climbs floor by floor along a wall. */
export interface EscalatorTube {
	/** Axis with level landings at both ends, from `planEscalator()`. */
	readonly path: readonly Point[];
	/** Positions of the bridges at the foot and at the exit. */
	readonly bridges: readonly [foot: number, exit: number];
	/** Points on the axis that hang from the building. */
	readonly hangers: readonly Point[];
	readonly radius: number;
	/** Paint of rings and hangers. */
	readonly paint: TubePaint;
}

/** Height of the tube axis above a floor in radii. */
export const ESCALATOR_LIFT = 1.1;
/** Distance between two rings in meters, and their radius relative to the tube before the flange. */
const RING_SPACING = 1.7;
const RING = 0.89;

/** Caterpillar tube with rings and a red belly, bridged to the building at both landings. */
export function escalatorTube(brush: TubeBrush, escalator: EscalatorTube): void {
	const { path, bridges, hangers, radius, paint } = escalator;
	const z = path[0][2];
	pipe(brush, path, { paint: PAINT.capsule, radius });
	const lowered = path.map(([x, y]): Point => [x, y - radius * 0.22, z]);
	pipe(brush, lowered, { paint: steelPaint(TUBE_COLOR.red), radius: radius * 0.92 });
	if (brush.lod === 2) return;
	for (const [x, y] of hangers) brush.bar(paint, [x, y - radius, 0], [x, y - radius, z], 0.14, 0.2);
	const heights = [path[0][1], path[path.length - 1][1]];
	bridges.forEach((x, i) => {
		bridge(brush, { x, z, radius }, heights[i] - radius * ESCALATOR_LIFT, Infinity);
	});
	if (brush.hasJoints) escalatorRings(brush, escalator);
}

function escalatorRings(brush: TubeBrush, { path, radius, paint }: EscalatorTube): void {
	const ends = [path[0], path[path.length - 1]];
	for (const end of ends) collar(brush, end, [1, 0, 0], radius * RING, paint);
	path.slice(1).forEach((to, i) => {
		const from = path[i];
		const direction: Point = [to[0] - from[0], to[1] - from[1], 0];
		const count = Math.max(1, Math.round(Math.hypot(...direction) / RING_SPACING));
		for (let k = 0; k < count; k++)
			collar(brush, mixPoint(from, to, (k + 0.5) / count), direction, radius * RING, paint);
	});
}
