/** Rooftop organs: plant rooms, ridged monitors, maintenance cranes and antenna masts. */

import type { TubeBrush } from '../core/tube-brush.ts';
import type { BoxSpec, Point } from '../core/tube-types.ts';
import { PAINT, type TubePaint } from '../tube-paints.ts';
import { pipe } from './pipe.ts';

/** Roof volume with straight eaves and a ridge along x. */
export interface Monitor extends BoxSpec {
	/** Height of the ridge; `y1` is the eave. */
	readonly ridge: number;
	readonly paint: TubePaint;
}

/** Slewing maintenance crane. */
export interface DavitCrane {
	/** Foot of the mast. */
	readonly base: Point;
	readonly height: number;
	/** Length of the jib in meters. */
	readonly reach: number;
	/** Bearing of the jib in radians, `0` outward (+z). */
	readonly yaw: number;
	readonly paint: TubePaint;
}

/** Depth to which feet sink into the surface below them in meters. */
const BURIED = 0.15;
/** Projection of the eaves and distance between roof seams in meters. */
const EAVE = 0.15;
const SEAM_PITCH = 2.4;

/** Closed box with a projecting cap and dark louver bands on all four sides. */
export function plantBox(brush: TubeBrush, box: BoxSpec, paint: TubePaint): void {
	const { x0, x1, y0, y1, z0, z1 } = box;
	brush.box(paint, box);
	if (brush.lod === 2) return;
	const cap = { x0: x0 - 0.12, x1: x1 + 0.12, z0: z0 - 0.12, z1: z1 + 0.12 };
	brush.box(PAINT.mullion, { ...cap, y0: y1 - 0.18, y1: y1 + 0.06 });
	const louvers = { y0: y0 + (y1 - y0) * 0.35, y1: y0 + (y1 - y0) * 0.75 };
	const [ix, iz] = [(x1 - x0) * 0.14, (z1 - z0) * 0.14];
	brush.box(PAINT.louver, { ...louvers, x0: x0 + ix, x1: x1 - ix, z0: z0 - 0.05, z1: z1 + 0.05 });
	brush.box(PAINT.louver, { ...louvers, x0: x0 - 0.05, x1: x1 + 0.05, z0: z0 + iz, z1: z1 - iz });
}

/** Closed monitor roof with two slopes over straight walls. */
export function gableMonitor(brush: TubeBrush, monitor: Monitor): void {
	const { x0, x1, y1, z0, z1, ridge, paint } = monitor;
	brush.box(paint, monitor);
	const z = (z0 + z1) / 2;
	const [front, back] = [z1 + EAVE, z0 - EAVE];
	const at = (x: number, y: number, depth: number): Point => [x, y, depth];
	brush.face(paint, at(x0, y1, front), at(x1, y1, front), at(x1, ridge, z), at(x0, ridge, z));
	brush.face(paint, at(x1, y1, back), at(x0, y1, back), at(x0, ridge, z), at(x1, ridge, z));
	brush.face(paint, at(x1, y1, front), at(x1, y1, back), at(x1, ridge, z));
	brush.face(paint, at(x0, y1, back), at(x0, y1, front), at(x0, ridge, z));
	if (brush.lod === 2) return;
	brush.face(paint, at(x0, y1, back), at(x1, y1, back), at(x1, y1, front), at(x0, y1, front));
	const seams = Math.max(1, Math.round((x1 - x0) / SEAM_PITCH));
	for (let i = 0; i <= seams; i++) {
		const x = x0 + ((x1 - x0) * i) / seams;
		brush.bar(PAINT.mullion, at(x, y1, front), at(x, ridge, z), 0.07, 0.1);
		brush.bar(PAINT.mullion, at(x, ridge, z), at(x, y1, back), 0.07, 0.1);
	}
}

/** Mast, trussed jib, counterweight and hoist rope of a maintenance crane. */
export function davitCrane(brush: TubeBrush, crane: DavitCrane): void {
	const { base, height, reach, yaw, paint } = crane;
	const [x, y0, z] = base;
	const y = y0 + height;
	const at = (along: number, dy = 0): Point => [
		x + Math.sin(yaw) * along,
		y + dy,
		z + Math.cos(yaw) * along
	];
	pipe(brush, [[x, y0 - BURIED, z], at(0, 1.1)], { paint, radius: 0.2 });
	brush.bar(paint, at(-reach * 0.35), at(reach), 0.26, 0.3);
	if (brush.lod === 2) return;
	brush.bar(PAINT.hardware, at(-reach * 0.4, -0.15), at(-reach * 0.2, -0.15), 0.7, 0.8);
	brush.bar(paint, at(0, 1.05), at(reach * 0.75, 0.12), 0.08, 0.08);
	brush.bar(paint, at(0, 1.05), at(-reach * 0.3, 0.12), 0.08, 0.08);
	const drop = height * 0.8;
	const rope = { paint: PAINT.hardware, radius: 0.03, sides: 3 };
	pipe(brush, [at(reach * 0.92), at(reach * 0.92, -drop)], rope);
	pipe(brush, [at(reach * 0.92, -drop), at(reach * 0.92, -drop - 0.35)], { ...rope, radius: 0.13 });
}

/** Slender stepped antenna. */
export function antennaMast(brush: TubeBrush, [x, y, z]: Point, height: number): void {
	const step: Point = [x, y + height * 0.55, z];
	const style = { paint: PAINT.steel, sides: 4 };
	pipe(brush, [[x, y - BURIED, z], step], { ...style, radius: 0.11 });
	if (brush.lod < 2) pipe(brush, [step, [x, y + height, z]], { ...style, radius: 0.05 });
}
