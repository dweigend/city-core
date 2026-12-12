/** Generates concentric polar rings and radial spokes around a configurable origin. */

import { outline, type Pattern } from './border-chain.ts';
import type { Cell } from './cell-frame.ts';
import type { PolarValues } from './grid-options.ts';
import { checkLattice, latticeLimits } from './lattice-clipping.ts';
import {
	type Bounds,
	bounds,
	contains,
	distance,
	type Edge,
	edges,
	mix,
	overlaps,
	type Point,
	parameter,
	type Ring,
	type Shape
} from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';
import { mergeSlivers } from './sliver-cleanup.ts';
import { clipTiles, edgeStops } from './tile-clipping.ts';

/** Clips concentric polar triangles (ring 0) and ring-sector quads to negotiated borders. */
export function polarPattern(
	{ cellSize, rotation, sectors, origin }: PolarValues,
	pool: PointPool
): Pattern {
	const pad = 2 * pool.epsilon;
	const corner = (ring: number, sector: number): Point =>
		polarPoint(origin, cellSize, rotation, sectors, ring, sector);
	const roundedCorner = (ring: number, sector: number): Point => froundPoint(corner(ring, sector));
	const innerArea = 0.5 * (INNER_RADIUS_FACTOR * cellSize) ** 2 * Math.sin(FULL_TURN / sectors);
	const minimumArea = Math.min(innerArea, cellSize ** 2) * latticeLimits.sliverFraction;
	return {
		crossings: (edge) =>
			polarCrossings(edge, origin, cellSize, sectors, pad, roundedCorner, pool.epsilon),
		fill(loops, chains) {
			if (!loops.length) return [];
			const shape = outline(loops, chains, 'final');
			const [minRadius, maxRadius] = shapeRadiusRange(origin, shape);
			const [first, last] = ringRange(minRadius, maxRadius, cellSize, sectors, pad);
			const shapeBox = bounds(shape.flat());
			const cells = clipTiles(
				tiles(first, last, sectors, shapeBox, corner, pool.epsilon),
				shape,
				pool
			);
			return mergeSlivers(cells, minimumArea);
		}
	};
}

const FULL_TURN = 2 * Math.PI;
const INNER_RADIUS_FACTOR = 1.5;
const RING_RADIUS_OFFSET = 0.5;

function polarPoint(
	origin: Point,
	cellSize: number,
	rotation: number,
	sectors: number,
	ring: number,
	sector: number
): Point {
	if (ring === 0) return origin;
	const index = sector % sectors;
	const angle = rotation + (index * FULL_TURN) / sectors;
	const radius = (ring + RING_RADIUS_OFFSET) * cellSize;
	return [origin[0] + radius * Math.cos(angle), origin[1] + radius * Math.sin(angle)];
}

function polarRing(
	corner: (ring: number, sector: number) => Point,
	ring: number,
	sector: number
): Ring {
	const start = corner(ring, sector);
	const outerStart = corner(ring + 1, sector);
	const outerEnd = corner(ring + 1, sector + 1);
	if (ring === 0) return [start, outerStart, outerEnd];
	return [start, outerStart, outerEnd, corner(ring, sector + 1)];
}

function polarCrossings(
	edge: Edge,
	origin: Point,
	cellSize: number,
	sectors: number,
	pad: number,
	corner: (ring: number, sector: number) => Point,
	epsilon: number
): number[] {
	const [minRadius, maxRadius] = edgeRadiusRange(origin, edge);
	const [first, last] = ringRange(minRadius, maxRadius, cellSize, sectors, pad);
	const edgeBox = bounds(edge);
	const stops: number[] = [];
	for (let ring = first; ring <= last; ring++) {
		collectRingStops(edge, edgeBox, ring, sectors, corner, epsilon, stops);
	}
	return stops;
}

function collectRingStops(
	edge: Edge,
	edgeBox: Bounds,
	ring: number,
	sectors: number,
	corner: (ring: number, sector: number) => Point,
	epsilon: number,
	stops: number[]
): void {
	for (let sector = 0; sector < sectors; sector++) {
		const tileRing = polarRing(corner, ring, sector);
		if (!overlaps(bounds(tileRing), edgeBox, epsilon)) continue;
		stops.push(...edgeStops(edge, edges(tileRing), epsilon));
	}
}

function* tiles(
	first: number,
	last: number,
	sectors: number,
	shapeBox: Bounds,
	corner: (ring: number, sector: number) => Point,
	epsilon: number
): Generator<Cell> {
	for (let ring = first; ring <= last; ring++) {
		yield* ringTiles(ring, sectors, shapeBox, corner, epsilon);
	}
}

function* ringTiles(
	ring: number,
	sectors: number,
	shapeBox: Bounds,
	corner: (ring: number, sector: number) => Point,
	epsilon: number
): Generator<Cell> {
	for (let sector = 0; sector < sectors; sector++) {
		const tileRing = polarRing(corner, ring, sector);
		if (!overlaps(bounds(tileRing), shapeBox, epsilon)) continue;
		yield { key: `polar/${ring}/${sector}`, ring: tileRing };
	}
}

function ringRange(
	minRadius: number,
	maxRadius: number,
	cellSize: number,
	sectors: number,
	pad: number
): readonly [number, number] {
	const apothemFactor = Math.cos(Math.PI / sectors);
	const first = Math.max(0, Math.ceil((minRadius - pad) / cellSize - INNER_RADIUS_FACTOR));
	const last = Math.max(
		0,
		Math.floor((maxRadius + pad) / (cellSize * apothemFactor) - RING_RADIUS_OFFSET)
	);
	checkLattice([first, last], (last - first + 1) * sectors);
	return [first, last];
}

function edgeRadiusRange(origin: Point, edge: Edge): readonly [number, number] {
	const minRadius = segmentDistance(origin, edge);
	const maxRadius = Math.max(distance(origin, edge[0]), distance(origin, edge[1]));
	return [minRadius, maxRadius];
}

function shapeRadiusRange(origin: Point, shape: Shape): readonly [number, number] {
	let inside = false;
	let minRadius = Infinity;
	let maxRadius = 0;
	for (const ring of shape) {
		if (contains(ring, origin)) inside = !inside;
		for (const edge of edges(ring)) {
			minRadius = Math.min(minRadius, segmentDistance(origin, edge));
			maxRadius = Math.max(maxRadius, distance(origin, edge[0]));
		}
	}
	return [inside ? 0 : minRadius, maxRadius];
}

function segmentDistance(origin: Point, edge: Edge): number {
	const fraction = Math.min(1, Math.max(0, parameter(origin, edge)));
	return distance(origin, mix(...edge, fraction));
}

function froundPoint([x, z]: Point): Point {
	return [Math.fround(x), Math.fround(z)];
}
