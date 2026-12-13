/** Packs welded cell rings, reciprocal half-edges and bilinear frames into one mesh snapshot. */

import type { FramedCell } from './cell-frame.ts';
import type { Point } from './planar-geometry.ts';

interface MeshCell extends FramedCell {
	readonly district: number;
}

export interface GridMesh {
	/** Interleaved X, Y, Z in meters per vertex. Treat all buffers as read-only. */
	readonly position: Float32Array;
	/** First half-edge per cell, followed by the total half-edge count. */
	readonly cellStart: Uint32Array;
	/** Origin vertex per half-edge, in counterclockwise ring order. */
	readonly cellVertex: Uint32Array;
	/** Opposite half-edge, or -1 on an outer border, authored gap or clipped shoreline. */
	readonly twin: Int32Array;
	/** Four XYZ points per cell in UV order, 12 floats in meters. */
	readonly frame: Float32Array;
	/** Owning district index per cell. */
	readonly district: Uint16Array;
	/** District paths in alphabetical preorder starting with the root. */
	readonly districtKeys: readonly string[];
	/** Stable address per cell in the current topology. */
	readonly cellKeys: readonly string[];
	/** Stable welded XZ key from the planar source, retained when a vertex moves. */
	readonly vertexKeys: readonly string[];
	/** One per vertex shifted in XZ by terrain adaptation. Absent on a planar mesh. */
	readonly vertexMoved?: Uint8Array;
	/** Planar source identity when XZ vertices and topology stayed identical across draping. */
	readonly planarSource?: GridMesh;
}

export interface GridPoint {
	/** Horizontal position in meters. */
	readonly x: number;
	/** Elevation in meters. */
	readonly y: number;
	/** Depth in meters. */
	readonly z: number;
}

export interface GridCell {
	/** District-qualified cell address. */
	readonly key: string;
	/** Index into the mesh's district keys. */
	readonly district: number;
	/** All vertices, including intermediate seam stops. */
	readonly ring: readonly GridPoint[];
	/** UV corners (0,0), (1,0), (1,1), (0,1). Triangles repeat the third point. */
	readonly frame: readonly [GridPoint, GridPoint, GridPoint, GridPoint];
	/** Distinct cells sharing an edge, in ring order. */
	readonly neighbors: readonly string[];
}

/** XYZ components per packed vertex. */
export const POSITION_STRIDE = 3;

/** Floats per packed cell frame, four XYZ corners. */
export const FRAME_STRIDE = 4 * POSITION_STRIDE;

/** Assigns one index to each welded point and pairs oppositely directed half-edges. */
export function buildMesh(cells: readonly MeshCell[], districtKeys: string[]): GridMesh {
	const vertices = new Map<Point, number>();
	const position: number[] = [];
	const cellVertex = cells
		.flatMap((cell) => cell.ring)
		.map((point) => indexVertex(point, vertices, position));
	const cellStart = [0];
	for (const { ring } of cells) cellStart.push(cellStart[cellStart.length - 1] + ring.length);
	return Object.freeze({
		position: Float32Array.from(position),
		cellVertex: Uint32Array.from(cellVertex),
		cellStart: Uint32Array.from(cellStart),
		twin: pairTwins(cellStart, cellVertex),
		frame: Float32Array.from(cells.flatMap((cell) => cell.frame.flatMap(xyz))),
		district: Uint16Array.from(cells.map((cell) => cell.district)),
		districtKeys: Object.freeze(districtKeys),
		cellKeys: Object.freeze(cells.map((cell) => cell.key)),
		vertexKeys: Object.freeze(Array.from(vertices.keys(), String))
	});
}

/** Reads the full topology of a cell, including neighbors across subdivided sides. */
export function readCell(mesh: GridMesh, cell: number): GridCell {
	const start = mesh.cellStart[cell];
	const end = mesh.cellStart[cell + 1];
	const neighbors = new Set<string>();
	const ring: GridPoint[] = [];
	for (let side = start; side < end; side++) {
		ring.push(pointAt(mesh.position, POSITION_STRIDE * mesh.cellVertex[side]));
		const twin = mesh.twin[side];
		if (twin >= 0) neighbors.add(mesh.cellKeys[sideCell(mesh, twin)]);
	}
	const corner = (i: number) => pointAt(mesh.frame, FRAME_STRIDE * cell + POSITION_STRIDE * i);
	return {
		key: mesh.cellKeys[cell],
		district: mesh.district[cell],
		ring,
		frame: [corner(0), corner(1), corner(2), corner(3)],
		neighbors: [...neighbors]
	};
}

/** Maps a point in the unit square into the cell's bilinear frame. */
export function sampleCell(mesh: GridMesh, cell: number, u: number, v: number): GridPoint {
	if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || u > 1 || v < 0 || v > 1) {
		throw new RangeError('Grid coordinates u and v must be in [0, 1]');
	}
	const weights = [(1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v];
	let x = 0;
	let y = 0;
	let z = 0;
	for (const [i, weight] of weights.entries()) {
		const offset = FRAME_STRIDE * cell + POSITION_STRIDE * i;
		x += mesh.frame[offset] * weight;
		y += mesh.frame[offset + 1] * weight;
		z += mesh.frame[offset + 2] * weight;
	}
	return { x, y, z };
}

function pointAt(buffer: Float32Array, offset: number): GridPoint {
	return { x: buffer[offset], y: buffer[offset + 1], z: buffer[offset + 2] };
}

// Districts are planar, so every corner and the mean ring elevation are zero.
function xyz([x, z]: Point): number[] {
	return [x, 0, z];
}

function indexVertex(point: Point, vertices: Map<Point, number>, position: number[]): number {
	const known = vertices.get(point);
	if (known !== undefined) return known;
	const index = vertices.size;
	vertices.set(point, index);
	position.push(...xyz(point));
	return index;
}

function pairTwins(starts: number[], vertices: number[]): Int32Array {
	const sides = new Map<string, number>();
	const twins = new Int32Array(vertices.length).fill(-1);
	let cell = 0;
	for (const [side, start] of vertices.entries()) {
		if (side === starts[cell + 1]) cell++;
		const end = vertices[side + 1 === starts[cell + 1] ? starts[cell] : side + 1];
		const key = `${start}/${end}`;
		if (start === end || sides.has(key))
			throw new RangeError('Grid sides must be distinct and nonzero');
		sides.set(key, side);
		const twin = sides.get(`${end}/${start}`);
		if (twin === undefined) continue;
		twins[side] = twin;
		twins[twin] = side;
	}
	return twins;
}

function sideCell(mesh: GridMesh, side: number): number {
	let first = 0;
	let end = mesh.cellKeys.length;
	while (first + 1 < end) {
		const middle = (first + end) >>> 1;
		if (mesh.cellStart[middle] <= side) first = middle;
		else end = middle;
	}
	return first;
}
