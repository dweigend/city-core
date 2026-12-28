/** Tests aperture rings for crossings and for the concrete left between them. */

import type { Vector2 } from 'three/src/math/Vector2.js';

/** Whether no two edges of a ring cross or touch, apart from neighbors at their common corner. */
export function isSimpleRing(ring: readonly Vector2[]): boolean {
	const { length } = ring;
	return ring.every((start, i) => {
		const end = ring[(i + 1) % length];
		const others = ring.slice(i + 2, i === 0 ? length - 1 : length);
		return others.every((from, j) => !cross(start, end, from, ring[(i + 3 + j) % length]));
	});
}

/** Whether two rings keep at least `gap` meters of concrete between their borders. */
export function ringsApart(a: readonly Vector2[], b: readonly Vector2[], gap: number): boolean {
	const [left, right, low, high] = ringExtent(b);
	return a.every((start, i) => {
		const end = a[(i + 1) % a.length];
		if (!spansMeet(start.x, end.x, left, right, gap)) return true;
		if (!spansMeet(start.y, end.y, low, high, gap)) return true;
		return b.every((from, j) => {
			const to = b[(j + 1) % b.length];
			if (cross(start, end, from, to)) return false;
			return distance(from, start, end) >= gap && distance(start, from, to) >= gap;
		});
	});
}

/** Axis-aligned box around some points. */
type RingExtent = readonly [left: number, right: number, low: number, high: number];

/** Smallest box around all points. */
export function ringExtent(points: readonly Vector2[]): RingExtent {
	let [left, right, low, high] = [Infinity, -Infinity, Infinity, -Infinity];
	for (const { x, y } of points) {
		left = Math.min(left, x);
		right = Math.max(right, x);
		low = Math.min(low, y);
		high = Math.max(high, y);
	}
	return [left, right, low, high];
}

/** Whether two boxes overlap or lie less than `gap` meters apart. */
export function extentsMeet(a: RingExtent, b: RingExtent, gap: number): boolean {
	const across = a[0] - gap <= b[1] && b[0] - gap <= a[1];
	return across && a[2] - gap <= b[3] && b[2] - gap <= a[3];
}

function cross(a: Vector2, b: Vector2, c: Vector2, d: Vector2): boolean {
	// Collinear edges, as on opposite sides of a notch, only meet where their boxes do.
	if (!spansMeet(a.x, b.x, c.x, d.x, 0) || !spansMeet(a.y, b.y, c.y, d.y, 0)) return false;
	return side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0;
}

/** Whether the spans between two pairs of unordered ends overlap or lie less than `gap` apart. */
function spansMeet(a: number, b: number, c: number, d: number, gap: number): boolean {
	return Math.min(a, b) - gap <= Math.max(c, d) && Math.min(c, d) - gap <= Math.max(a, b);
}

function side(from: Vector2, to: Vector2, point: Vector2): number {
	return (to.x - from.x) * (point.y - from.y) - (to.y - from.y) * (point.x - from.x);
}

function distance(point: Vector2, from: Vector2, to: Vector2): number {
	const x = to.x - from.x;
	const y = to.y - from.y;
	const along = ((point.x - from.x) * x + (point.y - from.y) * y) / (x * x + y * y);
	const t = Math.max(0, Math.min(1, along));
	return Math.hypot(point.x - from.x - t * x, point.y - from.y - t * y);
}
