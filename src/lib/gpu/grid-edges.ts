/** Traces the edges of all root grids across the terrain lattice into one static line geometry. */

import * as THREE from 'three/webgpu';
import type { CityScene } from '../sim/city-scene.ts';
import { Grid } from '../sim/grid/city-grid.ts';
import { meshEdgeClasses } from '../sim/grid/edge-classes.ts';
import { type GridMesh, POSITION_STRIDE } from '../sim/grid/grid-mesh.ts';
import { meshPoints, meshSides } from '../sim/grid/mesh-boundary.ts';
import { distance, type Point } from '../sim/grid/planar-geometry.ts';
import { terrainTrace } from '../sim/grid/terrain-trace.ts';
import type { TerrainSurface } from '../sim/terrain/terrain-surface.ts';

export interface GridEdges {
	/** Root snapshots the geometry was traced from, compared by identity. */
	readonly meshes: readonly GridMesh[];
	/** Terrain window side and lattice pitch in meters that placed the segment breaks. */
	readonly size: number;
	readonly spacing: number;
	/** Line vertices to draw. Zero when every edge lies outside the terrain window. */
	readonly count: number;
	/** World X and Z in `position`, plus `edgeClass` and `edgeLength` in meters per vertex. */
	readonly geometry: THREE.BufferGeometry;
}

interface Vertices {
	/** Interleaved X, 0, Z. The vertex shader supplies the elevation. */
	readonly position: number[];
	readonly edgeClass: number[];
	readonly edgeLength: number[];
	/** Undirected world keys of drawn edges, present only when roots can coincide. */
	readonly drawn?: Set<string>;
}

/** Collects the current snapshot of every root grid in scene order. */
export function rootMeshes(city: CityScene): GridMesh[] {
	const meshes: GridMesh[] = [];
	for (const child of city.children) {
		if (child instanceof Grid) meshes.push(child.mesh);
	}
	return meshes;
}

/** True while a batch still matches the root snapshots and the lattice breaks (A8 structure). */
export function edgesFit(
	edges: GridEdges | undefined,
	meshes: readonly GridMesh[],
	lattice: TerrainSurface
): edges is GridEdges {
	if (edges?.size !== lattice.size || edges.spacing !== lattice.spacing) return false;
	return sameMeshes(edges, meshes);
}

/** Identity comparison of the traced root XZ topologies (height-only draping reuses planarSource). */
export function sameMeshes(edges: GridEdges | undefined, meshes: readonly GridMesh[]): boolean {
	if (edges?.meshes.length !== meshes.length) return false;
	return meshes.every((mesh, i) => planarIdentity(mesh) === planarIdentity(edges.meshes[i]));
}

function planarIdentity(mesh: GridMesh): GridMesh {
	return mesh.planarSource ?? mesh;
}

/** A8 structure upload. Elevations stay out of the buffers, so terrain ticks never return here. */
export function traceEdges(meshes: readonly GridMesh[], lattice: TerrainSurface): GridEdges {
	const drawn = meshes.length > 1 ? new Set<string>() : undefined;
	const vertices: Vertices = { position: [], edgeClass: [], edgeLength: [], drawn };
	for (const mesh of meshes) appendMesh(vertices, lattice, mesh);
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', floatAttribute(vertices.position, POSITION_STRIDE));
	geometry.setAttribute('edgeClass', floatAttribute(vertices.edgeClass));
	geometry.setAttribute('edgeLength', floatAttribute(vertices.edgeLength));
	const { size, spacing } = lattice;
	return { meshes, size, spacing, count: vertices.edgeClass.length, geometry };
}

function floatAttribute(values: number[], itemSize = 1): THREE.BufferAttribute {
	return new THREE.BufferAttribute(new Float32Array(values), itemSize);
}

/** Both halves of a twin pair share one class, so the higher half-edge draws the pair. */
function appendMesh(vertices: Vertices, lattice: TerrainSurface, mesh: GridMesh): void {
	const points = meshPoints(mesh);
	const classes = meshEdgeClasses(mesh);
	for (const { side, twin, start, end } of meshSides(mesh)) {
		if (side < twin) continue;
		const first = points[start];
		const last = points[end];
		if (vertices.drawn && alreadyDrawn(vertices.drawn, first, last)) continue;
		const trace = terrainTrace(lattice, first, last);
		appendTrace(vertices, trace, classes[side], distance(first, last));
	}
}

/** Twins remove duplicates within a root. Coincident roots need an undirected world key. */
function alreadyDrawn(drawn: Set<string>, first: Point, last: Point): boolean {
	const key = [String(first), String(last)].sort().join('/');
	if (drawn.has(key)) return true;
	drawn.add(key);
	return false;
}

/** Each interior triangle crossing ends one segment and starts its successor. */
function appendTrace(
	vertices: Vertices,
	trace: readonly Point[],
	edgeClass: number,
	edgeLength: number
): void {
	for (const [i, point] of trace.entries()) {
		if (i > 0) appendVertex(vertices, point, edgeClass, edgeLength);
		if (i < trace.length - 1) appendVertex(vertices, point, edgeClass, edgeLength);
	}
}

function appendVertex(
	vertices: Vertices,
	[x, z]: Point,
	edgeClass: number,
	edgeLength: number
): void {
	vertices.position.push(x, 0, z);
	vertices.edgeClass.push(edgeClass);
	vertices.edgeLength.push(edgeLength);
}
