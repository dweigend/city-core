/** Ventilation cowls: louvered periscopes and upright trumpets on a vertical shaft. */

import type { TubeBrush } from '../core/tube-brush.ts';
import type { Point } from '../core/tube-types.ts';
import { PAINT, type TubePaint } from '../tube-paints.ts';
import { bendPath } from './bend-path.ts';
import { disc, pipe } from './pipe.ts';

/** Ventilation cowl on a vertical shaft. */
export interface Cowl {
	/** Foot of the shaft. */
	readonly base: Point;
	/** Height of the mouth axis (periscope) or rim (trumpet) above the foot. */
	readonly height: number;
	readonly radius: number;
	readonly paint: TubePaint;
	/** Bearing of a periscope mouth in radians, `0` outward (+z); omit for an upright trumpet. */
	readonly yaw?: number;
}

/** Mouth radius of a cowl relative to its shaft. */
const FLARE = 1.4;
/** Length of the cylindrical lip in meters and its clear radius relative to the mouth. */
const LIP = 0.12;
const BORE = 0.86;

/** Shaft with a flared mouth: a louvered periscope, or a trumpet when `yaw` is missing. */
export function cowl(brush: TubeBrush, shape: Cowl): void {
	const { radius, paint, yaw } = shape;
	const forward: Point = yaw === undefined ? [0, 1, 0] : [Math.sin(yaw), 0, Math.cos(yaw)];
	const { shaft, lip, mouth } = cowlAxis(shape, forward);
	const flare = radius * FLARE;
	if (brush.lod === 2) {
		// Far away, the shaft widens straight into the lip.
		const widths = [...shaft.slice(1).map(() => radius), flare];
		pipe(brush, [...shaft.slice(0, -1), lip], { paint, radius: widths });
		louverDisc(brush, lip, forward, flare);
		return;
	}
	const path = bendPath(shaft, { radius: radius * 1.6 }, brush.lod);
	const outline = [...path, mouth, lip];
	const widths = [...path.map(() => radius), flare, flare];
	if (brush.lod === 1) {
		pipe(brush, outline, { paint, radius: widths });
		louverDisc(brush, lip, forward, flare);
		return;
	}
	const depth = LIP + radius * 0.35;
	pipe(brush, outline, {
		paint,
		radius: widths,
		mouth: { paint: PAINT.louver, bore: BORE, depth }
	});
	if (yaw !== undefined)
		louverSlats(brush, along(lip, forward, 0.05 - depth), forward, flare * BORE);
}

/** Corners of the shaft up to the neck, the start of the mouth and the end of the lip. */
function cowlAxis({ base, height, radius, yaw }: Cowl, forward: Point) {
	const [x, y, z] = base;
	const elbow: Point = [x, y + height, z];
	const neck: Point =
		yaw === undefined
			? [x, y + Math.max(0.1, height - radius), z]
			: along(elbow, forward, radius * 1.7);
	const mouth = along(neck, forward, radius);
	const shaft = yaw === undefined ? [base, neck] : [base, elbow, neck];
	return { shaft, mouth, lip: along(mouth, forward, LIP) };
}

function along([x, y, z]: Point, forward: Point, distance: number): Point {
	return [x + forward[0] * distance, y + forward[1] * distance, z + forward[2] * distance];
}

function louverDisc(brush: TubeBrush, lip: Point, forward: Point, flare: number): void {
	disc(brush, PAINT.louver, along(lip, forward, 0.01), forward, flare * 0.9);
}

function louverSlats(brush: TubeBrush, center: Point, forward: Point, radius: number): void {
	for (const level of [-0.5, 0, 0.5]) {
		const half = radius * Math.sqrt(1 - level * level) * 0.85;
		const y = center[1] + level * radius;
		const from: Point = [center[0] - forward[2] * half, y, center[2] + forward[0] * half];
		const to: Point = [center[0] + forward[2] * half, y, center[2] - forward[0] * half];
		brush.bar(PAINT.hardware, from, to, 0.06, 0.05);
	}
}
