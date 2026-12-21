/** Finds the largest rectangle inside a concave footprint, parallel to one of its walls. */

import { edgeNormal } from '../../envelope/ring-mitre.ts';
import type { Vec2 } from '../../ports.ts';

type Bounds = readonly [left: number, right: number, low: number, high: number];

/** Corner lines are exact for right-angled wings; even lines cover oblique plans. */
const MAX_CORNER_LINES = 12;
const EVEN_LINES = 10;
const EPSILON = 1e-6;

/** Largest wall-parallel rectangle, wound like `ring`, or undefined where none fits. */
export function largestRectangle(ring: readonly Vec2[]): readonly Vec2[] | undefined {
	let best: { readonly area: number; readonly corners: readonly Vec2[] } | undefined;
	const seen = new Set<number>();
	for (const [edge] of ring.entries()) {
		const [x, z] = edgeNormal(ring, edge);
		// Quarter turns of a frame describe the same rectangles.
		const angle = Math.round((Math.atan2(z, x) * 720) / Math.PI + 1440) % 360;
		if (seen.has(angle)) continue;
		seen.add(angle);
		const local = ring.map(([px, pz]): Vec2 => [px * z - pz * x, px * x + pz * z]);
		const bounds = largestBounds(local);
		if (!bounds || boundsArea(bounds) <= (best?.area ?? 0) + EPSILON) continue;
		const [left, right, low, high] = bounds;
		const world = (u: number, v: number): Vec2 => [u * z + v * x, v * z - u * x];
		best = {
			area: boundsArea(bounds),
			corners: [world(left, high), world(right, high), world(right, low), world(left, low)]
		};
	}
	return best?.corners;
}

function largestBounds(ring: readonly Vec2[]): Bounds | undefined {
	const columns = spans(gridLines(ring.map(([x]) => x)));
	const rows = spans(gridLines(ring.map(([, z]) => z)));
	const candidates = columns.flatMap((column) => rows.map((row): Bounds => [...column, ...row]));
	return candidates
		.sort((a, b) => boundsArea(b) - boundsArea(a))
		.find((bounds) => isInside(ring, bounds));
}

function gridLines(values: readonly number[]): number[] {
	const [low, high] = [Math.min(...values), Math.max(...values)];
	const even = Array.from(
		{ length: EVEN_LINES + 1 },
		(_, i) => low + ((high - low) * i) / EVEN_LINES
	);
	const lines = values.length > MAX_CORNER_LINES ? even : [...values, ...even];
	const sorted = [...lines].sort((a, b) => a - b);
	return sorted.filter((value, i) => i === 0 || value - sorted[i - 1] > EPSILON);
}

function spans(lines: readonly number[]): (readonly [number, number])[] {
	return lines.flatMap((from, i) => lines.slice(i + 1).map((to) => [from, to] as const));
}

function boundsArea([left, right, low, high]: Bounds): number {
	return (right - left) * (high - low);
}

/** A rectangle lies inside when its center does and no wall enters its interior. */
function isInside(ring: readonly Vec2[], bounds: Bounds): boolean {
	const [left, right, low, high] = bounds;
	const [x, z] = [(left + right) / 2, (low + high) / 2];
	let inside = false;
	for (let i = 0; i < ring.length; i++) {
		const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
		if (enters(a, b, bounds)) return false;
		const crosses = a[1] > z !== b[1] > z;
		if (crosses && x < a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1])) inside = !inside;
	}
	return inside;
}

/** Whether a segment passes through the open interior of the bounds. */
function enters(a: Vec2, b: Vec2, [left, right, low, high]: Bounds): boolean {
	const limits = [
		[left + EPSILON, right - EPSILON],
		[low + EPSILON, high - EPSILON]
	];
	let [from, to] = [0, 1];
	for (const axis of [0, 1] as const) {
		const run = b[axis] - a[axis];
		const [near, far] = limits[axis];
		if (Math.abs(run) < EPSILON && (a[axis] <= near || a[axis] >= far)) return false;
		if (Math.abs(run) < EPSILON) continue;
		const [first, second] = [(near - a[axis]) / run, (far - a[axis]) / run];
		from = Math.max(from, Math.min(first, second));
		to = Math.min(to, Math.max(first, second));
	}
	return from < to;
}
