/** Fits clipped cells to their borders before stitching the two sides of each seam. */

import { type Cell, convexParts } from './cell-frame.ts';
import type { Border, District } from './district-regions.ts';
import type { GridValues } from './grid-options.ts';
import {
	distance,
	type Edge,
	edges,
	interiorPoints,
	type Point,
	parameter,
	type Ring,
	turn
} from './planar-geometry.ts';
import { type Face, indexCell, snapVertex, spacing } from './vertex-snap.ts';

export interface BorderChain extends Border {
	/** Ordered contacts, including both fixed endpoints. */
	readonly stops: Ring;
}

interface NegotiatedBorders {
	readonly chains: readonly BorderChain[];
	readonly groups: readonly (readonly Cell[])[];
}

const SNAP_SHARE = 0.4;
const INTERIOR_SHARE = 0.5;

/** Moves each contact together with its incident cells, then inserts any unmatched stops. */
export function negotiateBorders(
	borders: readonly Border[],
	districts: readonly District[],
	filled: readonly (readonly Cell[])[],
	epsilon: number
): NegotiatedBorders {
	const faces = filled.map((cells) => cells.map(workingFace));
	const { incident, fixed } = indexCells(borders, districts, faces);
	const sorted = [...incident.keys()].sort(byX);
	const contacts = borders.map((border) => {
		const { edge } = border;
		return { ...border, stops: [edge[0], ...between(edge, sorted, epsilon), edge[1]] };
	});
	const boundary = new Set(contacts.flatMap((chain) => chain.stops));
	const tiles = districts
		.map(({ values }, i) => ({ values, i }))
		.filter(({ values }) => fitsTiles(values));
	for (const { values, i } of tiles) {
		fitCorners(faces[i], fixed, boundary, incident, epsilon);
		faces[i] = faces[i].flatMap((cell) => partitionCorner(cell, fixed, incident, epsilon));
		fitInterior(faces[i], values, boundary, incident, epsilon);
	}
	const chains = alignStops(contacts, districts, fixed, incident, epsilon);
	// Removing short boundary intervals can free the last vertex of a clipped strip.
	for (const { values, i } of tiles) fitInterior(faces[i], values, boundary, incident, epsilon);
	const stops = [...new Set(chains.flatMap((chain) => chain.stops))].sort(byX);
	const groups = faces.map((cells) =>
		cells.filter((cell) => cell.ring.length).map((cell) => stitch(cell, boundary, stops, epsilon))
	);
	return { chains, groups };
}

function workingFace({ key, ring }: Cell): Face {
	return { key, ring };
}

function fitsTiles(values: GridValues): boolean {
	return values.pattern !== 'quad' && values.pattern !== 'polygons';
}

function indexCells(borders: readonly Border[], districts: readonly District[], groups: Face[][]) {
	const incident = new Map<Point, Set<Face>>();
	const fixed = new Set(borders.flatMap(({ edge }) => edge));
	groups.forEach((cells, i) => {
		const { values } = districts[i];
		for (const cell of cells) indexCell(incident, cell);
		if (values.pattern === 'polygons' && values.polygons) {
			for (const point of cells.flatMap((cell) => cell.ring)) fixed.add(point);
		}
	});
	return { incident, fixed };
}

// Pull a lattice contact onto a reentrant district corner before fitting its neighboring cells.
function fitCorners(
	cells: Face[],
	fixed: Set<Point>,
	boundary: Set<Point>,
	incident: Map<Point, Set<Face>>,
	epsilon: number
): void {
	for (const cell of cells) {
		cell.ring.forEach((corner, i, ring) => {
			if (!fixed.has(corner)) return;
			const previous = ring[(i + ring.length - 1) % ring.length];
			const next = ring[(i + 1) % ring.length];
			if (turn(previous, corner, next) >= 0) return;
			const candidates = [previous, next].sort(
				(first, second) => distance(first, corner) - distance(second, corner)
			);
			candidates.some(
				(point) =>
					boundary.has(point) && !fixed.has(point) && snapVertex(point, corner, incident, epsilon)
			);
		});
	}
}

function partitionCorner(
	cell: Face,
	fixed: Set<Point>,
	incident: Map<Point, Set<Face>>,
	epsilon: number
): Face[] {
	if (!cell.ring.some((point) => fixed.has(point))) return [cell];
	const pieces = convexParts(cell, epsilon);
	if (pieces.length === 1) return [cell];
	for (const point of cell.ring) incident.get(point)?.delete(cell);
	const faces = pieces.map(workingFace);
	for (const face of faces) indexCell(incident, face);
	return faces;
}

function fitInterior(
	cells: Face[],
	values: GridValues,
	boundary: Set<Point>,
	incident: Map<Point, Set<Face>>,
	epsilon: number
): void {
	const candidates: Edge[] = [];
	cells.forEach((cell) => {
		for (const edge of edges(cell.ring)) {
			if (boundary.has(edge[0]) || !boundary.has(edge[1])) continue;
			if (distance(...edge) < spacing(values, edge) * INTERIOR_SHARE) candidates.push(edge);
		}
	});
	for (const [start, end] of candidates.sort(shortestFirst))
		snapVertex(start, end, incident, epsilon);
}

// Removing a stop on one side of a corner can unlock the other side.
function alignStops(
	chains: readonly BorderChain[],
	districts: readonly District[],
	fixed: Set<Point>,
	incident: Map<Point, Set<Face>>,
	epsilon: number
): BorderChain[] {
	const limits = new Map<BorderChain, number>();
	for (const chain of chains) {
		const owners = [districts[chain.left], districts[chain.right]].filter(Boolean);
		const sizes = owners.map(({ values }) => spacing(values, chain.edge));
		limits.set(chain, Math.min(...sizes) * SNAP_SHARE);
	}
	const active = (point: Point) => fixed.has(point) || incident.has(point);
	let changed: boolean;
	do {
		changed = false;
		const pairs = [...limits].flatMap(([chain, limit]) =>
			edges(chain.stops.filter(active))
				.slice(0, -1)
				.filter((pair) => distance(...pair) < limit)
		);
		pairs.sort(shortestFirst).forEach(([start, end]) => {
			if (!active(start) || !active(end)) return;
			const snapped =
				(!fixed.has(start) && snapVertex(start, end, incident, epsilon)) ||
				(!fixed.has(end) && snapVertex(end, start, incident, epsilon));
			if (snapped) changed = true;
		});
	} while (changed);
	return chains.map((chain) => ({ ...chain, stops: chain.stops.filter(active) }));
}

function stitch(cell: Face, boundary: Set<Point>, stops: Ring, epsilon: number): Cell {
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
