/** Adapts the validated planar mesh once per sibling surface, always from the stitched source. */

import { findSceneTerrain } from '../terrain/terrain.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { type AdaptLayout, type Contact, packMesh } from './adapted-mesh.ts';
import type { Grid } from './city-grid.ts';
import type { GridSnapshot } from './district-mesh.ts';
import type { GridMesh, GridPoint } from './grid-mesh.ts';
import type { GridAdaptOptions } from './grid-options.ts';
import { meshPoints, meshSides, verifyAdaptation } from './mesh-boundary.ts';
import { distance, midpoint, mix, onEdge, type Point, type Ring } from './planar-geometry.ts';
import { PointPool } from './point-pool.ts';
import { clipShore } from './shore-clip.ts';
import { groundHeight, nearestCrossing, terrainTrace } from './terrain-trace.ts';
import { validRing } from './vertex-snap.ts';

export interface AdaptedSnapshot extends GridSnapshot {
	/** Identity of the stitched planar source, before any XZ, elevation or clipping change. */
	readonly base: GridMesh;
	/** Immutable sibling surface used for snapping, clipping and optional draping. */
	readonly surface: TerrainSurface;
	/** Immutable neighborhoods and precision reused across moving river phases. */
	readonly layout: AdaptLayout;
}

interface Adjacency {
	/** Adjacent vertices, incident cells and neighboring stops across a district border. */
	readonly neighbors: number[];
	readonly faces: number[];
	readonly seam: number[];
	/** Open edges, including authored gaps, never move. */
	pinned: boolean;
}

/** Limit opposing moves to less than one edge, leaving space even at full strength. */
const TRAVEL_SHARE = 0.4;

/** Successively weaker fractions of a move, tried until every incident face stays valid. */
const DAMPING = [1, 0.5, 0.25, 0.125] as const;

/** Pulls from the original mesh on every cache miss so successive ticks never accumulate drift. */
export function adaptGrid(
	root: Grid,
	snapshot: GridSnapshot,
	adapt: GridAdaptOptions,
	cached?: AdaptedSnapshot
): AdaptedSnapshot | undefined {
	const surface = findSceneTerrain(root)?.currentSurface() ?? null;
	if (!surface) return;
	const base = snapshot.mesh;
	if (cached?.base === base && cached.surface === surface) return cached;
	const drape = adapt.terrain === 'height' ? surface : undefined;
	const layout =
		cached?.base === base && sameRaster(cached.surface, surface)
			? cached.layout
			: planarLayout(base, adapt, surface);
	const packed = packMesh(base, snapVertices(base, layout, surface, adapt), layout, drape);
	const mesh = adapt.shore === 'clip' ? clipShore(packed, surface) : packed;
	// Clipping renumbers cells, so their addresses need a matching lookup.
	const indices =
		mesh === packed ? snapshot.indices : new Map(mesh.cellKeys.map((key, cell) => [key, cell]));
	return { ...snapshot, base, surface, drape, layout, mesh, indices };
}

/** The bilinear XZ frame can cross many triangles. Sample ground at the actual query point. */
export function terrainPoint(surface: TerrainSurface, point: GridPoint): GridPoint {
	return { ...point, y: groundHeight(surface, point.x, point.z) };
}

/** Probe traces follow raster lines only, so a moving river reuses them at a fixed pitch. */
function sameRaster(first: TerrainSurface, second: TerrainSurface): boolean {
	return first.size === second.size && first.spacing === second.spacing;
}

/** Builds adjacency and probes only for XZ snapping. Height and clip alone need neither. */
function planarLayout(
	base: GridMesh,
	adapt: GridAdaptOptions,
	surface: TerrainSurface
): AdaptLayout {
	const original = meshPoints(base);
	const epsilon = new PointPool(original).epsilon;
	const faces = base.cellKeys.map((_, cell) =>
		Array.from(base.cellVertex.subarray(base.cellStart[cell], base.cellStart[cell + 1]))
	);
	if (adapt.shore !== 'morph' && adapt.maxGrade === undefined) return { original, faces, epsilon };
	const contacts = indexAdjacency(base).map((adjacency, vertex) => ({
		neighbors: adjacency.neighbors,
		faces: adjacency.faces,
		traces: probeTraces(adjacency, original, vertex, surface, epsilon)
	}));
	return { original, faces, epsilon, contacts };
}

