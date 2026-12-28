/** Rectangular, parabolic and ovoid wall openings, sampled for watertight wall fields around them. */

import type { Point, Point2 } from './eco-curve.ts';
import { clamp } from './eco-layout.ts';

export type OpeningKind = 'rect' | 'arch' | 'ovoid';

/** Upright opening that is symmetric about `x`, in meters. */
export interface Opening {
	readonly kind: OpeningKind;
	readonly x: number;
	readonly half: number;
	readonly y0: number;
	readonly y1: number;
}

/** Rectangular wall field around an opening, in meters. */
export interface WallField {
	readonly x0: number;
	readonly x1: number;
	readonly y0: number;
	readonly y1: number;
}

/** Closed counterclockwise outlines with one inner point per outer point. */
export interface FieldOutlines {
	readonly field: readonly Point2[];
	readonly opening: readonly Point2[];
}

/** Exponent of the ovoid between an ellipse and a rectangle. */
const OVOID_POWER = 2.4;
/** Share by which an ovoid narrows toward its head. */
const OVOID_TAPER = 0.16;
/** Rise of the parabola over the width of its opening, and its largest share of the height. */
const RISE = 0.85;
const MAX_RISE = 0.7;
const BISECTIONS = 22;
const MIN_RAYS = 5;

/**
 * Half width of an opening at height `y`, negative outside of it. A parabola carries the pressure of
 * the wall around the opening, an ovoid does so on all sides.
 */
export function halfWidthAt({ kind, half, y0, y1 }: Opening, y: number): number {
	if (y < y0 || y > y1) return -1;
	const height = y1 - y0;
	if (kind === 'rect') return half;
	if (kind === 'arch') {
		const rise = Math.min(RISE * 2 * half, MAX_RISE * height);
		return half * Math.sqrt(clamp((y1 - y) / rise, 0, 1));
	}
	const level = (2 * (y - y0)) / height - 1;
	const bulge = (1 - Math.abs(level) ** OVOID_POWER) ** (1 / OVOID_POWER);
	return half * bulge * (1 - OVOID_TAPER * level);
}

/**
 * Samples field and opening along common rays. Corners of the field snap to their nearest ray, and
 * a rectangular opening needs only its own four corners. So does any opening below five rays.
 */
export function traceOutlines(field: WallField, opening: Opening, count: number): FieldOutlines {
	const { kind, x, half, y0, y1 } = opening;
	const corners = rectangle(field);
	const own = rectangle({ x0: x - half, x1: x + half, y0, y1 });
	if (kind === 'rect' || count < MIN_RAYS) return { field: closed(corners), opening: closed(own) };
	const center: Point2 = [x, (y0 + y1) / 2];
	const angles = rayAngles(kind === 'arch' ? own.slice(0, 2) : [], center, count);
	const inField = ([px, py]: Point2) =>
		px >= field.x0 && px <= field.x1 && py >= field.y0 && py <= field.y1;
	const inOpening = ([px, py]: Point2) => Math.abs(px - x) <= halfWidthAt(opening, py);
	const outer = angles.map((angle) => boundaryAt(center, angle, inField));
	for (const corner of corners) {
		const angle = angleOf(corner, center);
		const gaps = angles.map((other) => 1 - Math.cos(other - angle));
		outer[gaps.indexOf(Math.min(...gaps))] = corner;
	}
	const inner = angles.map((angle) => boundaryAt(center, angle, inOpening));
	return { field: closed(outer), opening: closed(inner) };
}

/** Scales an outline about the center of its opening and moves it to depth `z`. */
export function insetOutline(
	outline: readonly Point2[],
	{ x, y0, y1 }: Opening,
	scale: number,
	z: number
): Point[] {
	const y = (y0 + y1) / 2;
	return outline.map(([px, py]) => [x + (px - x) * scale, y + (py - y) * scale, z]);
}

/** Even fan of `count` rays; `corners` replace the rays next to them. */
function rayAngles(corners: readonly Point2[], center: Point2, count: number): number[] {
	const kept = corners.map((corner) => angleOf(corner, center));
	const step = (Math.PI * 2) / count;
	// The fan starts at the head, so that every arch keeps its crown.
	const fan = Array.from({ length: count }, (_, i) => {
		const angle = Math.PI / 2 - i * step;
		return angle < -Math.PI ? angle + Math.PI * 2 : angle;
	});
	const isFree = (angle: number) => kept.every((other) => Math.abs(other - angle) > step * 0.45);
	return [...kept, ...fan.filter(isFree)].sort((a, b) => a - b);
}

function angleOf([x, y]: Point2, center: Point2): number {
	return Math.atan2(y - center[1], x - center[0]);
}

function rectangle({ x0, x1, y0, y1 }: WallField): Point2[] {
	return [
		[x0, y0],
		[x1, y0],
		[x1, y1],
		[x0, y1]
	];
}

function closed(points: readonly Point2[]): Point2[] {
	return [...points, points[0]];
}

/** Farthest point of a star-shaped region along one ray. */
function boundaryAt([cx, cy]: Point2, angle: number, contains: (point: Point2) => boolean): Point2 {
	const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
	let [near, far] = [0, 64];
	for (let i = 0; i < BISECTIONS; i++) {
		const middle = (near + far) / 2;
		if (contains([cx + dx * middle, cy + dy * middle])) near = middle;
		else far = middle;
	}
	return [cx + dx * near, cy + dy * near];
}
