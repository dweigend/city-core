/** Caches snapping neighborhoods and terrain probes for a stitched grid at one raster pitch. */

import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { EDGE_CLASS_SEAM, meshEdgeClasses } from './edge-classes.ts';
import type { GridMesh } from './grid-mesh.ts';
import { meshPoints, meshSides } from './mesh-boundary.ts';
import { midpoint, onEdge, type Point, type Ring } from './planar-geometry.ts';
import { PointPool } from './point-pool.ts';
import { terrainTrace } from './terrain-trace.ts';

export interface Contact {
	/** Adjacent vertices and incident cells in half-edge order. */
	readonly neighbors: readonly number[];
	readonly faces: readonly number[];
	/** Terrain intervals from the vertex to the midpoint of each probed edge. Empty when fixed. */
	readonly traces: readonly (readonly Point[])[];
}

export interface AdaptLayout {
	/** Planar XZ point per vertex of the stitched source. */
	readonly original: Ring;
	/** Vertex indices per cell in ring order. */
	readonly faces: readonly (readonly number[])[];
	/** Weld radius in meters at the scale of the source mesh. */
	readonly epsilon: number;
	/** Per-vertex neighborhoods on one terrain raster, only with shore or slope snapping. */
	readonly contacts: readonly Contact[];
}

interface Adjacency {
	/** Adjacent vertices, incident cells and neighboring stops across a district border. */
	readonly neighbors: number[];
	readonly faces: number[];
	readonly seam: number[];
	/** Open edges, including authored gaps, never move. */
	pinned: boolean;
}

/** Builds adjacency and probes only for XZ snapping. Height and clip alone need neither. */
export function planarLayout(base: GridMesh, surface: TerrainSurface): AdaptLayout {
	const original = meshPoints(base);
	const epsilon = new PointPool(original).epsilon;
	const faces = base.cellKeys.map((_, cell) =>
		Array.from(base.cellVertex.subarray(base.cellStart[cell], base.cellStart[cell + 1]))
	);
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
	const roles = meshEdgeClasses(mesh);
	for (const { cell, side, twin, start, end } of meshSides(mesh)) {
		const vertex = adjacency[start];
		vertex.faces.push(cell);
		vertex.neighbors.push(end);
		if (twin < 0) {
			vertex.pinned = true;
			adjacency[end].pinned = true;
		} else if (roles[side] === EDGE_CLASS_SEAM) vertex.seam.push(end);
	}
	return adjacency;
}

/** Two incident seam edges define a possible straight stop. */
const STRAIGHT_DEGREE = 2;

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
	const straight =
		seam.length === STRAIGHT_DEGREE && onEdge(start, [points[seam[0]], points[seam[1]]], epsilon);
	if (seam.length && !straight) return [];
	return (seam.length ? seam : neighbors).map((index) =>
		terrainTrace(surface, start, midpoint(start, points[index]))
	);
}
