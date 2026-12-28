/** Doubly ruled gridshell on elliptical rings: only straight struts, their waist and node rings. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { type Point, ring } from '../core/eco-curve.ts';
import { buildMember } from '../core/eco-member.ts';
import type { OrganicSurface } from '../core/eco-surface.ts';

/** One-sheeted hyperboloid between two horizontal rings, in meters. */
export interface Gridshell {
	/** Position of the axis along the wall and its depth. */
	readonly x: number;
	readonly z: number;
	readonly y0: number;
	readonly y1: number;
	/** Half axes of a ring of scale 1. */
	readonly halfWidth: number;
	readonly halfDepth: number;
	/** Rotation of the upper against the lower ring in radians. */
	readonly twist: number;
	/** Scale of the lower and of the upper ring, `(0, 1]`. */
	readonly lower: number;
	readonly upper: number;
	/** Circumradius of the struts. */
	readonly strut: number;
}

/** Strut from `t = 0` on the lower to `t = 1` on the upper ring. */
type Ruling = (t: number) => Point;

/** Triangles of a straight three-sided strut and of one ring segment. */
const STRUT_TRIANGLES = 8;
const RING_TRIANGLES = 6;
/** Struts per family from which the rear half of the shell is drawn as well. */
const MIN_CLOSED = 7;
/** Struts per half shell below which their ends no longer snap to common nodes. */
const MIN_SNAPPED = 4;
/** Most struts per family on a half shell, before the lattice closes to a wall. */
const MAX_HALF = 11;
const RING_SEGMENTS = 12;

/** Builds both strut families and the rings within `room` triangles. */
export function buildGridshell(surface: OrganicSurface, shell: Gridshell, room: number): void {
	const ringCost = RING_SEGMENTS * RING_TRIANGLES;
	const rings = room > ringCost * 4 ? 3 : Math.min(1, Math.floor(room / (ringCost * 2)));
	const struts = Math.floor((room - rings * ringCost) / STRUT_TRIANGLES / 2);
	const isClosed = struts / 2 >= MIN_CLOSED;
	const half = Math.min(MAX_HALF, Math.max(1, Math.floor(isClosed ? struts / 2 : struts)));
	const count = isClosed ? half * 2 : half;
	const snapped = { ...shell, twist: snapTwist(shell.twist, half) };
	for (const side of [-1, 1]) {
		surface.paint(side > 0 ? 0.62 : 0.4, 0.1, side > 0 ? 0.95 : 0.88);
		for (let i = 0; i < count; i++) {
			const strut = rulingAt(snapped, ((i + 0.5) / half) * Math.PI, side);
			const path = [strut(0), strut(1)];
			buildMember(surface, { path, radius: shell.strut, sides: 3 });
		}
	}
	surface.paint(0.5, 0.1, 0.95);
	for (const t of [0.5, 0.03, 0.97].slice(0, rings)) buildRing(surface, snapped, t);
}

/** Wraps the lower part of the front struts in climbing plants; `greenery` sets their height. */
export function buildClimbers(surface: OrganicSurface, shell: Gridshell, greenery: number): void {
	const count = Math.round(greenery * 10);
	surface.paint(0.65, 0.74, 0.95);
	for (let i = 0; i < count; i++) {
		const vine = rulingAt(shell, ((i + 0.5) / count) * Math.PI, i % 2 === 0 ? 1 : -1);
		const height = greenery * (0.35 + 0.2 * (i % 3));
		buildMember(surface, {
			path: [vine(0), vine(height)],
			radius: (t) => shell.strut * (2.6 - 1.4 * t),
			sides: 3,
			role: MaterialRole.accent
		});
	}
}

/** Straight strut whose midpoint lies at `angle` on the waist; `side` selects the family. */
function rulingAt(shell: Gridshell, angle: number, side: number): Ruling {
	const { x, z, y0, y1, halfWidth, halfDepth, twist, lower, upper } = shell;
	const [from, to] = [angle - (side * twist) / 2, angle + (side * twist) / 2];
	const foot = [lower * Math.cos(from), lower * Math.sin(from)] as const;
	const head = [upper * Math.cos(to), upper * Math.sin(to)] as const;
	return (t) => [
		x + halfWidth * (foot[0] + (head[0] - foot[0]) * t),
		y0 + (y1 - y0) * t,
		z + halfDepth * (foot[1] + (head[1] - foot[1]) * t)
	];
}

/**
 * Rounds the twist to whole node steps, so that both strut families meet in common nodes on every
 * ring. Very coarse shells keep the given twist.
 */
function snapTwist(twist: number, half: number): number {
	if (half < MIN_SNAPPED) return twist;
	const step = Math.PI / half;
	return Math.max(1, Math.round(twist / step)) * step;
}

/** Horizontal compression ring that touches the struts at height share `t`. */
function buildRing(surface: OrganicSurface, shell: Gridshell, t: number): void {
	const { x, z, y0, y1, halfWidth, halfDepth, twist, lower, upper, strut } = shell;
	const [a, b] = [(1 - t) * lower, t * upper];
	const radius = Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(twist));
	const path = ring(
		RING_SEGMENTS,
		(cos, sin): Point => [
			x + halfWidth * radius * cos,
			y0 + (y1 - y0) * t,
			z + halfDepth * radius * sin
		]
	);
	surface.tube(MaterialRole.timber, path, strut * 1.25, 3);
}
