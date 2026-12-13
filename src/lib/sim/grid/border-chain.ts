/** Fits clipped cells to their borders before stitching the two sides of each seam. */

import { prepareFit } from './border-fitting.ts';
import type { Cell } from './cell-frame.ts';
import type { Border, District } from './district-regions.ts';
import {
	distance,
	type Edge,
	edges,
	interiorPoints,
	type Point,
	parameter,
	type Ring
} from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';
import { alignPair, spacing } from './vertex-snap.ts';

export interface BorderChain extends Border {
	/** Ordered contacts, including both fixed endpoints. */
	readonly stops: Ring;
}

interface NegotiatedBorders {
	readonly chains: readonly BorderChain[];
	readonly groups: readonly (readonly Cell[])[];
}

const SNAP_SHARE = 0.5;
const FIXED_SHARE = 0.4;

/** Fits the clipped districts before flexible patterns choose their pinned contacts. */
export function fitBorders(
	borders: readonly Border[],
	districts: readonly District[],
	filled: readonly (readonly Cell[])[],
	pool: PointPool
): NegotiatedBorders {
	const fit = prepareFit(borders, districts, filled, pool.epsilon);
	const contacts = collectContacts(borders, fit.incident.keys(), pool.epsilon);
	const boundary = new Set(contacts.flatMap((chain) => chain.stops));
	fit.fitTiles(boundary);
	alignStops(contacts, districts, fit, boundary, pool);
	const groups = fit.finish(boundary);
	const chains = collectContacts(borders, fit.incident.keys(), pool.epsilon);
	return { chains, groups };
}

/** Inserts the union of actual stops on both sides, including unmatched density changes. */
export function stitchBorders(
	borders: readonly Border[],
	filled: readonly (readonly Cell[])[],
	epsilon: number
): NegotiatedBorders {
	const points = new Set(filled.flatMap((cells) => cells.flatMap((cell) => cell.ring)));
	const chains = collectContacts(borders, points, epsilon);
	const boundary = new Set(chains.flatMap((chain) => chain.stops));
	const stops = [...boundary].sort(byX);
	const groups = filled.map((cells) => cells.map((cell) => stitch(cell, boundary, stops, epsilon)));
	return { chains, groups };
}

function collectContacts(
	borders: readonly Border[],
	points: Iterable<Point>,
	epsilon: number
): BorderChain[] {
	const sorted = [...points].sort(byX);
	return borders.map((border) => {
		const { edge } = border;
		return { ...border, stops: [edge[0], ...between(edge, sorted, epsilon), edge[1]] };
	});
}

// Removing a stop on one side of a corner can unlock the other side.
function alignStops(
	chains: readonly BorderChain[],
	districts: readonly District[],
	{ fixed, incident }: ReturnType<typeof prepareFit>,
	boundary: Set<Point>,
	pool: PointPool
): void {
	const sizes = chains.map((chain) => finerSpacing(chain, districts));
	const active = (point: Point) => fixed.has(point) || incident.has(point);
	let current = chains;
	while (true) {
		const pairs = current.flatMap((chain, i) =>
			edges(chain.stops.filter(active))
				.slice(0, -1)
				.filter((pair) => {
					const share = pair.some((point) => fixed.has(point)) ? FIXED_SHARE : SNAP_SHARE;
					return distance(...pair) < sizes[i] * share;
				})
		);
		let changed = false;
		pairs.sort(shortestFirst).forEach((pair) => {
			if (!pair.every(active)) return;
			const target = alignPair(pair, fixed, incident, pool);
			if (!target) return;
			boundary.delete(pair[0]);
			boundary.delete(pair[1]);
			boundary.add(target);
			changed = true;
		});
		if (!changed) return;
		current = collectContacts(chains, boundary, pool.epsilon);
	}
}

function finerSpacing({ edge, left, right }: Border, districts: readonly District[]): number {
	const owners = [districts[left], districts[right]].filter(Boolean);
	return Math.min(...owners.map(({ values }) => spacing(values, edge)));
}

function stitch(cell: Cell, boundary: Set<Point>, stops: Ring, epsilon: number): Cell {
	if (!cell.ring.some((point) => boundary.has(point))) return { ...cell };
	const ring = edges(cell.ring).flatMap((side) => {
		if (!side.every((point) => boundary.has(point))) return [side[0]];
		return [side[0], ...between(side, stops, epsilon)];
	});
	return { key: cell.key, ring };
}

function between(edge: Edge, sorted: Ring, epsilon: number): Point[] {
	return [...interiorPoints(edge, sorted, epsilon)].sort(
		(first, second) => parameter(first, edge) - parameter(second, edge)
	);
}

function shortestFirst(first: Edge, second: Edge): number {
	return distance(...first) - distance(...second);
}

function byX(first: Point, second: Point): number {
	return first[0] - second[0];
}
