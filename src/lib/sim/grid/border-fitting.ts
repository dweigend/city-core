/** Fits clipped tile rows to the district outline while preserving authored vertices. */

import { type Cell, convexParts } from './cell-frame.ts';
import type { Border, District } from './district-regions.ts';
import type { GridValues } from './grid-options.ts';
import { distance, type Edge, edges, onEdge, type Point, turn } from './planar-geometry.ts';
import { type Face, indexCell, snapVertex, spacing } from './vertex-snap.ts';

interface BorderFit {
	/** Faces sharing each current vertex. */
	readonly incident: Map<Point, Set<Face>>;
	/** District corners and all authored parcel vertices. */
	readonly fixed: Set<Point>;
	/** Fits clipped tile rows before alignment. */
	fitTiles(boundary: Set<Point>): void;
	/** Closes residual strips and drops empty faces. */
	finish(boundary: Set<Point>): Cell[][];
}

/** Fraction of local spacing available for fitting near a boundary. */
const INTERIOR_SHARE = 0.5;

/** Owns the mutable faces and their incidence until the border fit is complete. */
export function prepareFit(
	borders: readonly Border[],
	districts: readonly District[],
	filled: readonly (readonly Cell[])[],
	epsilon: number
): BorderFit {
	const faces = filled.map((cells) => cells.map(workingFace));
	const { incident, fixed } = indexCells(borders, districts, faces);
	const tiles = districts
		.map(({ values }, i) => ({ values, i }))
		.filter(({ values }) => fitsTiles(values));

	function fitTiles(boundary: Set<Point>): void {
		for (const { values, i } of tiles) {
			fitCorners(faces[i], fixed, boundary, incident, epsilon);
			faces[i] = faces[i].flatMap((cell) => partitionCorner(cell, fixed, incident, epsilon));
			fitInterior(faces[i], values, boundary, incident, epsilon);
		}
	}
	function removeRedundantStop(point: Point): void {
		const cells = incident.get(point);
		if (!cells || fixed.has(point) || !canOmit(point, cells, epsilon)) return;
		for (const cell of cells) cell.ring = cell.ring.filter((vertex) => vertex !== point);
		incident.delete(point);
	}

	function finish(boundary: Set<Point>): Cell[][] {
		// Removing short boundary intervals can free the last vertex of a clipped strip.
		for (const { values, i } of tiles) fitInterior(faces[i], values, boundary, incident, epsilon);
		// Collapsed strips can leave a straight stop without a line from either side.
		for (const point of boundary) removeRedundantStop(point);
		return faces.map((cells) => cells.filter((cell) => cell.ring.length));
	}
	return { incident, fixed, fitTiles, finish };
}

function canOmit(point: Point, cells: Set<Face>, epsilon: number): boolean {
	return [...cells].every(({ ring }) => {
		const i = ring.indexOf(point);
		const previous = ring[(i + ring.length - 1) % ring.length];
		const next = ring[(i + 1) % ring.length];
		return ring.length > 3 && onEdge(point, [previous, next], epsilon);
	});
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
	for (const [start, end] of candidates.sort(
		(first, second) => distance(...first) - distance(...second)
	))
		snapVertex(start, end, incident, epsilon);
}
