/** Clips convex pieces against frontage, corner and bank reservations in the cell's XZ plane. */

import {
	area,
	distance,
	dot,
	edges,
	midpoint,
	mix,
	type Point,
	type Ring,
	subtract,
	turn
} from '../grid/planar-geometry.ts';
import { normal, unit } from '../paths/planar-axis.ts';
import type { Reservations } from '../paths/reservations.ts';
import { decomposeOutersWithHoles } from '../space/convex-decomposition.ts';

const minimumArea = 1e-6;
const minimumSide = 1e-7;

/** Keeps a parcel only if a disk of the required diameter fits in each of its pieces. */
export function inset(ring: Ring, fronts: Reservations, diameter: number): readonly Ring[] {
	const pieces: Ring[] = [];
	for (const indices of partition(ring)) {
		let piece: Ring = indices.map((index) => ring[index]);
		for (const [i, index] of indices.entries()) {
			const next = indices[(i + 1) % indices.length];
			piece = trimCorner(piece, ring, index, next, fronts);
		}
		if (fronts.bank.length) piece = inland(piece, fronts.bank, fronts.quay);
		if (!fits(piece, diameter)) return [];
		pieces.push(Object.freeze(piece.map((point) => Object.freeze(point))));
	}
	return Object.freeze(pieces);
}

function partition(ring: Ring): number[][] {
	const vertices = ring.map((_, i) => i);
	const concave = ring.some(
		(point, i) =>
			turn(point, ring[(i + 1) % ring.length], ring[(i + 2) % ring.length]) < -minimumArea
	);
	if (!concave) return [vertices];
	return decomposeOutersWithHoles([{ vertices, signedArea: area(ring) }], [], ring);
}

/** Decomposition diagonals carry no street reservation. Reflex corners are never chamfered. */
function trimCorner(
	piece: Ring,
	ring: Ring,
	i: number,
	next: number,
	{ offsets, radii }: Reservations
): Ring {
	const origin = ring[i];
	const before = ring[(i + ring.length - 1) % ring.length];
	const after = ring[(i + 1) % ring.length];
	const axis = normal(origin, after);
	const front =
		next === (i + 1) % ring.length && offsets[i]
			? halfPlane(piece, origin, axis, offsets[i])
			: piece;
	if (!radii[i] || turn(before, origin, after) < 0) return front;
	const bisector = unit(midpoint(normal(before, origin), axis));
	return halfPlane(front, origin, bisector, radii[i]);
}

/** Choose the more spacious of the two supporting planes enclosing a meandering bank. */
function inland(piece: Ring, bank: Ring, width: number): Ring {
	const farthest = (from: Point) =>
		bank.reduce((best, point) => (distance(from, point) >= distance(from, best) ? point : best));
	const first = farthest(bank[0]);
	const last = farthest(first);
	const retain = (axis: Point) => {
		const maximum = bank.reduce(
			(offset, point) => Math.max(offset, dot(axis, subtract(point, first))),
			0
		);
		return halfPlane(piece, first, axis, maximum + width);
	};
	const left = retain(normal(first, last));
	const right = retain(normal(last, first));
	return area(left) > area(right) ? left : right;
}

/** Intersects a convex ring with the interior side of a metric reservation. */
export function halfPlane(ring: Ring, origin: Point, axis: Point, offset: number): Ring {
	if (!ring.length) return ring;
	// Each parcel crosses many planes. Keep the vertex projection allocation-free.
	const gap = (point: Point) =>
		axis[0] * (point[0] - origin[0]) + axis[1] * (point[1] - origin[1]) - offset;
	const output: Point[] = [];
	let last = ring[ring.length - 1];
	let before = gap(last);
	for (const point of ring) {
		const after = gap(point);
		if (before * after < 0) output.push(mix(last, point, before / (before - after)));
		if (after >= 0) output.push(point);
		last = point;
		before = after;
	}
	return output;
}

function fits(ring: Ring, diameter: number): boolean {
	let core = ring;
	for (const [from, to] of edges(ring)) {
		if (distance(from, to) <= minimumSide) continue;
		core = halfPlane(core, from, normal(from, to), diameter / 2);
		if (core.length < 3) return false;
	}
	return area(core) > minimumArea;
}