function indexAdjacency(mesh: GridMesh): Adjacency[] {
	const adjacency: Adjacency[] = mesh.vertexKeys.map(() => ({
		neighbors: [],
		faces: [],
		seam: [],
		pinned: false
	}));
	const districts = new Uint16Array(mesh.twin.length);
	for (const { cell, side } of meshSides(mesh)) districts[side] = mesh.district[cell];
	for (const { cell, side, twin, start, end } of meshSides(mesh)) {
		const vertex = adjacency[start];
		vertex.faces.push(cell);
		vertex.neighbors.push(end);
		if (twin < 0) {
			vertex.pinned = true;
			adjacency[end].pinned = true;
		} else if (districts[side] !== districts[twin]) vertex.seam.push(end);
	}
	return adjacency;
}

/** Only probe along a straight seam at shared stops. Junctions and seam corners are fixed. */
function probeTraces(
	adjacency: Adjacency,
	points: Ring,
	vertex: number,
	surface: TerrainSurface,
	epsilon: number
): Point[][] {
	const { neighbors, seam, pinned } = adjacency;
	if (pinned) return [];
	const start = points[vertex];
	const straight = seam.length === 2 && onEdge(start, [points[seam[0]], points[seam[1]]], epsilon);
	if (seam.length && !straight) return [];
	return (seam.length ? seam : neighbors).map((index) =>
		terrainTrace(surface, start, midpoint(start, points[index]))
	);
}

/** Moves each free vertex toward its nearest crossing. Without probes the source is returned. */
function snapVertices(
	base: GridMesh,
	layout: AdaptLayout,
	surface: TerrainSurface,
	adapt: GridAdaptOptions
): Ring {
	const { original, contacts } = layout;
	if (!contacts) return original;
	const points = [...original];
	const targets = contacts.map((contact, vertex) =>
		snapTarget(contact, layout, vertex, surface, adapt)
	);
	targets.forEach((target, vertex) => {
		if (target) moveVertex(points, layout, contacts[vertex], vertex, target);
	});
	verifyAdaptation(base, original, points);
	return points;
}

/** Travels toward the nearest crossing by a share of the shortest incident edge. */
function snapTarget(
	contact: Contact,
	layout: AdaptLayout,
	vertex: number,
	surface: TerrainSurface,
	adapt: GridAdaptOptions
): Point | undefined {
	const { original: points, epsilon } = layout;
	const start = points[vertex];
	let crossing: ReturnType<typeof nearestCrossing>;
	for (const trace of contact.traces) {
		crossing = nearestCrossing(surface, adapt, start, trace, epsilon, crossing);
	}
	if (!crossing) return;
	const shortest = Math.min(...contact.neighbors.map((index) => distance(start, points[index])));
	return mix(start, crossing.point, Math.min(1, (TRAVEL_SHARE * shortest) / crossing.offset));
}

/** Check already accepted neighbors in Float32 precision against the original area budget. */
function moveVertex(
	points: Point[],
	layout: AdaptLayout,
	contact: Contact,
	vertex: number,
	target: Point
): void {
	const start = layout.original[vertex];
	for (const strength of DAMPING) {
		const [x, z] = mix(start, target, strength);
		points[vertex] = [Math.fround(x), Math.fround(z)];
		if (facesValid(points, layout, contact)) return;
	}
	points[vertex] = start;
}

function facesValid(points: Ring, layout: AdaptLayout, contact: Contact): boolean {
	const { original, faces, epsilon } = layout;
	const ringOf = (source: Ring, cell: number) => faces[cell].map((index) => source[index]);
	return contact.faces.every((cell) =>
		validRing(ringOf(points, cell), ringOf(original, cell), epsilon)
	);
}
