/** Round pipes swept along polylines with exact mitres, flat caps and recessed mouths. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { TubeBrush } from '../core/tube-brush.ts';
import type { Corner, Point } from '../core/tube-types.ts';
import type { TubePaint } from '../tube-paints.ts';

/** Cross-section and ends of a pipe. */
export interface PipeStyle {
	readonly paint: TubePaint;
	/** Radius in meters, or one radius per path point for cones and flares. */
	readonly radius: number | readonly number[];
	/** Sides of the cross-section; default `PIPE_SIDES[lod]`. */
	readonly sides?: number;
	/** Closes both ends (default `true`); omit caps only where the ends are buried. */
	readonly hasCaps?: boolean;
	/** Hollows out the last end instead of closing it flat. */
	readonly mouth?: PipeMouth;
}

/** Recessed opening with a rim in the paint of the pipe. */
export interface PipeMouth {
	/** Paint of the plate at the bottom of the recess. */
	readonly paint: TubePaint;
	/** Clear radius relative to the end of the pipe. */
	readonly bore: number;
	/** Depth of the recess in meters. */
	readonly depth: number;
}

/** Sides of a pipe per LOD. */
export const PIPE_SIDES = Object.freeze([10, 6, 4] as const);

/** Smallest cosine of a turn that shades smoothly; sharper mitres stay creased. */
const SMOOTH_TURN = 0.8;
const MIN_LEG = 1e-4;

/** Sweeps a round section along a polyline; UVs run around and along the pipe in meters. */
export function pipe(brush: TubeBrush, path: readonly Point[], style: PipeStyle): void {
	if (!brush.wall.loft) {
		sweep(brush, path, style);
		return;
	}
	const radii = path.map((_, i) => radiusAt(style, i));
	const line = brush.loftLine({ path, radii });
	sweep(brush.rigid, line.path, { ...style, radius: line.radii });
}

/** Flat round plate that faces along `direction`. */
export function disc(
	brush: TubeBrush,
	paint: TubePaint,
	center: Point,
	direction: Point,
	radius: number
): void {
	const axis = new Vector3(...direction).normalize();
	fan(brush, paint, circle(new Vector3(...center), axis, radius, PIPE_SIDES[brush.lod]));
}

function sweep(brush: TubeBrush, path: readonly Point[], style: PipeStyle): void {
	const points = path.map((point) => new Vector3(...point)).filter(isDistinct);
	if (points.length < 2) return;
	const { maxSides } = brush.context.detail;
	const sides = Math.max(3, Math.min(style.sides ?? PIPE_SIDES[brush.lod], maxSides));
	const radii = points.map((_, i) => radiusAt(style, i));
	const legs = points.slice(1).map((point, i) => point.clone().sub(points[i]).normalize());
	const rings = sweepRings(points, legs, radii, sides);
	sweepSides(brush, style.paint, { points, legs, radii, rings });
	if (style.hasCaps ?? true) closeEnds(brush, style, points, rings);
}

interface Sweep {
	readonly points: readonly Vector3[];
	readonly legs: readonly Vector3[];
	readonly radii: readonly number[];
	readonly rings: readonly (readonly Vector3[])[];
}

/** Quads around every leg with normals that stay upright on its shading axis. */
function sweepSides(
	brush: TubeBrush,
	paint: TubePaint,
	{ points, legs, radii, rings }: Sweep
): void {
	const sides = rings[0].length;
	let along = 0;
	legs.forEach((leg, i) => {
		const length = points[i].distanceTo(points[i + 1]);
		const axes = [tangentAt(legs, i, leg), tangentAt(legs, i + 1, leg)];
		const cornerOf = (end: 0 | 1, side: number): Corner => {
			const point = rings[i + end][side % sides];
			const arm = point.clone().sub(points[i + end]);
			const u = (side / sides) * Math.PI * 2 * radii[i + end];
			const normal = arm.projectOnPlane(axes[end]).normalize();
			return { at: point.toArray(), normal: normal.toArray(), uv: [u, along + end * length] };
		};
		for (let k = 0; k < sides; k++) {
			const quad = [cornerOf(0, k), cornerOf(0, k + 1), cornerOf(1, k + 1), cornerOf(1, k)];
			brush.polygon(paint, quad);
		}
		along += length;
	});
}

