/** Clips simple aperture rings to a rectangular field, also where a cut splits them. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import type { ChartRect } from './brutalist-frame.ts';
import { MIN_SPAN, openingSpan } from './convex-cell.ts';
import { castableHole } from './planar-holes.ts';
import { dropFlatCorners } from './simplify-ring.ts';

/** Deviation in meters below which a corner next to a chord edge would only cut slivers of glass. */
const FLAT = 0.002;

type Axis = 'x' | 'y';

/** Part of a ring on the kept side, from its entry to its exit across the cut line. */
interface Chain {
	readonly points: Vector2[];
	/** Positions along the cut line. */
	readonly entry: number;
	readonly exit: number;
}

/** Part of a convex aperture inside a field, unless it is too small to cast. */
export function clippedHole(ring: readonly Vector2[], field: ChartRect): Vector2[] | undefined {
	return castableHole(clipRect(ring, field));
}

/** Castable parts of any simple counterclockwise aperture inside a field. */
export function clippedHoles(ring: readonly Vector2[], field: ChartRect): Vector2[][] {
	if (isConvex(ring)) return [clippedHole(ring, field)].filter((hole) => hole !== undefined);
	const { left, right, low, high } = field;
	const cuts = [
		['x', left, 1],
		['x', right, -1],
		['y', low, 1],
		['y', high, -1]
	] as const;
	let parts = [ring.slice()];
	for (const [axis, station, direction] of cuts)
		parts = parts.flatMap((part) => splitRing(part, axis, station, direction));
	return parts
		.map((part) => castableHole(dropFlatCorners(part, FLAT)))
		.filter((hole) => hole !== undefined);
}

/** Castable parts of a ribbed aperture on one drum chord, dropping slivers below the least span. */
export function chordHoles(ring: readonly Vector2[], chord: ChartRect): Vector2[][] {
	return clippedHoles(ring, chord).filter((part) => openingSpan(part) >= MIN_SPAN);
}

function isConvex(ring: readonly Vector2[]): boolean {
	return ring.every((point, i) => {
		const next = ring[(i + 1) % ring.length];
		const after = ring[(i + 2) % ring.length];
		return next.clone().sub(point).cross(after.clone().sub(next)) >= -1e-9;
	});
}

/** Keeps the side of a line that `direction` points to, as one ring per connected part. */
function splitRing(ring: Vector2[], axis: Axis, station: number, direction: number): Vector2[][] {
	const kept = ring.map((point) => (point[axis] - station) * direction >= 0);
	const start = kept.findIndex((inside, i) => inside && !kept[(i || ring.length) - 1]);
	if (start < 0) return kept[0] ? [ring] : [];
	const chains = keptChains(
		[...ring.slice(start), ...ring.slice(0, start)],
		axis,
		station,
		direction
	);
	// Along the line, a simple ring is left and entered in neighboring pairs.
	const crossings = chains.flatMap(({ entry, exit }, chain) => [
		{ at: entry, chain, enters: true },
		{ at: exit, chain, enters: false }
	]);
	crossings.sort((a, b) => a.at - b.at);
	const next = new Map<number, number>();
	for (let i = 0; i + 1 < crossings.length; i += 2) {
		const [a, b] = [crossings[i], crossings[i + 1]];
		next.set(a.enters ? b.chain : a.chain, a.enters ? a.chain : b.chain);
	}
	return joinChains(chains, next);
}

/** Collects the chains of a ring that starts with its first point behind an entry. */
function keptChains(ring: Vector2[], axis: Axis, station: number, direction: number): Chain[] {
	const along = axis === 'x' ? 'y' : 'x';
	const chains: Chain[] = [];
	let points: Vector2[] = [];
	let before = ring[ring.length - 1];
	for (const point of ring) {
		const from = (before[axis] - station) * direction;
		const to = (point[axis] - station) * direction;
		if (from >= 0 !== to >= 0) {
			const cut = before.clone().lerp(point, from / (from - to));
			cut[axis] = station;
			points.push(cut);
		}
		if (to >= 0) points.push(point);
		if (from >= 0 && to < 0) {
			chains.push({ points, entry: points[0][along], exit: points[points.length - 1][along] });
			points = [];
		}
		before = point;
	}
	return chains;
}

function joinChains(chains: readonly Chain[], next: Map<number, number>): Vector2[][] {
	const rings: Vector2[][] = [];
	for (const first of chains.keys()) {
		const ring: Vector2[] = [];
		let chain = next.has(first) ? first : undefined;
		while (chain !== undefined) {
			ring.push(...chains[chain].points);
			const following = next.get(chain);
			next.delete(chain);
			chain = following !== undefined && next.has(following) ? following : undefined;
		}
		if (ring.length > 2) rings.push(ring);
	}
	return rings;
}

/** Clips a chart polygon at one horizontal or vertical station. */
export function clipAxis(
	ring: readonly Vector2[],
	axis: 'x' | 'y',
	station: number,
	direction: number
): Vector2[] {
	const result: Vector2[] = [];
	let before = ring[ring.length - 1];
	if (!before) return result;
	for (const point of ring) {
		const from = (before[axis] - station) * direction;
		const to = (point[axis] - station) * direction;
		if (from * to < 0) {
			const cut = before.clone().lerp(point, from / (from - to));
			cut[axis] = station;
			result.push(cut);
		}
		if (to >= 0) result.push(point);
		before = point;
	}
	return result;
}

/** Clips to the field plus a margin in meters, retaining even sub-castable fragments. */
export function clipRect(ring: readonly Vector2[], rect: ChartRect, margin = 0): Vector2[] {
	const { left, right, low, high } = rect;
	const sides = clipAxis(clipAxis(ring, 'x', left - margin, 1), 'x', right + margin, -1);
	return clipAxis(clipAxis(sides, 'y', low - margin, 1), 'y', high + margin, -1);
}
