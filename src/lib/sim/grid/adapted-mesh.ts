/** Packs adapted vertices into a mesh, reframing only moved cells and draping on demand. */

import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { frameCell } from './cell-frame.ts';
import { FRAME_STRIDE, type GridMesh, POSITION_STRIDE } from './grid-mesh.ts';
import type { Point, Ring } from './planar-geometry.ts';
import { groundHeight } from './terrain-trace.ts';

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
	readonly faces: readonly number[][];
	/** Weld radius in meters at the scale of the source mesh. */
	readonly epsilon: number;
	/** Per-vertex neighborhoods on one terrain raster, only with shore or slope snapping. */
	readonly contacts?: readonly Contact[];
}

/** Keeps source frames of untouched cells. Elevation is sampled last at the final XZ. */
export function packMesh(
	base: GridMesh,
	points: Ring,
	layout: AdaptLayout,
	drape?: TerrainSurface
): GridMesh {
	const buffers = { position: base.position.slice(), frame: base.frame.slice() };
	const vertexMoved = layout.contacts && moveCells(base, points, layout, buffers);
	if (drape) {
		drapeHeights(buffers.position, drape);
		drapeHeights(buffers.frame, drape);
	}
	return Object.freeze({
		...base,
		...buffers,
		...(vertexMoved ? { vertexMoved } : { planarSource: base })
	});
}

/** Writes shifted XZ positions, reframes every cell touching one and flags the vertices. */
function moveCells(
	base: GridMesh,
	points: Ring,
	layout: AdaptLayout,
	buffers: { readonly position: Float32Array; readonly frame: Float32Array }
): Uint8Array {
	const { original, contacts = [] } = layout;
	const vertexMoved = Uint8Array.from(points, ([x, z], vertex) =>
		Number(x !== original[vertex][0] || z !== original[vertex][1])
	);
	const moved = contacts.flatMap((_, vertex) => (vertexMoved[vertex] ? [vertex] : []));
	for (const vertex of moved) {
		buffers.position.set(planar(points[vertex]), vertex * POSITION_STRIDE);
	}
	const touched = new Set(moved.flatMap((vertex) => contacts[vertex].faces));
	for (const cell of touched) {
		buffers.frame.set(frameCorners(base, points, layout, cell), cell * FRAME_STRIDE);
	}
	return vertexMoved;
}

function frameCorners(base: GridMesh, points: Ring, layout: AdaptLayout, cell: number): number[] {
	const ring = layout.faces[cell].map((index) => points[index]);
	return frameCell({ key: base.cellKeys[cell], ring }, layout.epsilon).frame.flatMap(planar);
}

/** Samples ground under every packed XYZ point, including synthetic frame corners. */
function drapeHeights(buffer: Float32Array, surface: TerrainSurface): void {
	for (let offset = 0; offset < buffer.length; offset += POSITION_STRIDE) {
		buffer[offset + 1] = groundHeight(surface, buffer[offset], buffer[offset + 2]);
	}
}

/** Elevation stays zero until draping. */
function planar([x, z]: Point): number[] {
	return [x, 0, z];
}