function closeEnds(
	brush: TubeBrush,
	{ paint, mouth }: PipeStyle,
	points: readonly Vector3[],
	rings: readonly (readonly Vector3[])[]
): void {
	fan(brush, paint, rings[0].toReversed());
	const end = rings[rings.length - 1];
	if (mouth) recess(brush, paint, mouth, end, points[points.length - 1]);
	else fan(brush, paint, end);
}

/** Rim, inner wall and bottom plate of a mouth in the end ring of a pipe. */
function recess(
	brush: TubeBrush,
	paint: TubePaint,
	{ paint: plate, bore, depth }: PipeMouth,
	outer: readonly Vector3[],
	center: Vector3
): void {
	const inward = outer[1].clone().sub(outer[0]).cross(outer[2].clone().sub(outer[1]));
	inward.setLength(-depth);
	const rim = outer.map((point) => point.clone().sub(center).multiplyScalar(bore).add(center));
	const bottom = rim.map((point) => point.clone().add(inward));
	for (const [from, to] of [
		[outer, rim],
		[rim, bottom]
	]) {
		from.forEach((point, i) => {
			const next = (i + 1) % from.length;
			const quad = [point, from[next], to[next], to[i]];
			brush.face(paint, ...quad.map((corner): Point => corner.toArray()));
		});
	}
	fan(brush, plate, bottom);
}

function radiusAt({ radius }: PipeStyle, i: number): number {
	return typeof radius === 'number' ? radius : (radius[i] ?? 0);
}

function isDistinct(point: Vector3, i: number, points: readonly Vector3[]): boolean {
	return i === 0 || point.distanceTo(points[i - 1]) > MIN_LEG;
}

/** One ring per path point, in the mitre plane between both legs. */
function sweepRings(
	points: readonly Vector3[],
	legs: readonly Vector3[],
	radii: readonly number[],
	sides: number
): Vector3[][] {
	const unit = [circle(points[0], legs[0], 1, sides)];
	for (let i = 1; i < points.length; i++) {
		const leg = legs[i - 1];
		const plane = leg.clone().add(legs[i] ?? leg);
		const ring = unit[i - 1].map((point) => {
			const distance = points[i].clone().sub(point).dot(plane) / leg.dot(plane);
			return point.clone().addScaledVector(leg, distance);
		});
		unit.push(ring);
	}
	return unit.map((ring, i) =>
		ring.map((point) => point.sub(points[i]).multiplyScalar(radii[i]).add(points[i]))
	);
}

/** Shading axis at a path point: shared by both legs of a gentle bend, else that of the leg. */
function tangentAt(legs: readonly Vector3[], i: number, leg: Vector3): Vector3 {
	const [before, after] = [legs[i - 1] ?? leg, legs[i] ?? leg];
	return before.dot(after) > SMOOTH_TURN ? before.clone().add(after).normalize() : leg;
}

/** Counterclockwise circle around `axis`. */
function circle(center: Vector3, axis: Vector3, radius: number, sides: number): Vector3[] {
	const up = Math.abs(axis.y) > 0.9 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
	const first = up.cross(axis).normalize();
	const second = axis.clone().cross(first);
	return Array.from({ length: sides }, (_, i) => {
		const angle = ((i + 0.5) / sides) * Math.PI * 2;
		return center
			.clone()
			.addScaledVector(first, radius * Math.cos(angle))
			.addScaledVector(second, radius * Math.sin(angle));
	});
}

function fan(brush: TubeBrush, paint: TubePaint, ring: readonly Vector3[]): void {
	const points = ring.map((point): Point => point.toArray());
	for (let i = 1; i + 1 < points.length; i++)
		brush.face(paint, points[0], points[i], points[i + 1]);
}
